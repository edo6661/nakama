package ai

import (
	"bufio"
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"
	"time"

	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	serviceSecretHeader = "X-AI-Service-Secret"
	defaultMaxRespBytes = 2 << 20 // 2 MiB safety cap on non-streaming sidecar replies
)

var (
	ErrAIUnavailable       = errors.New("ai service unavailable")
	ErrAIBadOutput         = errors.New("ai bad output")
	ErrAIUnauthorized      = errors.New("ai service unauthorized")
	ErrAIInputTooLarge     = errors.New("ai input too large")
	ErrAIUnsupportedMedia  = errors.New("unsupported cv file type")
	ErrAIInvalidFileUpload = errors.New("invalid cv file upload")
)

// APIError captures a typed error response from the internal ai-service.
type APIError struct {
	StatusCode int
	Code       string
	Message    string
}

func (e *APIError) Error() string {
	return fmt.Sprintf("ai-service error (%d %s): %s", e.StatusCode, e.Code, e.Message)
}

func (e *APIError) Unwrap() error {
	switch e.Code {
	case "AI_BAD_OUTPUT":
		return ErrAIBadOutput
	case "AI_INPUT_TOO_LARGE":
		return ErrAIInputTooLarge
	case "UNSUPPORTED_MEDIA_TYPE":
		return ErrAIUnsupportedMedia
	case "INVALID_FILE_UPLOAD":
		return ErrAIInvalidFileUpload
	case "UNAUTHORIZED":
		return ErrAIUnauthorized
	default:
		return ErrAIUnavailable
	}
}

// ServiceState mirrors /v1/state from the Python ai-service.
type ServiceState struct {
	LLMConfigured bool       `json:"llm_configured"`
	FakeMode      bool       `json:"fake_mode"`
	LLMState      string     `json:"llm_state"`
	CooldownUntil *time.Time `json:"cooldown_until"`
	InCooldown    bool       `json:"in_cooldown"`
	ModelsCooling []string   `json:"models_cooling"`
}

type sidecarErrorEnvelope struct {
	Error *struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

// Client calls the internal Python ai-service with shared-secret authentication.
type Client struct {
	baseURL      string
	secret       string
	httpClient   *http.Client
	streamClient *http.Client
	maxRespBytes int64
}

func NewClient(baseURL, secret string, timeout time.Duration) *Client {
	if timeout <= 0 {
		timeout = 30 * time.Second
	}
	transport := &http.Transport{
		MaxIdleConns:        32,
		IdleConnTimeout:     60 * time.Second,
		ResponseHeaderTimeout: timeout,
	}
	return &Client{
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		secret:  strings.TrimSpace(secret),
		httpClient: &http.Client{
			Timeout:   timeout,
			Transport: transport,
		},
		// streaming lifetimes are bound to request context cancellation rather than a fixed client timeout
		streamClient: &http.Client{
			Transport: transport,
		},
		maxRespBytes: defaultMaxRespBytes,
	}
}

// VerifySharedSecret compares an incoming secret against the expected secret in constant time.
func VerifySharedSecret(provided, expected string) bool {
	p := strings.TrimSpace(provided)
	e := strings.TrimSpace(expected)
	if p == "" || e == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(p), []byte(e)) == 1
}

// GetState fetches current LLM availability state for status and admin status endpoints.
func (c *Client) GetState(ctx context.Context) (*ServiceState, error) {
	if c == nil || c.baseURL == "" {
		return nil, ErrAIUnavailable
	}
	req, err := c.newRequest(ctx, http.MethodGet, "/v1/state", nil, "application/json")
	if err != nil {
		return nil, ErrAIUnavailable
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrAIUnavailable, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, c.decodeError(resp)
	}

	var state ServiceState
	if err := json.NewDecoder(io.LimitReader(resp.Body, c.maxRespBytes)).Decode(&state); err != nil {
		return nil, fmt.Errorf("%w: invalid state payload", ErrAIUnavailable)
	}
	return &state, nil
}

// PostJSON sends a JSON payload to the internal ai-service and decodes the response into dst.
func (c *Client) PostJSON(ctx context.Context, path string, reqBody any, dst any) error {
	if c == nil || c.baseURL == "" {
		return ErrAIUnavailable
	}

	payload, err := json.Marshal(reqBody)
	if err != nil {
		return fmt.Errorf("marshal ai request: %w", err)
	}

	req, err := c.newRequest(ctx, http.MethodPost, path, bytes.NewReader(payload), "application/json")
	if err != nil {
		return ErrAIUnavailable
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrAIUnavailable, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return c.decodeError(resp)
	}

	if dst != nil {
		if err := json.NewDecoder(io.LimitReader(resp.Body, c.maxRespBytes)).Decode(dst); err != nil {
			return fmt.Errorf("%w: decode response", ErrAIBadOutput)
		}
	}
	return nil
}

