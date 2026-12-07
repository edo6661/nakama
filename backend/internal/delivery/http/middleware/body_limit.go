package middleware

import (
	"errors"
	"net/http"

	"github.com/nakama-hris/backend/internal/delivery/http/response"
)

// LimitBody caps incoming request bodies and rejects oversized payloads with AI_INPUT_TOO_LARGE.
func LimitBody(maxBytes int64) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if maxBytes <= 0 {
				next.ServeHTTP(w, r)
				return
			}
			if r.ContentLength > maxBytes {
				response.Error(w, http.StatusRequestEntityTooLarge, "Request payload exceeds maximum allowed size", &response.ErrorDetail{
					Code: "AI_INPUT_TOO_LARGE",
				})
				return
			}
			r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
			next.ServeHTTP(w, r)
		})
	}
}

// IsBodyTooLargeError reports whether a read/decode failure was caused by LimitBody.
func IsBodyTooLargeError(err error) bool {
	var maxErr *http.MaxBytesError
	return errors.As(err, &maxErr)
}

// RequireAIEnabled hides AI feature routes when AI_ENABLED=false.
func RequireAIEnabled(enabled bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !enabled {
				response.Error(w, http.StatusNotFound, "Route not found", &response.ErrorDetail{
					Code: "AI_DISABLED",
				})
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
