package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/nakama-hris/backend/internal/config"
	"github.com/nakama-hris/backend/internal/delivery/http/middleware"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
	airepo "github.com/nakama-hris/backend/internal/repository/ai"
)

type AIFeatureFlags struct {
	CVAutofill    bool `json:"cv_autofill"`
	ChatbotPublic bool `json:"chatbot_public"`
	ChatbotAuth   bool `json:"chatbot_auth"`
}

type AIStatusResponse struct {
	Enabled   bool           `json:"enabled"`
	Available bool           `json:"available"`
	Features  AIFeatureFlags `json:"features"`
}

type AIAdminStatusResponse struct {
	LLMState        string     `json:"llm_state"`
	CooldownUntil   *time.Time `json:"cooldown_until"`
	ModelsCooling   []string   `json:"models_cooling"`
	BudgetRemaining int        `json:"budget_remaining"`
}

type AIHandler struct {
	cfg      *config.Config
	aiClient *airepo.Client
	budget   *middleware.DailyTokenBudget
}

func NewAIHandler(cfg *config.Config, aiClient *airepo.Client, budget *middleware.DailyTokenBudget) *AIHandler {
	return &AIHandler{
		cfg:      cfg,
		aiClient: aiClient,
		budget:   budget,
	}
}

// GetStatus exposes public AI availability without leaking provider internals or llm_state.
func (h *AIHandler) GetStatus(w http.ResponseWriter, r *http.Request) {
	status := AIStatusResponse{
		Enabled:   h.cfg.AIEnabled,
		Available: false,
		Features: AIFeatureFlags{
			CVAutofill:    false,
			ChatbotPublic: false,
			ChatbotAuth:   false,
		},
	}

	if !h.cfg.AIEnabled || h.budget.Remaining() <= 0 {
		response.Success(w, http.StatusOK, "AI status fetched", status)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	state, err := h.aiClient.GetState(ctx)
	if err == nil && state != nil {
		hasLLM := state.LLMConfigured || state.FakeMode
		blocked := state.InCooldown || state.LLMState == "quota_exhausted" || state.LLMState == "key_invalid"
		status.Available = hasLLM && !blocked
		status.Features.CVAutofill = status.Available
		status.Features.ChatbotPublic = status.Available
		status.Features.ChatbotAuth = status.Available
	}

	response.Success(w, http.StatusOK, "AI status fetched", status)
}

// GetAdminStatus exposes internal LLM state and cooldown metadata exclusively to Super Admin.
func (h *AIHandler) GetAdminStatus(w http.ResponseWriter, r *http.Request) {
	res := AIAdminStatusResponse{
		LLMState:        "ok",
		CooldownUntil:   nil,
		ModelsCooling:   []string{},
		BudgetRemaining: h.budget.Remaining(),
	}

	if !h.cfg.AIEnabled {
		response.Success(w, http.StatusOK, "AI admin status fetched", res)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	state, err := h.aiClient.GetState(ctx)
	if err != nil || state == nil {
		res.LLMState = "degraded"
		response.Success(w, http.StatusOK, "AI admin status fetched", res)
		return
	}

	res.LLMState = state.LLMState
	res.CooldownUntil = state.CooldownUntil
	if len(state.ModelsCooling) > 0 {
		res.ModelsCooling = state.ModelsCooling
	}

	response.Success(w, http.StatusOK, "AI admin status fetched", res)
}

// PublicChat streams public-scope Nakama answers over SSE with per-IP limits and strict caps.
func (h *AIHandler) PublicChat(w http.ResponseWriter, r *http.Request) {
	if secret := strings.TrimSpace(h.cfg.TurnstileSecret); secret != "" {
		token := strings.TrimSpace(r.Header.Get("X-Turnstile-Token"))
		remoteIP := middleware.ResolveClientIP(r, h.cfg.TrustedProxyPrefixes)
		if !verifyTurnstileToken(r.Context(), secret, token, remoteIP) {
			response.Error(w, http.StatusForbidden, "Human verification failed", &response.ErrorDetail{
				Code: "TURNSTILE_FAILED",
			})
			return
		}
	}

	h.handleChat(w, r, "public", nil)
}

// AuthChat streams authenticated-scope Nakama RAG answers over SSE with per-user limits.
func (h *AIHandler) AuthChat(w http.ResponseWriter, r *http.Request) {
	claims, ok := domain.GetAuthContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
			Code: "UNAUTHORIZED",
		})
		return
	}

	// forward only non-sensitive role names; never company_id or bearer token
	var roles []string
	if strings.TrimSpace(claims.Role) != "" {
		roles = []string{strings.TrimSpace(claims.Role)}
	}
	h.handleChat(w, r, "auth", roles)
}

