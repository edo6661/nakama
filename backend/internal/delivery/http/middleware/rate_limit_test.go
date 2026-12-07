package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestRateLimiter_WindowRefillAndCleanup(t *testing.T) {
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	rl := NewRateLimiter(2, time.Minute, 5*time.Minute)
	rl.now = func() time.Time { return now }

	if allowed, _ := rl.AllowAt("ip:1.1.1.1", now); !allowed {
		t.Fatalf("expected first request to be allowed")
	}
	if allowed, _ := rl.AllowAt("ip:1.1.1.1", now); !allowed {
		t.Fatalf("expected second request within burst to be allowed")
	}
	if allowed, delay := rl.AllowAt("ip:1.1.1.1", now); allowed || delay <= 0 {
		t.Fatalf("expected third request to be rate-limited with positive delay")
	}

	// another key has an independent bucket
	if allowed, _ := rl.AllowAt("ip:2.2.2.2", now); !allowed {
		t.Fatalf("expected independent key to be allowed")
	}

	// advance 30 seconds (half of 1 minute window at 2 req/min -> 1 token refilled)
	now = now.Add(30 * time.Second)
	if allowed, _ := rl.AllowAt("ip:1.1.1.1", now); !allowed {
		t.Fatalf("expected token refill after 30s")
	}
	if allowed, _ := rl.AllowAt("ip:1.1.1.1", now); allowed {
		t.Fatalf("expected second request immediately after single token refill to be denied")
	}

	// advance past idleTTL for ip:2.2.2.2 while touching ip:1.1.1.1
	now = now.Add(4*time.Minute + 40*time.Second)
	if allowed, _ := rl.AllowAt("ip:1.1.1.1", now); !allowed {
		t.Fatalf("expected full bucket refill for active key")
	}
	removed := rl.CleanupAt(now)
	if removed != 1 {
		t.Fatalf("expected 1 stale key removed, got %d", removed)
	}
	if rl.Len() != 1 {
		t.Fatalf("expected 1 active key remaining, got %d", rl.Len())
	}
}

func TestRateLimiter_MiddlewareReturns429AndRetryAfter(t *testing.T) {
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	rl := NewRateLimiter(1, time.Minute, 5*time.Minute)
	rl.now = func() time.Time { return now }

	handler := rl.Middleware(func(r *http.Request) string { return "ip:test" })(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
		}),
	)

	req1 := httptest.NewRequest(http.MethodGet, "/api/v1/ai/status", nil)
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("expected first request 200, got %d", rec1.Code)
	}

	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/ai/status", nil)
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("expected second request 429, got %d", rec2.Code)
	}
	if rec2.Header().Get("Retry-After") == "" {
		t.Fatalf("expected Retry-After header on 429 response")
	}
	env := decodeEnvelope(t, rec2)
	if env.Success {
		t.Fatalf("expected success=false on 429")
	}
	errMap, ok := env.Error.Code, env.Error != nil
	if !ok || errMap != "AI_RATE_LIMITED" {
		t.Fatalf("expected AI_RATE_LIMITED error code, got %+v", env.Error)
	}
}
