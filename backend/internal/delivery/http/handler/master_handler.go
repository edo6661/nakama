package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type MasterHandler struct {
	masterUsecase domain.MasterUsecase
}

func NewMasterHandler(masterUsecase domain.MasterUsecase) *MasterHandler {
	return &MasterHandler{masterUsecase: masterUsecase}
}

type departmentRequest struct {
	Name string `json:"name"`
}

type positionRequest struct {
	DepartmentID string `json:"department_id"`
	Name         string `json:"name"`
}

type branchRequest struct {
	Name         string   `json:"name"`
	Address      *string  `json:"address"`
	Latitude     *float64 `json:"latitude"`
	Longitude    *float64 `json:"longitude"`
	RadiusMeters *int     `json:"radius_meters"`
}

type shiftRequest struct {
	Name                 string `json:"name"`
	StartTime            string `json:"start_time"`
	EndTime              string `json:"end_time"`
	LateToleranceMinutes *int   `json:"late_tolerance_minutes"`
}

type holidayRequest struct {
	HolidayDate string `json:"holiday_date"`
	Name        string `json:"name"`
	IsNational  *bool  `json:"is_national"`
}

type leaveTypeRequest struct {
	Name         string `json:"name"`
	DefaultQuota *int   `json:"default_quota"`
}

type assignUserRoleRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Role     string `json:"role"`
}

type updateUserRoleRequest struct {
	Role string `json:"role"`
}

// --- Departments ---

func (h *MasterHandler) ListDepartments(w http.ResponseWriter, r *http.Request) {
	items, err := h.masterUsecase.ListDepartments(r.Context())
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Departments fetched", items)
}

func (h *MasterHandler) CreateDepartment(w http.ResponseWriter, r *http.Request) {
	var req departmentRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	created, err := h.masterUsecase.CreateDepartment(r.Context(), domain.DepartmentInput{Name: req.Name})
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Department created successfully", created)
}

func (h *MasterHandler) UpdateDepartment(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var req departmentRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	updated, err := h.masterUsecase.UpdateDepartment(r.Context(), id, domain.DepartmentInput{Name: req.Name})
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Department updated successfully", updated)
}

func (h *MasterHandler) DeleteDepartment(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.masterUsecase.DeleteDepartment(r.Context(), id); err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Department deleted successfully")
}

// --- Positions ---

func (h *MasterHandler) ListPositions(w http.ResponseWriter, r *http.Request) {
	var deptID *uuid.UUID
	if rawDeptID := strings.TrimSpace(r.URL.Query().Get("department_id")); rawDeptID != "" {
		parsed, err := uuid.Parse(rawDeptID)
		if err != nil || parsed == uuid.Nil {
			response.Error(w, http.StatusBadRequest, "Invalid department_id query parameter", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"department_id": "must be a valid UUID"},
			})
			return
		}
		deptID = &parsed
	}

	items, err := h.masterUsecase.ListPositions(r.Context(), deptID)
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Positions fetched", items)
}

func (h *MasterHandler) CreatePosition(w http.ResponseWriter, r *http.Request) {
	var req positionRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	deptID, ok := parseRequiredUUIDField(w, req.DepartmentID, "department_id")
	if !ok {
		return
	}

	created, err := h.masterUsecase.CreatePosition(r.Context(), domain.PositionInput{
		DepartmentID: deptID,
		Name:         req.Name,
	})
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Position created successfully", created)
}

func (h *MasterHandler) UpdatePosition(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var req positionRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	deptID, ok := parseRequiredUUIDField(w, req.DepartmentID, "department_id")
	if !ok {
		return
	}

	updated, err := h.masterUsecase.UpdatePosition(r.Context(), id, domain.PositionInput{
		DepartmentID: deptID,
		Name:         req.Name,
	})
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Position updated successfully", updated)
}

func (h *MasterHandler) DeletePosition(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.masterUsecase.DeletePosition(r.Context(), id); err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Position deleted successfully")
}

// --- Branches ---

