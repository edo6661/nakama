package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/nakama-hris/backend/internal/config"
	"github.com/nakama-hris/backend/internal/delivery/http/middleware"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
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
		// feature flags stay false until their respective scopes (02/03, 05, 06/07) are completed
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
