package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type CompanyAssetHandler struct {
	assetUsecase domain.CompanyAssetUsecase
}

func NewCompanyAssetHandler(assetUsecase domain.CompanyAssetUsecase) *CompanyAssetHandler {
	return &CompanyAssetHandler{assetUsecase: assetUsecase}
}

type upsertCompanyAssetRequest struct {
	AssetCode    string  `json:"asset_code"`
	Name         string  `json:"name"`
	Category     string  `json:"category"`
	SerialNumber *string `json:"serial_number"`
	Status       string  `json:"status"`
	Notes        *string `json:"notes"`
}

type assignCompanyAssetRequest struct {
	EmployeeID string  `json:"employee_id"`
	Notes      *string `json:"notes"`
}

type returnCompanyAssetRequest struct {
	Status string  `json:"status"`
	Notes  *string `json:"notes"`
}

func (h *CompanyAssetHandler) ListAssets(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	filter := domain.CompanyAssetFilter{
		Search:   q.Get("search"),
		Category: q.Get("category"),
		Status:   q.Get("status"),
	}

	if rawEmpID := strings.TrimSpace(q.Get("assigned_to_employee_id")); rawEmpID != "" {
		empID, err := uuid.Parse(rawEmpID)
		if err != nil || empID == uuid.Nil {
			response.Error(w, http.StatusBadRequest, "Invalid assigned_to_employee_id", &response.ErrorDetail{
				Code: "INVALID_EMPLOYEE_ID",
			})
			return
		}
		filter.AssignedToEmployeeID = &empID
	}

	items, err := h.assetUsecase.ListAssets(r.Context(), filter)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Company assets fetched", items)
}

func (h *CompanyAssetHandler) ListEmployeeAssets(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}

	items, err := h.assetUsecase.ListEmployeeAssets(r.Context(), employeeID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee assets fetched", items)
}

func (h *CompanyAssetHandler) ListMyAssets(w http.ResponseWriter, r *http.Request) {
	items, err := h.assetUsecase.ListMyAssets(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "My assets fetched", items)
}

func (h *CompanyAssetHandler) CreateAsset(w http.ResponseWriter, r *http.Request) {
	var req upsertCompanyAssetRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	created, err := h.assetUsecase.CreateAsset(r.Context(), domain.UpsertCompanyAssetInput{
		AssetCode:    req.AssetCode,
		Name:         req.Name,
		Category:     req.Category,
		SerialNumber: req.SerialNumber,
		Status:       req.Status,
		Notes:        req.Notes,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Company asset created", created)
}

func (h *CompanyAssetHandler) UpdateAsset(w http.ResponseWriter, r *http.Request) {
	assetID, ok := parseAssetIDParam(w, r)
	if !ok {
		return
	}

	var req upsertCompanyAssetRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	updated, err := h.assetUsecase.UpdateAsset(r.Context(), assetID, domain.UpsertCompanyAssetInput{
		AssetCode:    req.AssetCode,
		Name:         req.Name,
		Category:     req.Category,
		SerialNumber: req.SerialNumber,
		Status:       req.Status,
		Notes:        req.Notes,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Company asset updated", updated)
}

func (h *CompanyAssetHandler) AssignAsset(w http.ResponseWriter, r *http.Request) {
	assetID, ok := parseAssetIDParam(w, r)
	if !ok {
		return
	}

	var req assignCompanyAssetRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	employeeID, err := uuid.Parse(strings.TrimSpace(req.EmployeeID))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"employee_id": "must be a valid employee id"},
		})
		return
	}

	assigned, err := h.assetUsecase.AssignAsset(r.Context(), assetID, domain.AssignCompanyAssetInput{
		EmployeeID: employeeID,
		Notes:      req.Notes,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Company asset assigned", assigned)
}

func (h *CompanyAssetHandler) ReturnAsset(w http.ResponseWriter, r *http.Request) {
	assetID, ok := parseAssetIDParam(w, r)
	if !ok {
		return
	}

	var req returnCompanyAssetRequest
	if r.ContentLength != 0 {
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
				Code: "INVALID_REQUEST",
			})
			return
		}
	}

	returned, err := h.assetUsecase.ReturnAsset(r.Context(), assetID, domain.ReturnCompanyAssetInput{
		Status: req.Status,
		Notes:  req.Notes,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Company asset returned", returned)
}

func (h *CompanyAssetHandler) DeleteAsset(w http.ResponseWriter, r *http.Request) {
	assetID, ok := parseAssetIDParam(w, r)
	if !ok {
		return
	}

	if err := h.assetUsecase.DeleteAsset(r.Context(), assetID); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Company asset deleted", nil)
}

func (h *CompanyAssetHandler) handleError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Tenant context is required", &response.ErrorDetail{
			Code: "TENANT_REQUIRED",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound), errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrCompanyAssetNotFound):
		response.Error(w, http.StatusNotFound, "Company asset not found", &response.ErrorDetail{
			Code: "ASSET_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrCompanyAssetCodeDuplicate):
		response.Error(w, http.StatusConflict, "Asset code already exists", &response.ErrorDetail{
			Code:   "ASSET_CODE_DUPLICATE",
			Fields: map[string]string{"asset_code": "already exists"},
		})
	case errors.Is(err, domain.ErrCompanyAssetConflict):
		response.Error(w, http.StatusConflict, "Asset status does not allow this operation", &response.ErrorDetail{
			Code: "ASSET_STATUS_CONFLICT",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}

func parseAssetIDParam(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	assetID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || assetID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid asset id", &response.ErrorDetail{
			Code: "INVALID_ASSET_ID",
		})
		return uuid.Nil, false
	}
	return assetID, true
}
