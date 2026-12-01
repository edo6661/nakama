package http

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/nakama-hris/backend/internal/config"
	"github.com/nakama-hris/backend/internal/delivery/http/handler"
	"github.com/nakama-hris/backend/internal/delivery/http/middleware"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
)

func NewRouter(
	cfg *config.Config,
	healthHandler *handler.HealthHandler,
	authHandler *handler.AuthHandler,
	superAdminHandler *handler.SuperAdminHandler,
) http.Handler {
	r := chi.NewRouter()

	r.Use(chimiddleware.RequestID)
	r.Use(chimiddleware.RealIP)
	r.Use(chimiddleware.Logger)
	r.Use(chimiddleware.Recoverer)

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

		r.Route("/auth", func(r chi.Router) {
			r.Post("/login", authHandler.Login)
			r.Post("/refresh", authHandler.Refresh)
			r.Post("/logout", authHandler.Logout)

			r.Group(func(r chi.Router) {
				r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
				r.Post("/switch-company", authHandler.SwitchCompany)
				r.Get("/me", authHandler.Me)
			})
		})

		r.Route("/superadmin", func(r chi.Router) {
			r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
			r.Use(middleware.RequireSuperAdmin())

			r.Get("/companies", superAdminHandler.ListCompanies)
			r.Post("/companies", superAdminHandler.CreateCompany)
			r.Get("/companies/{id}", superAdminHandler.GetCompanyByID)
			r.Put("/companies/{id}", superAdminHandler.UpdateCompany)
			r.Delete("/companies/{id}", superAdminHandler.DeleteCompany)
		})
	})

	return r
}
