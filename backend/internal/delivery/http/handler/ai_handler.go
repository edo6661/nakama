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
	usage    *middleware.AIUsageTracker
	audit    domain.AuditService
}

const auditActionAIChatTool = "AI_CHAT_TOOL"

// only names known to ai-service are audited so the sidecar cannot inject arbitrary audit text
var allowedChatTools = map[string]struct{}{
	"get_my_profile":            {},
	"get_my_leave_balance":      {},
	"get_my_leave_requests":     {},
	"get_my_attendance_today":   {},
	"get_my_attendance_summary": {},
	"get_my_latest_payslip":     {},
	"get_my_kpi_summary":        {},
	"get_my_pending_items":      {},
}

var allowedChatToolStatuses = map[string]struct{}{
	"ok":           {},
	"forbidden":    {},
	"not_found":    {},
	"unauthorized": {},
	"unavailable":  {},
	"invalid_args": {},
}

func NewAIHandler(cfg *config.Config, aiClient *airepo.Client, budget *middleware.DailyTokenBudget, usage *middleware.AIUsageTracker, audit domain.AuditService) *AIHandler {
	return &AIHandler{
		cfg:      cfg,
		aiClient: aiClient,
		budget:   budget,
		usage:    usage,
		audit:    audit,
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

// GetUsage exposes daily per-feature AI counts (without content or PII) to Admin and Super Admin.
func (h *AIHandler) GetUsage(w http.ResponseWriter, r *http.Request) {
	if h.usage == nil {
		response.Success(w, http.StatusOK, "AI usage fetched", middleware.AIUsageSnapshot{
			Features: map[string]middleware.AIFeatureUsage{},
		})
		return
	}
	response.Success(w, http.StatusOK, "AI usage fetched", h.usage.Snapshot())
}

// PublicChat streams public-scope Nakama answers over SSE with per-IP limits and strict caps.
func (h *AIHandler) PublicChat(w http.ResponseWriter, r *http.Request) {
	if secret := strings.TrimSpace(h.cfg.TurnstileSecret); secret != "" {
		token := strings.TrimSpace(r.Header.Get("X-Turnstile-Token"))
		remoteIP := middleware.ResolveClientIP(r, h.cfg.TrustedProxyPrefixes)
		if !verifyTurnstileToken(r.Context(), secret, token, remoteIP) {
			h.usage.RecordError(middleware.AIFeatureChatbotPublic, 0, "TURNSTILE_FAILED")
			response.Error(w, http.StatusForbidden, "Human verification failed", &response.ErrorDetail{
				Code: "TURNSTILE_FAILED",
			})
			return
		}
	}

	h.handleChat(w, r, "public", nil, "")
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

	// forward only non-sensitive role names; never company_id
	var roles []string
	if strings.TrimSpace(claims.Role) != "" {
		roles = []string{strings.TrimSpace(claims.Role)}
	}

	// the caller's own (already validated) bearer lets read-only tools hit the api under the same rbac
	userAuth := ""
	if raw := strings.TrimSpace(r.Header.Get("Authorization")); strings.HasPrefix(raw, "Bearer ") {
		userAuth = raw
	}
	tools := h.handleChat(w, r, "auth", roles, userAuth)
	h.recordToolAudit(r.Context(), claims, tools)
}

func (h *AIHandler) recordToolAudit(reqCtx context.Context, claims *domain.AuthClaims, tools []airepo.ChatToolUse) {
	if h.audit == nil || len(tools) == 0 {
		return
	}
	// detach from the request so a client disconnect does not drop the audit rows
	ctx, cancel := context.WithTimeout(context.WithoutCancel(reqCtx), 3*time.Second)
	defer cancel()
	for _, use := range tools {
		if _, known := allowedChatTools[use.Tool]; !known {
			continue
		}
		if _, known := allowedChatToolStatuses[use.Status]; !known {
			continue
		}
		_ = h.audit.Record(ctx, auditActionAIChatTool, "ai_chat", claims.UserID, map[string]any{
			"tool":   use.Tool,
			"status": use.Status,
		})
	}
}

// handleChat proxies one chat turn and returns the audit-safe tool uses reported by ai-service.
func (h *AIHandler) handleChat(w http.ResponseWriter, r *http.Request, mode string, roles []string, userAuth string) []airepo.ChatToolUse {
	feature := middleware.AIFeatureChatbotPublic
	if mode == "auth" {
		feature = middleware.AIFeatureChatbotAuth
	}

	var req domain.ChatRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		if middleware.IsBodyTooLargeError(err) {
			h.usage.RecordError(feature, 0, "AI_INPUT_TOO_LARGE")
			response.Error(w, http.StatusRequestEntityTooLarge, "Chat request exceeds maximum allowed size", &response.ErrorDetail{
				Code: "AI_INPUT_TOO_LARGE",
			})
			return nil
		}
		h.usage.RecordError(feature, 0, "INVALID_REQUEST")
		response.Error(w, http.StatusBadRequest, "Invalid JSON request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return nil
	}

	if len(req.Messages) == 0 {
		h.usage.RecordError(feature, 0, "VALIDATION_ERROR")
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"messages": "at least one message is required"},
		})
		return nil
	}

	maxMessages := h.cfg.AIMaxHistoryMessages + 1
	if len(req.Messages) > maxMessages {
		h.usage.RecordError(feature, 0, "AI_INPUT_TOO_LARGE")
		response.Error(w, http.StatusRequestEntityTooLarge, "Chat history exceeds maximum allowed messages", &response.ErrorDetail{
			Code: "AI_INPUT_TOO_LARGE",
		})
		return nil
	}

	sanitized := make([]domain.ChatMessage, 0, len(req.Messages))
	for _, msg := range req.Messages {
		role := strings.ToLower(strings.TrimSpace(msg.Role))
		if role != "user" && role != "assistant" {
			h.usage.RecordError(feature, 0, "VALIDATION_ERROR")
			response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"messages": "only user and assistant roles are allowed"},
			})
			return nil
		}
		content := strings.TrimSpace(msg.Content)
		if content == "" {
			h.usage.RecordError(feature, 0, "VALIDATION_ERROR")
			response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"messages": "message content cannot be empty"},
			})
			return nil
		}
		if utf8.RuneCountInString(content) > h.cfg.AIMaxInputChars {
			h.usage.RecordError(feature, 0, "AI_INPUT_TOO_LARGE")
			response.Error(w, http.StatusRequestEntityTooLarge, "Message exceeds maximum allowed length", &response.ErrorDetail{
				Code: "AI_INPUT_TOO_LARGE",
			})
			return nil
		}
		sanitized = append(sanitized, domain.ChatMessage{
			Role:    role,
			Content: content,
		})
	}

	if sanitized[len(sanitized)-1].Role != "user" {
		h.usage.RecordError(feature, 0, "VALIDATION_ERROR")
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"messages": "latest message must be from user"},
		})
		return nil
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
	// bearer pass-through is limited to the authenticated route; never logged
	if mode == "auth" && userAuth != "" {
		extraHeaders["X-User-Authorization"] = userAuth
	}

	streamTimeout := max(h.cfg.AIRequestTimeout*2, 60*time.Second)
	ctx, cancel := context.WithTimeout(r.Context(), streamTimeout)
	defer cancel()

	summary, streamStarted, err := h.aiClient.StreamChat(ctx, "/v1/chat/stream", proxyReq, extraHeaders, w)
	if summary.TotalTokens > 0 && h.budget != nil {
		h.budget.Consume(summary.TotalTokens)
	}
	if summary.StreamErrorCode != "" {
		h.usage.RecordError(feature, summary.TotalTokens, summary.StreamErrorCode)
		return summary.Tools
	}
	if err != nil {
		if errors.Is(err, context.Canceled) {
			h.usage.RecordSuccess(feature, summary.TotalTokens, summary.Refused)
			return summary.Tools
		}
		errCode := "AI_UNAVAILABLE"
		switch {
		case errors.Is(err, airepo.ErrAIInputTooLarge):
			errCode = "AI_INPUT_TOO_LARGE"
		case errors.Is(err, airepo.ErrAIBadOutput):
			errCode = "AI_BAD_OUTPUT"
		}
		h.usage.RecordError(feature, summary.TotalTokens, errCode)
		if !streamStarted {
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
		return summary.Tools
	}
	h.usage.RecordSuccess(feature, summary.TotalTokens, summary.Refused)
	return summary.Tools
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