func (h *MasterHandler) ListBranches(w http.ResponseWriter, r *http.Request) {
	items, err := h.masterUsecase.ListBranches(r.Context())
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Branches fetched", items)
}

func (h *MasterHandler) CreateBranch(w http.ResponseWriter, r *http.Request) {
	var req branchRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	input, ok := buildBranchInput(w, req)
	if !ok {
		return
	}

	created, err := h.masterUsecase.CreateBranch(r.Context(), input)
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Branch created successfully", created)
}

func (h *MasterHandler) UpdateBranch(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var req branchRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	input, ok := buildBranchInput(w, req)
	if !ok {
		return
	}

	updated, err := h.masterUsecase.UpdateBranch(r.Context(), id, input)
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Branch updated successfully", updated)
}

func (h *MasterHandler) DeleteBranch(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.masterUsecase.DeleteBranch(r.Context(), id); err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Branch deleted successfully")
}

// --- Shifts ---

func (h *MasterHandler) ListShifts(w http.ResponseWriter, r *http.Request) {
	items, err := h.masterUsecase.ListShifts(r.Context())
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Shifts fetched", items)
}

func (h *MasterHandler) CreateShift(w http.ResponseWriter, r *http.Request) {
	var req shiftRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	created, err := h.masterUsecase.CreateShift(r.Context(), buildShiftInput(req))
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Shift created successfully", created)
}

func (h *MasterHandler) UpdateShift(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var req shiftRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	updated, err := h.masterUsecase.UpdateShift(r.Context(), id, buildShiftInput(req))
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Shift updated successfully", updated)
}

func (h *MasterHandler) DeleteShift(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.masterUsecase.DeleteShift(r.Context(), id); err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Shift deleted successfully")
}

// --- Holidays ---

func (h *MasterHandler) ListHolidays(w http.ResponseWriter, r *http.Request) {
	var year *int
	if rawYear := strings.TrimSpace(r.URL.Query().Get("year")); rawYear != "" {
		parsed, err := strconv.Atoi(rawYear)
		if err != nil || parsed < 1900 || parsed > 2100 {
			response.Error(w, http.StatusBadRequest, "Invalid year query parameter", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"year": "must be a valid year"},
			})
			return
		}
		year = &parsed
	}

	items, err := h.masterUsecase.ListHolidays(r.Context(), year)
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Holidays fetched", items)
}

func (h *MasterHandler) CreateHoliday(w http.ResponseWriter, r *http.Request) {
	var req holidayRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	created, err := h.masterUsecase.CreateHoliday(r.Context(), buildHolidayInput(req))
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Holiday created successfully", created)
}

func (h *MasterHandler) UpdateHoliday(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var req holidayRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	updated, err := h.masterUsecase.UpdateHoliday(r.Context(), id, buildHolidayInput(req))
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Holiday updated successfully", updated)
}

func (h *MasterHandler) DeleteHoliday(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.masterUsecase.DeleteHoliday(r.Context(), id); err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Holiday deleted successfully")
}

// --- Leave Types ---

func (h *MasterHandler) ListLeaveTypes(w http.ResponseWriter, r *http.Request) {
	items, err := h.masterUsecase.ListLeaveTypes(r.Context())
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave types fetched", items)
}

func (h *MasterHandler) CreateLeaveType(w http.ResponseWriter, r *http.Request) {
	var req leaveTypeRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	created, err := h.masterUsecase.CreateLeaveType(r.Context(), buildLeaveTypeInput(req))
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Leave type created successfully", created)
}

func (h *MasterHandler) UpdateLeaveType(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	var req leaveTypeRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	updated, err := h.masterUsecase.UpdateLeaveType(r.Context(), id, buildLeaveTypeInput(req))
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave type updated successfully", updated)
}

func (h *MasterHandler) DeleteLeaveType(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.masterUsecase.DeleteLeaveType(r.Context(), id); err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Leave type deleted successfully")
}

// --- Company Users & Roles ---

func (h *MasterHandler) ListCompanyUsers(w http.ResponseWriter, r *http.Request) {
	items, err := h.masterUsecase.ListCompanyUsers(r.Context())
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Company users fetched", items)
}

