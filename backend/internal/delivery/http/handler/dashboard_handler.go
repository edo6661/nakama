package handler

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type DashboardHandler struct {
	dashboardUsecase domain.DashboardUsecase
	reportUsecase    domain.ReportExportUsecase
	wibLoc           *time.Location
}

func NewDashboardHandler(
	dashboardUsecase domain.DashboardUsecase,
	reportUsecase domain.ReportExportUsecase,
) *DashboardHandler {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &DashboardHandler{
		dashboardUsecase: dashboardUsecase,
		reportUsecase:    reportUsecase,
		wibLoc:           loc,
	}
}

func (h *DashboardHandler) GetSummary(w http.ResponseWriter, r *http.Request) {
	days := 30
	if rawDays := strings.TrimSpace(r.URL.Query().Get("days")); rawDays != "" {
		parsed, err := strconv.Atoi(rawDays)
		if err != nil || parsed < 1 || parsed > 90 {
			response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"days": "must be between 1 and 90"},
			})
			return
		}
		days = parsed
	}

	summary, err := h.dashboardUsecase.GetSummary(r.Context(), days)
	if err != nil {
		h.handleDashboardError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Dashboard summary fetched", summary)
}

func (h *DashboardHandler) GetSidebarCounts(w http.ResponseWriter, r *http.Request) {
	counts, err := h.dashboardUsecase.GetSidebarCounts(r.Context())
	if err != nil {
		h.handleDashboardError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Sidebar counts fetched", counts)
}

func (h *DashboardHandler) ExportAttendanceReport(w http.ResponseWriter, r *http.Request) {
	nowWIB := time.Now().In(h.wibLoc)
	month := int(nowWIB.Month())
	year := nowWIB.Year()

	fields := make(map[string]string)
	if rawMonth := strings.TrimSpace(r.URL.Query().Get("month")); rawMonth != "" {
		parsed, err := strconv.Atoi(rawMonth)
		if err != nil || parsed < 1 || parsed > 12 {
			fields["month"] = "must be between 1 and 12"
		} else {
			month = parsed
		}
	}
	if rawYear := strings.TrimSpace(r.URL.Query().Get("year")); rawYear != "" {
		parsed, err := strconv.Atoi(rawYear)
		if err != nil || parsed < 2000 || parsed > 2100 {
			fields["year"] = "must be between 2000 and 2100"
		} else {
			year = parsed
		}
	}
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	format := strings.TrimSpace(r.URL.Query().Get("format"))
	if format == "" {
		format = "xlsx"
	}

	file, err := h.reportUsecase.ExportAttendanceReport(r.Context(), month, year, format)
	if err != nil {
		h.handleDashboardError(w, err)
		return
	}

	writeDownloadResponse(w, file)
}

func (h *DashboardHandler) ExportPayrollReport(w http.ResponseWriter, r *http.Request) {
	rawPeriodID := strings.TrimSpace(r.URL.Query().Get("period_id"))
	if rawPeriodID == "" {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"period_id": "required"},
		})
		return
	}

	periodID, err := uuid.Parse(rawPeriodID)
	if err != nil || periodID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"period_id": "must be a valid UUID"},
		})
		return
	}

	format := strings.TrimSpace(r.URL.Query().Get("format"))
	if format == "" {
		format = "xlsx"
	}

	file, err := h.reportUsecase.ExportPayrollReport(r.Context(), periodID, format)
	if err != nil {
		h.handleDashboardError(w, err)
		return
	}

	writeDownloadResponse(w, file)
}

func writeDownloadResponse(w http.ResponseWriter, file *domain.ReportFile) {
	w.Header().Set("Content-Type", file.ContentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", file.Filename))
	w.Header().Set("Content-Length", strconv.Itoa(len(file.Bytes)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(file.Bytes)
}

func (h *DashboardHandler) handleDashboardError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
	case errors.Is(err, domain.ErrCompanyAccessDenied):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_ROLE",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "User not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrCompanyNotFound),
		errors.Is(err, domain.ErrPayrollPeriodNotFound):
		response.Error(w, http.StatusNotFound, err.Error(), &response.ErrorDetail{
			Code: "NOT_FOUND",
		})
	case errors.Is(err, domain.ErrInvalidReportFormat):
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code: "INVALID_REPORT_FORMAT",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
