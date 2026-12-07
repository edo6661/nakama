package middleware

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
)

func TestResolveClientIP(t *testing.T) {
	trusted, err := ParseTrustedProxies([]string{"10.0.0.0/8", "127.0.0.1"})
	if err != nil {
		t.Fatalf("unexpected ParseTrustedProxies error: %v", err)
	}

	t.Run("untrusted peer ignores forwarded headers", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/ai/status", nil)
		req.RemoteAddr = "203.0.113.55:44210"
		req.Header.Set("X-Forwarded-For", "198.51.100.10")
		req.Header.Set("X-Real-IP", "198.51.100.11")

		got := ResolveClientIP(req, trusted)
		if got != "203.0.113.55" {
			t.Fatalf("expected peer ip 203.0.113.55, got %s", got)
		}
	})

	t.Run("empty trusted proxy list ignores forwarded headers", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/ai/status", nil)
		req.RemoteAddr = "127.0.0.1:50001"
		req.Header.Set("X-Forwarded-For", "198.51.100.10")

		got := ResolveClientIP(req, nil)
		if got != "127.0.0.1" {
			t.Fatalf("expected peer ip 127.0.0.1, got %s", got)
		}
	})

	t.Run("trusted proxy resolves rightmost untrusted xff hop", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/ai/status", nil)
		req.RemoteAddr = "10.1.2.3:8080"
		// leftmost ip is client-spoofed; 198.51.100.77 is the genuine client before our trusted proxy 10.0.0.5
		req.Header.Set("X-Forwarded-For", "1.1.1.1, 198.51.100.77, 10.0.0.5")

		got := ResolveClientIP(req, trusted)
		if got != "198.51.100.77" {
			t.Fatalf("expected 198.51.100.77, got %s", got)
		}
	})

	t.Run("trusted proxy falls back to x-real-ip when xff absent", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/ai/status", nil)
		req.RemoteAddr = "127.0.0.1:3456"
		req.Header.Set("X-Real-IP", "198.51.100.42")

		got := ResolveClientIP(req, trusted)
		if got != "198.51.100.42" {
			t.Fatalf("expected 198.51.100.42, got %s", got)
		}
	})

	t.Run("capture peer ip preserves real remote addr across RealIP middleware", func(t *testing.T) {
		var captured string
		handler := CapturePeerIP()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// simulate chi RealIP overwriting RemoteAddr
			r.RemoteAddr = "1.2.3.4"
			captured = ResolveClientIP(r, []netip.Prefix{})
			w.WriteHeader(http.StatusOK)
		}))

		req := httptest.NewRequest(http.MethodGet, "/api/v1/ai/status", nil)
		req.RemoteAddr = "203.0.113.9:12345"
		req.Header.Set("X-Forwarded-For", "1.2.3.4")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if captured != "203.0.113.9" {
			t.Fatalf("expected captured peer ip 203.0.113.9, got %s", captured)
		}
	})
}
