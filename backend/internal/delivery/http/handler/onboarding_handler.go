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

type OnboardingHandler struct {
	onboardingUsecase domain.OnboardingUsecase
}

func NewOnboardingHandler(onboardingUsecase domain.OnboardingUsecase) *OnboardingHandler {
	return &OnboardingHandler{onboardingUsecase: onboardingUsecase}
}

type toggleOnboardingTaskBody struct {
	IsDone *bool `json:"is_done"`
}

type createOnboardingTaskBody struct {
	Title       string  `json:"title"`
	Description *string `json:"description"`
	SortOrder   *int    `json:"sort_order"`
}

func (h *OnboardingHandler) ListMyTasks(w http.ResponseWriter, r *http.Request) {
	items, err := h.onboardingUsecase.ListMyTasks(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Onboarding tasks fetched", items)
}

func (h *OnboardingHandler) ToggleMyTask(w http.ResponseWriter, r *http.Request) {
	taskID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "taskId")))
	if err != nil || taskID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid onboarding task id", &response.ErrorDetail{
			Code: "INVALID_TASK_ID",
		})
		return
	}

	var body toggleOnboardingTaskBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.IsDone == nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code: "VALIDATION_ERROR",
			Fields: map[string]string{
				"is_done": "required boolean",
			},
		})
		return
	}

	updated, err := h.onboardingUsecase.ToggleMyTask(r.Context(), taskID, *body.IsDone)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Onboarding task updated", updated)
}

func (h *OnboardingHandler) ListEmployeeTasks(w http.ResponseWriter, r *http.Request) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return
	}

	items, err := h.onboardingUsecase.ListEmployeeTasks(r.Context(), employeeID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Onboarding tasks fetched", items)
}

func (h *OnboardingHandler) CreateEmployeeTask(w http.ResponseWriter, r *http.Request) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return
	}

	var body createOnboardingTaskBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST_BODY",
		})
		return
	}

	created, err := h.onboardingUsecase.CreateEmployeeTask(r.Context(), employeeID, domain.CreateOnboardingTaskInput{
		Title:       body.Title,
		Description: body.Description,
		SortOrder:   body.SortOrder,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Onboarding task created", created)
}

func (h *OnboardingHandler) ToggleEmployeeTask(w http.ResponseWriter, r *http.Request) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return
	}
	taskID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "taskId")))
	if err != nil || taskID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid onboarding task id", &response.ErrorDetail{
			Code: "INVALID_TASK_ID",
		})
		return
	}

	var body toggleOnboardingTaskBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.IsDone == nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code: "VALIDATION_ERROR",
			Fields: map[string]string{
				"is_done": "required boolean",
			},
		})
		return
	}

	updated, err := h.onboardingUsecase.ToggleEmployeeTask(r.Context(), employeeID, taskID, *body.IsDone)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Onboarding task updated", updated)
}

func (h *OnboardingHandler) DeleteEmployeeTask(w http.ResponseWriter, r *http.Request) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return
	}
	taskID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "taskId")))
	if err != nil || taskID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid onboarding task id", &response.ErrorDetail{
			Code: "INVALID_TASK_ID",
		})
		return
	}

	if err := h.onboardingUsecase.DeleteEmployeeTask(r.Context(), employeeID, taskID); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Onboarding task deleted", nil)
}

func (h *OnboardingHandler) handleError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrOnboardingTaskNotFound):
		response.Error(w, http.StatusNotFound, "Onboarding task not found", &response.ErrorDetail{
			Code: "ONBOARDING_TASK_NOT_FOUND",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
