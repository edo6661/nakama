package middleware

import (
	"encoding/json"
	"log"
	"sync"
	"time"
)

const (
	AIFeatureCVAutofill    = "cv_autofill"
	AIFeatureChatbotPublic = "chatbot_public"
	AIFeatureChatbotAuth   = "chatbot_auth"
)

// AIFeatureUsage holds aggregate daily counts for one AI feature (never content or PII).
type AIFeatureUsage struct {
	Requests    int `json:"requests"`
	Tokens      int `json:"tokens"`
	Refusals    int `json:"refusals"`
	RateLimited int `json:"rate_limited"`
	Errors      int `json:"errors"`
}

// AIUsageSnapshot exposes per-feature and total AI counts along with daily budget state.
type AIUsageSnapshot struct {
	DayWIB          string                    `json:"day_wib"`
	DailyBudget     int                       `json:"daily_budget"`
	BudgetUsed      int                       `json:"budget_used"`
	BudgetRemaining int                       `json:"budget_remaining"`
	Totals          AIFeatureUsage            `json:"totals"`
	Features        map[string]AIFeatureUsage `json:"features"`
}

type aiUsageLogEntry struct {
	Event     string `json:"event"`
	DayWIB    string `json:"day_wib"`
	Feature   string `json:"feature"`
	Outcome   string `json:"outcome"`
	Tokens    int    `json:"tokens"`
	Refused   bool   `json:"refused,omitempty"`
	ErrorCode string `json:"error_code,omitempty"`
}

// AIUsageTracker records per-feature AI counts in memory and resets daily at 00:00 WIB.
type AIUsageTracker struct {
	budget *DailyTokenBudget
	loc    *time.Location
	now    func() time.Time

	mu       sync.Mutex
	dayKey   string
	features map[string]*AIFeatureUsage
}

func NewAIUsageTracker(budget *DailyTokenBudget) *AIUsageTracker {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*60*60)
	}
	now := time.Now
	t := &AIUsageTracker{
		budget:   budget,
		loc:      loc,
		now:      now,
		dayKey:   now().In(loc).Format("2006-01-02"),
		features: newFeatureUsageMap(),
	}
	return t
}

func newFeatureUsageMap() map[string]*AIFeatureUsage {
	return map[string]*AIFeatureUsage{
		AIFeatureCVAutofill:    {},
		AIFeatureChatbotPublic: {},
		AIFeatureChatbotAuth:   {},
	}
}

func (u *AIUsageTracker) rollDayLocked(now time.Time) {
	currentDay := now.In(u.loc).Format("2006-01-02")
	if currentDay != u.dayKey {
		u.dayKey = currentDay
		u.features = newFeatureUsageMap()
	}
}

func (u *AIUsageTracker) featureLocked(feature string) *AIFeatureUsage {
	entry, ok := u.features[feature]
	if !ok {
		entry = &AIFeatureUsage{}
		u.features[feature] = entry
	}
	return entry
}

func emitUsageLog(entry aiUsageLogEntry) {
	raw, err := json.Marshal(entry)
	if err != nil {
		return
	}
	log.Printf("%s", raw)
}

// RecordSuccess increments request, token, and optional refusal counters for a completed AI call.
func (u *AIUsageTracker) RecordSuccess(feature string, tokens int, refused bool) {
	if u == nil {
		return
	}
	u.mu.Lock()
	u.rollDayLocked(u.now())
	entry := u.featureLocked(feature)
	entry.Requests++
	if tokens > 0 {
		entry.Tokens += tokens
	}
	if refused {
		entry.Refusals++
	}
	day := u.dayKey
	u.mu.Unlock()

	outcome := "ok"
	if refused {
		outcome = "refused"
	}
	emitUsageLog(aiUsageLogEntry{
		Event:   "ai_usage",
		DayWIB:  day,
		Feature: feature,
		Outcome: outcome,
		Tokens:  max(tokens, 0),
		Refused: refused,
	})
}

// RecordError increments request, token, and error counters when an AI call fails.
func (u *AIUsageTracker) RecordError(feature string, tokens int, errorCode string) {
	if u == nil {
		return
	}
	u.mu.Lock()
	u.rollDayLocked(u.now())
	entry := u.featureLocked(feature)
	entry.Requests++
	if tokens > 0 {
		entry.Tokens += tokens
	}
	entry.Errors++
	day := u.dayKey
	u.mu.Unlock()

	emitUsageLog(aiUsageLogEntry{
		Event:     "ai_usage",
		DayWIB:    day,
		Feature:   feature,
		Outcome:   "error",
		Tokens:    max(tokens, 0),
		ErrorCode: errorCode,
	})
}

// RecordRateLimited increments request and rate-limited counters on 429 AI_RATE_LIMITED.
func (u *AIUsageTracker) RecordRateLimited(feature string) {
	if u == nil {
		return
	}
	u.mu.Lock()
	u.rollDayLocked(u.now())
	entry := u.featureLocked(feature)
	entry.Requests++
	entry.RateLimited++
	day := u.dayKey
	u.mu.Unlock()

	emitUsageLog(aiUsageLogEntry{
		Event:     "ai_usage",
		DayWIB:    day,
		Feature:   feature,
		Outcome:   "rate_limited",
		ErrorCode: "AI_RATE_LIMITED",
	})
}

// RecordBudgetExceeded increments request and error counters on 429 AI_BUDGET_EXCEEDED.
func (u *AIUsageTracker) RecordBudgetExceeded(feature string) {
	if u == nil {
		return
	}
	u.mu.Lock()
	u.rollDayLocked(u.now())
	entry := u.featureLocked(feature)
	entry.Requests++
	entry.Errors++
	day := u.dayKey
	u.mu.Unlock()

	emitUsageLog(aiUsageLogEntry{
		Event:     "ai_usage",
		DayWIB:    day,
		Feature:   feature,
		Outcome:   "budget_exceeded",
		ErrorCode: "AI_BUDGET_EXCEEDED",
	})
}

// Snapshot returns a copy of today's counts and daily token budget totals.
func (u *AIUsageTracker) Snapshot() AIUsageSnapshot {
	if u == nil {
		return AIUsageSnapshot{
			Features: map[string]AIFeatureUsage{},
		}
	}
	u.mu.Lock()
	u.rollDayLocked(u.now())
	day := u.dayKey
	features := make(map[string]AIFeatureUsage, len(u.features))
	var totals AIFeatureUsage
	for name, entry := range u.features {
		copied := *entry
		features[name] = copied
		totals.Requests += copied.Requests
		totals.Tokens += copied.Tokens
		totals.Refusals += copied.Refusals
		totals.RateLimited += copied.RateLimited
		totals.Errors += copied.Errors
	}
	u.mu.Unlock()

	var budgetLimit, budgetUsed, budgetRemaining int
	if u.budget != nil {
		_, budgetLimit, budgetUsed, budgetRemaining = u.budget.Snapshot()
	}

	return AIUsageSnapshot{
		DayWIB:          day,
		DailyBudget:     budgetLimit,
		BudgetUsed:      budgetUsed,
		BudgetRemaining: budgetRemaining,
		Totals:          totals,
		Features:        features,
	}
}
