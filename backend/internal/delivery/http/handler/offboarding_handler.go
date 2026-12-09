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

type OffboardingHandler struct {
	offboardingUsecase domain.OffboardingUsecase
}

func NewOffboardingHandler(offboardingUsecase domain.OffboardingUsecase) *OffboardingHandler {
	return &OffboardingHandler{offboardingUsecase: offboardingUsecase}
}

func (h *OffboardingHandler) SubmitRequest(w http.ResponseWriter, r *http.Request) {
	var input domain.CreateOffboardingRequestInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	created, err := h.offboardingUsecase.SubmitRequest(r.Context(), input)
	if err != nil {
		h.handleError(w, err)
		return
	}

	response.Success(w, http.StatusCreated, "Offboarding request submitted", created)
}

func (h *OffboardingHandler) ListMyRequests(w http.ResponseWriter, r *http.Request) {
	items, err := h.offboardingUsecase.ListMyRequests(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "My offboarding requests fetched", items)
}

func (h *OffboardingHandler) CancelRequest(w http.ResponseWriter, r *http.Request) {
	requestID, ok := parseOffboardingIDParam(w, r)
	if !ok {
		return
	}

	cancelled, err := h.offboardingUsecase.CancelRequest(r.Context(), requestID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Offboarding request cancelled", cancelled)
}

func (h *OffboardingHandler) ListRequests(w http.ResponseWriter, r *http.Request) {
	filter := domain.OffboardingFilter{
		Status: strings.TrimSpace(r.URL.Query().Get("status")),
	}
	items, err := h.offboardingUsecase.ListRequests(r.Context(), filter)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Offboarding requests fetched", items)
}

func (h *OffboardingHandler) ReviewRequest(w http.ResponseWriter, r *http.Request) {
	requestID, ok := parseOffboardingIDParam(w, r)
	if !ok {
		return
	}

	var input domain.ReviewOffboardingInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	reviewed, err := h.offboardingUsecase.ReviewRequest(r.Context(), requestID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Offboarding request reviewed", reviewed)
}

func (h *OffboardingHandler) UpdateClearance(w http.ResponseWriter, r *http.Request) {
	requestID, ok := parseOffboardingIDParam(w, r)
	if !ok {
		return
	}

	var input domain.UpdateOffboardingClearanceInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	updated, err := h.offboardingUsecase.UpdateClearance(r.Context(), requestID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Offboarding clearance updated", updated)
}

func (h *OffboardingHandler) CompleteRequest(w http.ResponseWriter, r *http.Request) {
	requestID, ok := parseOffboardingIDParam(w, r)
	if !ok {
		return
	}

	completed, err := h.offboardingUsecase.CompleteRequest(r.Context(), requestID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Offboarding completed and employee deactivated", completed)
}

func parseOffboardingIDParam(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	rawID := strings.TrimSpace(chi.URLParam(r, "id"))
	id, err := uuid.Parse(rawID)
	if err != nil || id == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid offboarding request ID", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"id": "must be a valid UUID"},
		})
		return uuid.Nil, false
	}
	return id, true
}

func (h *OffboardingHandler) handleError(w http.ResponseWriter, err error) {
	var vErr *domain.ValidationError
	if errors.As(err, &vErr) {
		response.Error(w, http.StatusBadRequest, vErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: vErr.Fields,
		})
		return
	}

	switch {
	case errors.Is(err, domain.ErrOffboardingNotFound):
		response.Error(w, http.StatusNotFound, "Offboarding request not found", &response.ErrorDetail{
			Code: "OFFBOARDING_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrOffboardingActiveExists):
		response.Error(w, http.StatusConflict, "An active offboarding request already exists", &response.ErrorDetail{
			Code: "OFFBOARDING_ACTIVE_EXISTS",
		})
	case errors.Is(err, domain.ErrOffboardingNotPending):
		response.Error(w, http.StatusConflict, "Offboarding request is not in pending status", &response.ErrorDetail{
			Code: "OFFBOARDING_NOT_PENDING",
		})
	case errors.Is(err, domain.ErrOffboardingNotApproved):
		response.Error(w, http.StatusConflict, "Offboarding request must be approved before completion", &response.ErrorDetail{
			Code: "OFFBOARDING_NOT_APPROVED",
		})
	case errors.Is(err, domain.ErrOffboardingClearanceLocked):
		response.Error(w, http.StatusConflict, "Clearance checklist can only be updated while request is pending or approved", &response.ErrorDetail{
			Code: "OFFBOARDING_CLEARANCE_LOCKED",
		})
	case errors.Is(err, domain.ErrOffboardingSelfReview):
		response.Error(w, http.StatusForbidden, "Cannot review your own offboarding request", &response.ErrorDetail{
			Code: "OFFBOARDING_SELF_REVIEW",
		})
	case errors.Is(err, domain.ErrOffboardingForbidden), errors.Is(err, domain.ErrOffboardingOwnerMismatch):
		response.Error(w, http.StatusForbidden, "Not authorized to perform this offboarding action", &response.ErrorDetail{
			Code: "OFFBOARDING_FORBIDDEN",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Active company context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