func (h *MasterHandler) AssignUserRole(w http.ResponseWriter, r *http.Request) {
	var req assignUserRoleRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	member, err := h.masterUsecase.AssignUserRole(r.Context(), domain.AssignCompanyUserInput{
		Email:    req.Email,
		Password: req.Password,
		Role:     req.Role,
	})
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "User role assigned successfully", member)
}

func (h *MasterHandler) UpdateUserRole(w http.ResponseWriter, r *http.Request) {
	userID, ok := parseUUIDParam(w, r, "userId")
	if !ok {
		return
	}

	var req updateUserRoleRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	member, err := h.masterUsecase.UpdateUserRole(r.Context(), userID, req.Role)
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "User role updated successfully", member)
}

func (h *MasterHandler) RemoveUserFromCompany(w http.ResponseWriter, r *http.Request) {
	userID, ok := parseUUIDParam(w, r, "userId")
	if !ok {
		return
	}

	if err := h.masterUsecase.RemoveUserFromCompany(r.Context(), userID); err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "User removed from company successfully")
}

// --- Audit Logs ---

func (h *MasterHandler) ListAuditLogs(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	fields := make(map[string]string)

	filter := domain.AuditLogFilter{
		Action: strings.TrimSpace(q.Get("action")),
		Entity: strings.TrimSpace(q.Get("entity")),
		Limit:  50,
		Offset: 0,
	}

	if rawEntityID := strings.TrimSpace(q.Get("entity_id")); rawEntityID != "" {
		parsed, err := uuid.Parse(rawEntityID)
		if err != nil || parsed == uuid.Nil {
			fields["entity_id"] = "must be a valid UUID"
		} else {
			filter.EntityID = &parsed
		}
	}

	if rawUserID := strings.TrimSpace(q.Get("user_id")); rawUserID != "" {
		parsed, err := uuid.Parse(rawUserID)
		if err != nil || parsed == uuid.Nil {
			fields["user_id"] = "must be a valid UUID"
		} else {
			filter.UserID = &parsed
		}
	}

	if rawFrom := strings.TrimSpace(q.Get("from")); rawFrom != "" {
		parsed, err := parseFilterTime(rawFrom, false)
		if err != nil {
			fields["from"] = "must use RFC3339 or YYYY-MM-DD format"
		} else {
			filter.From = &parsed
		}
	}

	if rawTo := strings.TrimSpace(q.Get("to")); rawTo != "" {
		parsed, err := parseFilterTime(rawTo, true)
		if err != nil {
			fields["to"] = "must use RFC3339 or YYYY-MM-DD format"
		} else {
			filter.To = &parsed
		}
	}

	if rawLimit := strings.TrimSpace(q.Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			fields["limit"] = "must be a positive integer"
		} else {
			filter.Limit = parsed
		}
	}

	if rawOffset := strings.TrimSpace(q.Get("offset")); rawOffset != "" {
		parsed, err := strconv.Atoi(rawOffset)
		if err != nil || parsed < 0 {
			fields["offset"] = "must be a non-negative integer"
		} else {
			filter.Offset = parsed
		}
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	res, err := h.masterUsecase.ListAuditLogs(r.Context(), filter)
	if err != nil {
		h.handleMasterError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Audit logs fetched", res)
}

func (h *MasterHandler) handleMasterError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrMasterNotFound):
		response.Error(w, http.StatusNotFound, "Record not found", &response.ErrorDetail{
			Code: "NOT_FOUND",
		})
	case errors.Is(err, domain.ErrDepartmentNotFound):
		response.Error(w, http.StatusBadRequest, "Department not found in this company", &response.ErrorDetail{
			Code:   "INVALID_DEPARTMENT",
			Fields: map[string]string{"department_id": "department not found in this company"},
		})
	case errors.Is(err, domain.ErrConflict):
		response.Error(w, http.StatusConflict, "Record already exists", &response.ErrorDetail{
			Code: "CONFLICT",
		})
	case errors.Is(err, domain.ErrUserEmailConflict):
		response.Error(w, http.StatusConflict, "Email is already registered to another account", &response.ErrorDetail{
			Code: "USER_EMAIL_CONFLICT",
		})
	case errors.Is(err, domain.ErrInUse):
		response.Error(w, http.StatusConflict, "Record is still in use and cannot be deleted", &response.ErrorDetail{
			Code: "RESOURCE_IN_USE",
		})
	case errors.Is(err, domain.ErrCannotRemoveSelf):
		response.Error(w, http.StatusBadRequest, "You cannot remove your own company membership", &response.ErrorDetail{
			Code: "CANNOT_REMOVE_SELF",
		})
	case errors.Is(err, domain.ErrLastCompanyAdmin):
		response.Error(w, http.StatusConflict, "Cannot remove or demote the last company admin", &response.ErrorDetail{
			Code: "LAST_COMPANY_ADMIN",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}

func decodeJSONBody[T any](w http.ResponseWriter, r *http.Request, dst *T) bool {
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return false
	}
	return true
}

