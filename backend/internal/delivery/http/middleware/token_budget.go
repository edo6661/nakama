package middleware

import (
	"net/http"
	"sync"
	"time"

	"github.com/nakama-hris/backend/internal/delivery/http/response"
)

// DailyTokenBudget tracks cumulative AI token usage in memory and resets at 00:00 WIB.
// Limitation: counts are per-instance and reset when the API process restarts.
type DailyTokenBudget struct {
	dailyLimit int
	loc        *time.Location
	now        func() time.Time

	mu     sync.Mutex
	dayKey string
	used   int
}

func NewDailyTokenBudget(dailyLimit int) *DailyTokenBudget {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*60*60)
	}
	now := time.Now
	return &DailyTokenBudget{
		dailyLimit: dailyLimit,
		loc:        loc,
		now:        now,
		dayKey:     now().In(loc).Format("2006-01-02"),
	}
}

func (b *DailyTokenBudget) rollDayLocked(now time.Time) {
	currentDay := now.In(b.loc).Format("2006-01-02")
	if currentDay != b.dayKey {
		b.dayKey = currentDay
		b.used = 0
	}
}

// Consume records tokens spent by an AI call against today's budget.
func (b *DailyTokenBudget) Consume(tokens int) {
	if b == nil || tokens <= 0 {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.rollDayLocked(b.now())
	b.used += tokens
}

// Remaining returns how many tokens remain before today's cap is reached.
func (b *DailyTokenBudget) Remaining() int {
	_, _, _, rem := b.Snapshot()
	return rem
}

// Snapshot returns the WIB day key, daily limit, tokens used, and tokens remaining atomically.
func (b *DailyTokenBudget) Snapshot() (dayKey string, dailyLimit int, used int, remaining int) {
	if b == nil || b.dailyLimit <= 0 {
		return "", 0, 0, 0
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.rollDayLocked(b.now())
	rem := b.dailyLimit - b.used
	if rem < 0 {
		rem = 0
	}
	return b.dayKey, b.dailyLimit, b.used, rem
}

// RequireBudget blocks new AI calls once the daily token cap is exhausted.
func (b *DailyTokenBudget) RequireBudget() func(http.Handler) http.Handler {
	return b.RequireBudgetFor("", nil)
}

// RequireBudgetFor enforces the daily token cap and records budget-exceeded events for the feature.
func (b *DailyTokenBudget) RequireBudgetFor(feature string, usage *AIUsageTracker) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if b.Remaining() <= 0 {
				if usage != nil && feature != "" {
					usage.RecordBudgetExceeded(feature)
				}
				response.Error(w, http.StatusTooManyRequests, "The assistant is unavailable right now, please try again later", &response.ErrorDetail{
					Code: "AI_BUDGET_EXCEEDED",
				})
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
