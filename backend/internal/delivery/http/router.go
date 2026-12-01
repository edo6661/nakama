package http

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/nakama-hris/backend/internal/config"
	"github.com/nakama-hris/backend/internal/delivery/http/handler"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
)

func NewRouter(cfg *config.Config, healthHandler *handler.HealthHandler) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Requested-With"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.NotFound(func(w http.ResponseWriter, r *http.Request) {
		response.Error(w, http.StatusNotFound, "Route not found", &response.ErrorDetail{
			Code: "ROUTE_NOT_FOUND",
		})
	})

	r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		response.Error(w, http.StatusMethodNotAllowed, "Method not allowed", &response.ErrorDetail{
			Code: "METHOD_NOT_ALLOWED",
		})
	})

	r.Route("/api/v1", func(r chi.Router) {
		r.Get("/health", healthHandler.Check)
	})

	return r
}