func parseUUIDParam(w http.ResponseWriter, r *http.Request, param string) (uuid.UUID, bool) {
	id, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, param)))
	if err != nil || id == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid "+param, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{param: "must be a valid UUID"},
		})
		return uuid.Nil, false
	}
	return id, true
}

func parseRequiredUUIDField(w http.ResponseWriter, raw, field string) (uuid.UUID, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{field: "required"},
		})
		return uuid.Nil, false
	}
	id, err := uuid.Parse(trimmed)
	if err != nil || id == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{field: "must be a valid UUID"},
		})
		return uuid.Nil, false
	}
	return id, true
}

func buildBranchInput(w http.ResponseWriter, req branchRequest) (domain.BranchInput, bool) {
	fields := make(map[string]string)
	if req.Latitude == nil {
		fields["latitude"] = "required"
	}
	if req.Longitude == nil {
		fields["longitude"] = "required"
	}
	if len(fields) > 0 {
		if strings.TrimSpace(req.Name) == "" {
			fields["name"] = "required"
		}
		if req.RadiusMeters != nil && *req.RadiusMeters < 10 {
			fields["radius_meters"] = "must be at least 10 meters"
		}
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.BranchInput{}, false
	}

	radius := 50
	if req.RadiusMeters != nil {
		radius = *req.RadiusMeters
	}

	return domain.BranchInput{
		Name:         req.Name,
		Address:      req.Address,
		Latitude:     *req.Latitude,
		Longitude:    *req.Longitude,
		RadiusMeters: radius,
	}, true
}

func buildShiftInput(req shiftRequest) domain.ShiftInput {
	tolerance := 15
	if req.LateToleranceMinutes != nil {
		tolerance = *req.LateToleranceMinutes
	}
	return domain.ShiftInput{
		Name:                 req.Name,
		StartTime:            req.StartTime,
		EndTime:              req.EndTime,
		LateToleranceMinutes: tolerance,
	}
}

func buildHolidayInput(req holidayRequest) domain.HolidayInput {
	isNational := true
	if req.IsNational != nil {
		isNational = *req.IsNational
	}
	return domain.HolidayInput{
		HolidayDate: req.HolidayDate,
		Name:        req.Name,
		IsNational:  isNational,
	}
}

func buildLeaveTypeInput(req leaveTypeRequest) domain.LeaveTypeInput {
	quota := 12
	if req.DefaultQuota != nil {
		quota = *req.DefaultQuota
	}
	return domain.LeaveTypeInput{
		Name:         req.Name,
		DefaultQuota: quota,
	}
}

func parseFilterTime(raw string, endOfDay bool) (time.Time, error) {
	if parsed, err := time.Parse(time.RFC3339, raw); err == nil {
		return parsed, nil
	}
	parsedDate, err := time.ParseInLocation("2006-01-02", raw, time.Local)
	if err != nil {
		return time.Time{}, err
	}
	if endOfDay {
		return parsedDate.Add(24*time.Hour - time.Nanosecond), nil
	}
	return parsedDate, nil
}
