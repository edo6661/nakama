package middleware

import (
	"context"
	"math"
	"net/http"
	"net/netip"
	"strconv"
	"sync"
	"time"

	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
	"golang.org/x/time/rate"
)

type limiterEntry struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

// RateLimiter provides an in-memory per-instance token-bucket limiter with idle key cleanup.
// Note: state is local to a single backend instance (sufficient for single-instance deployment).
type RateLimiter struct {
	limit   rate.Limit
	burst   int
	idleTTL time.Duration
	now     func() time.Time

	mu      sync.Mutex
	entries map[string]*limiterEntry
}

func NewRateLimiter(maxRequests int, window time.Duration, idleTTL time.Duration) *RateLimiter {
	if maxRequests <= 0 {
		maxRequests = 1
	}
	if window <= 0 {
		window = time.Minute
	}
	if idleTTL <= 0 {
		idleTTL = 10 * time.Minute
	}
	perSecond := rate.Limit(float64(maxRequests) / window.Seconds())
	return &RateLimiter{
		limit:   perSecond,
		burst:   maxRequests,
		idleTTL: idleTTL,
		now:     time.Now,
		entries: make(map[string]*limiterEntry),
	}
}

// AllowAt checks if a request for key is permitted at timestamp t and returns retry delay if denied.
func (rl *RateLimiter) AllowAt(key string, t time.Time) (bool, time.Duration) {
	if key == "" {
		key = "unknown"
	}

	rl.mu.Lock()
	defer rl.mu.Unlock()

	entry, exists := rl.entries[key]
	if !exists {
		entry = &limiterEntry{
			limiter:  rate.NewLimiter(rl.limit, rl.burst),
			lastSeen: t,
		}
		rl.entries[key] = entry
	} else {
		entry.lastSeen = t
	}

	rsv := entry.limiter.ReserveN(t, 1)
	if !rsv.OK() {
		return false, time.Second
	}
	delay := rsv.DelayFrom(t)
	if delay > 0 {
		// cancel denied reservation so blocked bursts do not drain future quota
		rsv.CancelAt(t)
		return false, delay
	}
	return true, 0
}

// Cleanup evicts limiter entries that have been idle longer than idleTTL.
func (rl *RateLimiter) Cleanup() int {
	return rl.CleanupAt(rl.now())
}

func (rl *RateLimiter) CleanupAt(now time.Time) int {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	removed := 0
	for key, entry := range rl.entries {
		if now.Sub(entry.lastSeen) >= rl.idleTTL {
			delete(rl.entries, key)
			removed++
		}
	}
	return removed
}

func (rl *RateLimiter) Len() int {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	return len(rl.entries)
}

// StartCleanup periodically removes stale keys until ctx is canceled.
func (rl *RateLimiter) StartCleanup(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = time.Minute
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				rl.Cleanup()
			}
		}
	}()
}

// Middleware enforces the rate limit and returns 429 AI_RATE_LIMITED with Retry-After.
func (rl *RateLimiter) Middleware(keyFunc func(*http.Request) string) func(http.Handler) http.Handler {
	return rl.MiddlewareWithHook(keyFunc, nil)
}

// MiddlewareWithHook enforces the rate limit and invokes onLimited when a request is rejected.
func (rl *RateLimiter) MiddlewareWithHook(keyFunc func(*http.Request) string, onLimited func()) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := keyFunc(r)
			allowed, delay := rl.AllowAt(key, rl.now())
			if !allowed {
				if onLimited != nil {
					onLimited()
				}
				retrySeconds := int(math.Ceil(delay.Seconds()))
				if retrySeconds < 1 {
					retrySeconds = 1
				}
				w.Header().Set("Retry-After", strconv.Itoa(retrySeconds))
				response.Error(w, http.StatusTooManyRequests, "Too many requests, please try again later", &response.ErrorDetail{
					Code: "AI_RATE_LIMITED",
				})
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// IPRateKey keys requests by resolved client IP.
func IPRateKey(trustedProxies []netip.Prefix) func(*http.Request) string {
	return func(r *http.Request) string {
		return "ip:" + ResolveClientIP(r, trustedProxies)
	}
}

// UserRateKey keys authenticated requests by user ID, falling back to client IP.
func UserRateKey(trustedProxies []netip.Prefix) func(*http.Request) string {
	return func(r *http.Request) string {
		if claims, ok := domain.GetAuthContext(r.Context()); ok {
			return "user:" + claims.UserID.String()
		}
		return "ip:" + ResolveClientIP(r, trustedProxies)
	}
}