func (h *AIHandler) handleChat(w http.ResponseWriter, r *http.Request, mode string, roles []string) {
	var req domain.ChatRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		if middleware.IsBodyTooLargeError(err) {
			response.Error(w, http.StatusRequestEntityTooLarge, "Chat request exceeds maximum allowed size", &response.ErrorDetail{
				Code: "AI_INPUT_TOO_LARGE",
			})
			return
		}
		response.Error(w, http.StatusBadRequest, "Invalid JSON request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	if len(req.Messages) == 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"messages": "at least one message is required"},
		})
		return
	}

	maxMessages := h.cfg.AIMaxHistoryMessages + 1
	if len(req.Messages) > maxMessages {
		response.Error(w, http.StatusRequestEntityTooLarge, "Chat history exceeds maximum allowed messages", &response.ErrorDetail{
			Code: "AI_INPUT_TOO_LARGE",
		})
		return
	}

	sanitized := make([]domain.ChatMessage, 0, len(req.Messages))
	for _, msg := range req.Messages {
		role := strings.ToLower(strings.TrimSpace(msg.Role))
		if role != "user" && role != "assistant" {
			response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"messages": "only user and assistant roles are allowed"},
			})
			return
		}
		content := strings.TrimSpace(msg.Content)
		if content == "" {
			response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"messages": "message content cannot be empty"},
			})
			return
		}
		if utf8.RuneCountInString(content) > h.cfg.AIMaxInputChars {
			response.Error(w, http.StatusRequestEntityTooLarge, "Message exceeds maximum allowed length", &response.ErrorDetail{
				Code: "AI_INPUT_TOO_LARGE",
			})
			return
		}
		sanitized = append(sanitized, domain.ChatMessage{
			Role:    role,
			Content: content,
		})
	}

	if sanitized[len(sanitized)-1].Role != "user" {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"messages": "latest message must be from user"},
		})
		return
	}

	lang := normalizeChatLang(req.Lang, r.Header.Get("Accept-Language"))
	proxyReq := domain.ChatProxyRequest{
		Messages: sanitized,
		Mode:     mode,
		Lang:     lang,
	}

	extraHeaders := map[string]string{
		"X-User-Lang": lang,
	}
	if mode == "auth" && len(roles) > 0 {
		extraHeaders["X-User-Roles"] = strings.Join(roles, ",")
	}

	streamTimeout := max(h.cfg.AIRequestTimeout*2, 60*time.Second)
	ctx, cancel := context.WithTimeout(r.Context(), streamTimeout)
	defer cancel()

	totalTokens, streamStarted, err := h.aiClient.StreamChat(ctx, "/v1/chat/stream", proxyReq, extraHeaders, w)
	if totalTokens > 0 && h.budget != nil {
		h.budget.Consume(totalTokens)
	}
	if err != nil && !streamStarted {
		if errors.Is(err, context.Canceled) {
			return
		}
		var apiErr *airepo.APIError
		switch {
		case errors.Is(err, airepo.ErrAIInputTooLarge):
			msg := "Message exceeds maximum allowed size"
			if errors.As(err, &apiErr) && strings.TrimSpace(apiErr.Message) != "" {
				msg = apiErr.Message
			}
			response.Error(w, http.StatusRequestEntityTooLarge, msg, &response.ErrorDetail{
				Code: "AI_INPUT_TOO_LARGE",
			})
		case errors.Is(err, airepo.ErrAIBadOutput):
			response.Error(w, http.StatusUnprocessableEntity, "Unable to generate a valid response", &response.ErrorDetail{
				Code: "AI_BAD_OUTPUT",
			})
		default:
			response.Error(w, http.StatusServiceUnavailable, "AI service is currently unavailable", &response.ErrorDetail{
				Code: "AI_UNAVAILABLE",
			})
		}
	}
}

func normalizeChatLang(rawLang, acceptLanguage string) string {
	candidate := strings.ToLower(strings.TrimSpace(rawLang))
	if candidate == "" {
		candidate = strings.ToLower(strings.TrimSpace(acceptLanguage))
	}
	if strings.HasPrefix(candidate, "id") {
		return "id"
	}
	return "en"
}

func verifyTurnstileToken(ctx context.Context, secret, token, remoteIP string) bool {
	if token == "" {
		return false
	}
	verifyCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	form := url.Values{}
	form.Set("secret", secret)
	form.Set("response", token)
	if remoteIP != "" {
		form.Set("remoteip", remoteIP)
	}

	req, err := http.NewRequestWithContext(
		verifyCtx,
		http.MethodPost,
		"https://challenges.cloudflare.com/turnstile/v0/siteverify",
		strings.NewReader(form.Encode()),
	)
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()

	var result struct {
		Success bool `json:"success"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return false
	}
	return result.Success
}
