package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type SuperAdminHandler struct {
	companyUsecase domain.CompanyUsecase
}

func NewSuperAdminHandler(companyUsecase domain.CompanyUsecase) *SuperAdminHandler {
	return &SuperAdminHandler{companyUsecase: companyUsecase}
}

type companySettingsInput struct {
	WorkDaysPerWeek         *int     `json:"work_days_per_week"`
	FaceSimilarityThreshold *float64 `json:"face_similarity_threshold"`
	PayrollCutoffDay        *int     `json:"payroll_cutoff_day"`
	ManpowerApprovalPolicy  *string  `json:"manpower_approval_policy"`
}

type createCompanyRequest struct {
	Name                    string                `json:"name"`
	Code                    string                `json:"code"`
	LogoURL                 *string               `json:"logo_url"`
	AdminEmail              string                `json:"admin_email"`
	AdminPassword           string                `json:"admin_password"`
	WorkDaysPerWeek         *int                  `json:"work_days_per_week"`
	FaceSimilarityThreshold *float64              `json:"face_similarity_threshold"`
	PayrollCutoffDay        *int                  `json:"payroll_cutoff_day"`
	ManpowerApprovalPolicy  *string               `json:"manpower_approval_policy"`
	Settings                *companySettingsInput `json:"settings,omitempty"`
}

type updateCompanyRequest struct {
	Name                    string                `json:"name"`
	Code                    string                `json:"code"`
	LogoURL                 *string               `json:"logo_url"`
	WorkDaysPerWeek         *int                  `json:"work_days_per_week"`
	FaceSimilarityThreshold *float64              `json:"face_similarity_threshold"`
	PayrollCutoffDay        *int                  `json:"payroll_cutoff_day"`
	ManpowerApprovalPolicy  *string               `json:"manpower_approval_policy"`
	Settings                *companySettingsInput `json:"settings,omitempty"`
}

func (h *SuperAdminHandler) ListCompanies(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	search := query.Get("search")

	limit := 20
	if rawLimit := strings.TrimSpace(query.Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			response.Error(w, http.StatusBadRequest, "Invalid limit query parameter", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"limit": "must be a positive integer"},
			})
			return
		}
		limit = parsed
	}

	offset := 0
	if rawOffset := strings.TrimSpace(query.Get("offset")); rawOffset != "" {
		parsed, err := strconv.Atoi(rawOffset)
		if err != nil || parsed < 0 {
			response.Error(w, http.StatusBadRequest, "Invalid offset query parameter", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"offset": "must be a non-negative integer"},
			})
			return
		}
		offset = parsed
	}

	res, err := h.companyUsecase.ListCompanies(r.Context(), search, limit, offset)
	if err != nil {
		h.handleCompanyError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Companies fetched", res)
}

func (h *SuperAdminHandler) CreateCompany(w http.ResponseWriter, r *http.Request) {
	var req createCompanyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	workDays, threshold, cutoff, policy := resolveSettingsFields(
		req.WorkDaysPerWeek,
		req.FaceSimilarityThreshold,
		req.PayrollCutoffDay,
		req.ManpowerApprovalPolicy,
		req.Settings,
	)

	detail, err := h.companyUsecase.CreateCompany(r.Context(), domain.CreateCompanyInput{
		Name:                    req.Name,
		Code:                    req.Code,
		LogoURL:                 req.LogoURL,
		AdminEmail:              req.AdminEmail,
		AdminPassword:           req.AdminPassword,
		WorkDaysPerWeek:         workDays,
		FaceSimilarityThreshold: threshold,
		PayrollCutoffDay:        cutoff,
		ManpowerApprovalPolicy:  policy,
	})
	if err != nil {
		h.handleCompanyError(w, err)
		return
	}

	response.Success(w, http.StatusCreated, "Company created successfully", detail)
}

func (h *SuperAdminHandler) GetCompanyByID(w http.ResponseWriter, r *http.Request) {
	id, ok := parseCompanyUUIDParam(w, r)
	if !ok {
		return
	}

	detail, err := h.companyUsecase.GetCompanyByID(r.Context(), id)
	if err != nil {
		h.handleCompanyError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Company fetched", detail)
}

func (h *SuperAdminHandler) UpdateCompany(w http.ResponseWriter, r *http.Request) {
	id, ok := parseCompanyUUIDParam(w, r)
	if !ok {
		return
	}

	var req updateCompanyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	workDays, threshold, cutoff, policy := resolveSettingsFields(
		req.WorkDaysPerWeek,
		req.FaceSimilarityThreshold,
		req.PayrollCutoffDay,
		req.ManpowerApprovalPolicy,
		req.Settings,
	)

	updated, err := h.companyUsecase.UpdateCompany(r.Context(), id, domain.UpdateCompanyInput{
		Name:                    req.Name,
		Code:                    req.Code,
		LogoURL:                 req.LogoURL,
		WorkDaysPerWeek:         workDays,
		FaceSimilarityThreshold: threshold,
		PayrollCutoffDay:        cutoff,
		ManpowerApprovalPolicy:  policy,
	})
	if err != nil {
		h.handleCompanyError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Company updated successfully", updated)
}

func (h *SuperAdminHandler) DeleteCompany(w http.ResponseWriter, r *http.Request) {
	id, ok := parseCompanyUUIDParam(w, r)
	if !ok {
		return
	}

	if err := h.companyUsecase.DeleteCompany(r.Context(), id); err != nil {
		h.handleCompanyError(w, err)
		return
	}

	response.SuccessMessage(w, http.StatusOK, "Company deleted successfully")
}

func (h *SuperAdminHandler) handleCompanyError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.Is(err, domain.ErrCompanyNotFound):
		response.Error(w, http.StatusNotFound, "Company not found", &response.ErrorDetail{
			Code: "COMPANY_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrCompanyCodeConflict):
		response.Error(w, http.StatusConflict, "Company code already exists", &response.ErrorDetail{
			Code:   "COMPANY_CODE_CONFLICT",
			Fields: map[string]string{"code": "already exists"},
		})
	case errors.Is(err, domain.ErrUserEmailConflict):
		response.Error(w, http.StatusConflict, "Admin email is already registered", &response.ErrorDetail{
			Code:   "USER_EMAIL_CONFLICT",
			Fields: map[string]string{"admin_email": "already registered"},
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}

func parseCompanyUUIDParam(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || id == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid company id", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"id": "must be a valid UUID"},
		})
		return uuid.Nil, false
	}
	return id, true
}

func resolveSettingsFields(
	workDays *int,
	threshold *float64,
	cutoff *int,
	policy *string,
	nested *companySettingsInput,
) (*int, *float64, *int, *string) {
	if nested == nil {
		return workDays, threshold, cutoff, policy
	}
	if workDays == nil {
		workDays = nested.WorkDaysPerWeek
	}
	if threshold == nil {
		threshold = nested.FaceSimilarityThreshold
	}
	if cutoff == nil {
		cutoff = nested.PayrollCutoffDay
	}
	if policy == nil {
		policy = nested.ManpowerApprovalPolicy
	}
	return workDays, threshold, cutoff, policy
}
