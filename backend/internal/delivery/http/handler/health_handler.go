package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
)

type HealthStatus struct {
	Status    string `json:"status"`
	Database  string `json:"database"`
	Timezone  string `json:"timezone"`
	Timestamp string `json:"timestamp"`
}

type HealthHandler struct {
	pool     *pgxpool.Pool
	timezone string
	location *time.Location
}

func NewHealthHandler(pool *pgxpool.Pool, timezone string) *HealthHandler {
	loc, err := time.LoadLocation(timezone)
	if err != nil {
		loc = time.Local
	}
	return &HealthHandler{
		pool:     pool,
		timezone: timezone,
		location: loc,
	}
}

func (h *HealthHandler) Check(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	if err := h.pool.Ping(ctx); err != nil {
		response.Error(w, http.StatusServiceUnavailable, "Service unavailable", &response.ErrorDetail{
			Code:    "DATABASE_UNAVAILABLE",
			Details: err.Error(),
		})
		return
	}

	response.Success(w, http.StatusOK, "Service is healthy", HealthStatus{
		Status:    "ok",
		Database:  "connected",
		Timezone:  h.timezone,
		Timestamp: time.Now().In(h.location).Format(time.RFC3339),
	})
}