// ExtractCV forwards an in-memory PDF or DOCX CV to ai-service for structured extraction.
func (c *Client) ExtractCV(ctx context.Context, fileBytes []byte, contentType, lang string) (*domain.CVExtractResult, error) {
	if c == nil || c.baseURL == "" {
		return nil, ErrAIUnavailable
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)

	// use a synthetic filename so no user filename PII ever crosses to the sidecar or logs
	ext := "pdf"
	if strings.Contains(strings.ToLower(contentType), "wordprocessingml") {
		ext = "docx"
	}
	partHeader := make(textproto.MIMEHeader)
	partHeader.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="cv.%s"`, ext))
	partHeader.Set("Content-Type", contentType)

	part, err := writer.CreatePart(partHeader)
	if err != nil {
		return nil, fmt.Errorf("create cv multipart part: %w", err)
	}
	if _, err := part.Write(fileBytes); err != nil {
		return nil, fmt.Errorf("write cv multipart bytes: %w", err)
	}

	normalizedLang := "en"
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(lang)), "id") {
		normalizedLang = "id"
	}
	if err := writer.WriteField("lang", normalizedLang); err != nil {
		return nil, fmt.Errorf("write cv lang field: %w", err)
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("close cv multipart writer: %w", err)
	}

	req, err := c.newRequest(ctx, http.MethodPost, "/v1/cv/extract", &body, "application/json")
	if err != nil {
		return nil, ErrAIUnavailable
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrAIUnavailable, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, c.decodeError(resp)
	}

	var result domain.CVExtractResult
	if err := json.NewDecoder(io.LimitReader(resp.Body, c.maxRespBytes)).Decode(&result); err != nil {
		return nil, fmt.Errorf("%w: decode cv extraction response", ErrAIBadOutput)
	}
	if result.Profile.Skills == nil {
		result.Profile.Skills = []string{}
	}
	if result.Profile.Education == nil {
		result.Profile.Education = []domain.CVEducationItem{}
	}
	if result.Profile.Experience == nil {
		result.Profile.Experience = []domain.CVExperienceItem{}
	}
	if result.Profile.Languages == nil {
		result.Profile.Languages = []string{}
	}
	return &result, nil
}

// StreamSSE proxies an SSE response from ai-service, flushing promptly and canceling on disconnect.
func (c *Client) StreamSSE(ctx context.Context, path string, reqBody any, w http.ResponseWriter) error {
	if c == nil || c.baseURL == "" {
		return ErrAIUnavailable
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		return fmt.Errorf("%w: streaming unsupported", ErrAIUnavailable)
	}

	payload, err := json.Marshal(reqBody)
	if err != nil {
		return fmt.Errorf("marshal ai stream request: %w", err)
	}

	req, err := c.newRequest(ctx, http.MethodPost, path, bytes.NewReader(payload), "text/event-stream")
	if err != nil {
		return ErrAIUnavailable
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.streamClient.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrAIUnavailable, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return c.decodeError(resp)
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	reader := bufio.NewReader(resp.Body)
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
		}

		line, readErr := reader.ReadBytes('\n')
		if len(line) > 0 {
			if _, writeErr := w.Write(line); writeErr != nil {
				return writeErr
			}
			// flush at event boundaries (blank line) or end of chunk so tokens arrive immediately
			if len(bytes.TrimSpace(line)) == 0 {
				flusher.Flush()
			}
		}
		if readErr != nil {
			flusher.Flush()
			if errors.Is(readErr, io.EOF) {
				return nil
			}
			if ctx.Err() != nil {
				return ctx.Err()
			}
			return fmt.Errorf("%w: stream interrupted", ErrAIUnavailable)
		}
	}
}

func (c *Client) newRequest(ctx context.Context, method, path string, body io.Reader, accept string) (*http.Request, error) {
	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", accept)
	if c.secret != "" {
		req.Header.Set(serviceSecretHeader, c.secret)
	}
	if reqID := chimiddleware.GetReqID(ctx); reqID != "" {
		req.Header.Set("X-Request-ID", reqID)
	}
	return req, nil
}

func (c *Client) decodeError(resp *http.Response) error {
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 16<<10))
	var parsed sidecarErrorEnvelope
	if err := json.Unmarshal(raw, &parsed); err == nil && parsed.Error != nil && parsed.Error.Code != "" {
		msg := "AI service is currently unavailable"
		switch parsed.Error.Code {
		case "AI_INPUT_TOO_LARGE", "UNSUPPORTED_MEDIA_TYPE", "INVALID_FILE_UPLOAD":
			if strings.TrimSpace(parsed.Error.Message) != "" {
				msg = parsed.Error.Message
			}
		case "AI_BAD_OUTPUT":
			msg = "Unable to extract structured data from this CV"
		}
		// never forward upstream provider details verbatim to public callers
		return &APIError{
			StatusCode: resp.StatusCode,
			Code:       parsed.Error.Code,
			Message:    msg,
		}
	}
	return &APIError{
		StatusCode: resp.StatusCode,
		Code:       "AI_UNAVAILABLE",
		Message:    "AI service is currently unavailable",
	}
}
