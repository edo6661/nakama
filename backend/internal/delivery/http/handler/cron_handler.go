package handler

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type CronHandler struct {
	cronUsecase domain.CronUsecase
	wibLoc      *time.Location
}

func NewCronHandler(cronUsecase domain.CronUsecase) *CronHandler {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &CronHandler{cronUsecase: cronUsecase, wibLoc: loc}
}

type runAlphaRequest struct {
	Date string `json:"date"`
}

func (h *CronHandler) RunAlpha(w http.ResponseWriter, r *http.Request) {
	companyID, err := domain.MustCompanyID(r.Context())
	if err != nil {
		response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
		return
	}

	targetDate, ok := h.parseOptionalDate(w, r)
	if !ok {
		return
	}

	logEntry, err := h.cronUsecase.RunDailyAlphaForCompany(r.Context(), companyID, targetDate)
	if err != nil {
		h.handleCronError(w, err)
		return
	}

	message := "Daily auto-alpha evaluation completed"
	if logEntry != nil && logEntry.Status == domain.CronStatusFailed {
		message = "Daily auto-alpha evaluation finished with FAILED status"
	}
	response.Success(w, http.StatusOK, message, logEntry)
}

func (h *CronHandler) ListLogs(w http.ResponseWriter, r *http.Request) {
	companyID, err := domain.MustCompanyID(r.Context())
	if err != nil {
		response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
		return
	}

	limit := 50
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		parsed, parseErr := strconv.Atoi(raw)
		if parseErr != nil || parsed <= 0 {
			response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"limit": "must be a positive integer"},
			})
			return
		}
		limit = parsed
	}

	logs, err := h.cronUsecase.ListCronLogs(r.Context(), companyID, limit)
	if err != nil {
		h.handleCronError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Cron execution logs fetched", logs)
}

func (h *CronHandler) parseOptionalDate(w http.ResponseWriter, r *http.Request) (time.Time, bool) {
	dateStr := strings.TrimSpace(r.URL.Query().Get("date"))

	if dateStr == "" {
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil {
			response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
				Code: "INVALID_REQUEST",
			})
			return time.Time{}, false
		}
		trimmedBody := strings.TrimSpace(string(body))
		if trimmedBody != "" && trimmedBody != "null" {
			var req runAlphaRequest
			if err := json.Unmarshal(body, &req); err != nil {
				response.Error(w, http.StatusBadRequest, "Invalid JSON body", &response.ErrorDetail{
					Code: "INVALID_JSON",
				})
				return time.Time{}, false
			}
			dateStr = strings.TrimSpace(req.Date)
		}
	}

	if dateStr == "" {
		now := time.Now().In(h.wibLoc)
		y, m, d := now.Date()
		return time.Date(y, m, d, 0, 0, 0, 0, h.wibLoc), true
	}

	parsed, err := time.ParseInLocation("2006-01-02", dateStr, h.wibLoc)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"date": "must be a valid YYYY-MM-DD date"},
		})
		return time.Time{}, false
	}
	now := time.Now().In(h.wibLoc)
	todayWIB := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, h.wibLoc)
	if parsed.After(todayWIB) {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"date": "cannot evaluate auto-alpha for a future date"},
		})
		return time.Time{}, false
	}
	return parsed, true
}

func (h *CronHandler) handleCronError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
