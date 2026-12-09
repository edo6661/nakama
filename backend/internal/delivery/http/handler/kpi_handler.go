package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type KPIHandler struct {
	kpiUsecase domain.KPIUsecase
}

func NewKPIHandler(kpiUsecase domain.KPIUsecase) *KPIHandler {
	return &KPIHandler{kpiUsecase: kpiUsecase}
}

type createKPIRequestBody struct {
	EmployeeID       string `json:"employee_id"`
	Quarter          int    `json:"quarter"`
	Year             int    `json:"year"`
	Title            string `json:"title"`
	WeightPercentage int    `json:"weight_percentage"`
	TargetMetric     string `json:"target_metric"`
}

type updateKPIRequestBody struct {
	Title            string `json:"title"`
	WeightPercentage int    `json:"weight_percentage"`
	TargetMetric     string `json:"target_metric"`
}

type updateKPIActualBody struct {
	ActualMetric string `json:"actual_metric"`
}

type reviewKPIBody struct {
	Score    *float64 `json:"score"`
	Feedback *string  `json:"feedback"`
}

func (h *KPIHandler) GetMyKPIs(w http.ResponseWriter, r *http.Request) {
	quarter, year, ok := parseKPIPeriodQuery(w, r)
	if !ok {
		return
	}

	summary, err := h.kpiUsecase.GetMyKPIs(r.Context(), quarter, year)
	if err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "My KPIs fetched", summary)
}

func (h *KPIHandler) GetTeamKPIs(w http.ResponseWriter, r *http.Request) {
	fields := make(map[string]string)
	employeeID := parseUUIDFieldIntoMap(r.URL.Query().Get("employee_id"), "employee_id", true, fields)
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	quarter, year, ok := parseKPIPeriodQuery(w, r)
	if !ok {
		return
	}

	summary, err := h.kpiUsecase.GetTeamKPIs(r.Context(), employeeID, quarter, year)
	if err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Team KPIs fetched", summary)
}

func (h *KPIHandler) GetPendingTeamKPIReviews(w http.ResponseWriter, r *http.Request) {
	items, err := h.kpiUsecase.GetPendingTeamKPIReviews(r.Context())
	if err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Pending team KPI reviews fetched", items)
}

func (h *KPIHandler) CreateKPI(w http.ResponseWriter, r *http.Request) {
	var req createKPIRequestBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)
	employeeID := parseUUIDFieldIntoMap(req.EmployeeID, "employee_id", true, fields)
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	created, err := h.kpiUsecase.CreateKPI(r.Context(), domain.CreateKPIInput{
		EmployeeID:       employeeID,
		Quarter:          req.Quarter,
		Year:             req.Year,
		Title:            req.Title,
		WeightPercentage: req.WeightPercentage,
		TargetMetric:     req.TargetMetric,
	})
	if err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "KPI target created", created)
}

func (h *KPIHandler) UpdateKPI(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req updateKPIRequestBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	updated, err := h.kpiUsecase.UpdateKPI(r.Context(), id, domain.UpdateKPIInput{
		Title:            req.Title,
		WeightPercentage: req.WeightPercentage,
		TargetMetric:     req.TargetMetric,
	})
	if err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "KPI target updated", updated)
}

func (h *KPIHandler) UpdateKPIActual(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req updateKPIActualBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	updated, err := h.kpiUsecase.UpdateKPIActual(r.Context(), id, domain.UpdateKPIActualInput{
		ActualMetric: req.ActualMetric,
	})
	if err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "KPI realization updated", updated)
}

func (h *KPIHandler) ReviewKPI(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req reviewKPIBody
	if !decodeJSONBody(w, r, &req) {
		return
	}
	if req.Score == nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"score": "required"},
		})
		return
	}

	reviewed, err := h.kpiUsecase.ReviewKPI(r.Context(), id, domain.ReviewKPIInput{
		Score:    *req.Score,
		Feedback: req.Feedback,
	})
	if err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "KPI reviewed", reviewed)
}

func (h *KPIHandler) DeleteKPI(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.kpiUsecase.DeleteKPI(r.Context(), id); err != nil {
		h.handleKPIError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "KPI target deleted", struct{}{})
}

func (h *KPIHandler) handleKPIError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.Is(err, domain.ErrKPIWeightExceeded):
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code: "KPI_WEIGHT_EXCEEDED",
		})
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
	case errors.Is(err, domain.ErrKPINotOwner):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_KPI_OWNER",
		})
	case errors.Is(err, domain.ErrKPINotAllowed), errors.Is(err, domain.ErrCompanyAccessDenied):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_ROLE",
		})
	case errors.Is(err, domain.ErrEmployeeInactive):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "EMPLOYEE_INACTIVE",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "User not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrKPINotFound):
		response.Error(w, http.StatusNotFound, err.Error(), &response.ErrorDetail{
			Code: "KPI_NOT_FOUND",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}

func parseKPIPeriodQuery(w http.ResponseWriter, r *http.Request) (*int, *int, bool) {
	q := r.URL.Query()
	fields := make(map[string]string)

	var quarter *int
	if rawQuarter := strings.TrimSpace(q.Get("quarter")); rawQuarter != "" {
		parsed, err := strconv.Atoi(rawQuarter)
		if err != nil || parsed < 1 || parsed > 4 {
			fields["quarter"] = "must be between 1 and 4"
		} else {
			quarter = &parsed
		}
	}

	var year *int
	if rawYear := strings.TrimSpace(q.Get("year")); rawYear != "" {
		parsed, err := strconv.Atoi(rawYear)
		if err != nil || parsed < 2000 || parsed > 2100 {
			fields["year"] = "must be between 2000 and 2100"
		} else {
			year = &parsed
		}
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return nil, nil, false
	}
	return quarter, year, true
}
