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

type LeaveHandler struct {
	leaveUsecase domain.LeaveUsecase
}

func NewLeaveHandler(leaveUsecase domain.LeaveUsecase) *LeaveHandler {
	return &LeaveHandler{leaveUsecase: leaveUsecase}
}

type submitLeaveJSONRequest struct {
	LeaveTypeID string `json:"leave_type_id"`
	StartDate   string `json:"start_date"`
	EndDate     string `json:"end_date"`
	Reason      string `json:"reason"`
}

type reviewLeaveRequest struct {
	Decision   string  `json:"decision"`
	ReviewNote *string `json:"review_note"`
}

type allocateBalancesRequest struct {
	PeriodYear *int `json:"period_year"`
}

func (h *LeaveHandler) GetMyBalances(w http.ResponseWriter, r *http.Request) {
	year, ok := parseOptionalYearQuery(w, r, "period_year")
	if !ok {
		return
	}

	items, err := h.leaveUsecase.GetMyBalances(r.Context(), year)
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave balances fetched", items)
}

func (h *LeaveHandler) AllocateBalances(w http.ResponseWriter, r *http.Request) {
	var req allocateBalancesRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil && !errors.Is(err, io.EOF) {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	result, err := h.leaveUsecase.AllocateBalances(r.Context(), req.PeriodYear)
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave balances allocated", result)
}

func (h *LeaveHandler) CalculateDays(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	preview, err := h.leaveUsecase.PreviewWorkingDays(
		r.Context(),
		strings.TrimSpace(q.Get("start_date")),
		strings.TrimSpace(q.Get("end_date")),
	)
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Effective working days calculated", preview)
}

func (h *LeaveHandler) SubmitLeave(w http.ResponseWriter, r *http.Request) {
	input, cleanup, ok := parseSubmitLeaveRequest(w, r)
	if !ok {
		return
	}
	defer cleanup()

	created, err := h.leaveUsecase.SubmitLeave(r.Context(), input)
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Leave request submitted", created)
}

func (h *LeaveHandler) ListMyLeaves(w http.ResponseWriter, r *http.Request) {
	year, ok := parseOptionalYearQuery(w, r, "year")
	if !ok {
		return
	}

	items, err := h.leaveUsecase.ListMyLeaves(r.Context(), year)
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave requests fetched", items)
}

func (h *LeaveHandler) GetAttachmentURL(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	res, err := h.leaveUsecase.GetAttachmentURL(r.Context(), id)
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave attachment URL generated", res)
}

func (h *LeaveHandler) CancelLeave(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	cancelled, err := h.leaveUsecase.CancelLeave(r.Context(), id)
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave request cancelled", cancelled)
}

func (h *LeaveHandler) ListApprovals(w http.ResponseWriter, r *http.Request) {
	status := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("status")))
	month := strings.TrimSpace(r.URL.Query().Get("month"))

	fields := make(map[string]string)
	if status != "" {
		switch status {
		case domain.LeaveStatusPending, domain.LeaveStatusApproved, domain.LeaveStatusRejected, domain.LeaveStatusCancelled, "ALL":
		default:
			fields["status"] = "invalid leave status filter"
		}
	}
	if month != "" {
		if _, err := time.Parse("2006-01", month); err != nil {
			fields["month"] = "month must use YYYY-MM format"
		}
	}
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	items, err := h.leaveUsecase.ListApprovals(r.Context(), domain.LeaveApprovalFilter{
		Status: status,
		Month:  month,
	})
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave approval queue fetched", items)
}

func (h *LeaveHandler) ReviewLeave(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req reviewLeaveRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	reviewed, err := h.leaveUsecase.ReviewLeave(r.Context(), id, domain.ReviewLeaveInput{
		Decision:   req.Decision,
		ReviewNote: req.ReviewNote,
	})
	if err != nil {
		h.handleLeaveError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Leave request reviewed", reviewed)
}

func (h *LeaveHandler) handleLeaveError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrCompanyAccessDenied), errors.Is(err, domain.ErrLeaveNotAllowed):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_ROLE",
		})
	case errors.Is(err, domain.ErrLeaveSelfReview):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "SELF_REVIEW_FORBIDDEN",
		})
	case errors.Is(err, domain.ErrLeaveOwnerMismatch):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_LEAVE_ACCESS",
		})
	case errors.Is(err, domain.ErrEmployeeInactive):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "EMPLOYEE_INACTIVE",
		})
	case errors.Is(err, domain.ErrReportsToRequired):
		response.Error(w, http.StatusUnprocessableEntity, "No direct manager is assigned to your profile", &response.ErrorDetail{
			Code: "REPORTS_TO_REQUIRED",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "User not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrLeaveRequestNotFound),
		errors.Is(err, domain.ErrLeaveBalanceNotFound),
		errors.Is(err, domain.ErrLeaveAttachmentMissing):
		response.Error(w, http.StatusNotFound, err.Error(), &response.ErrorDetail{
			Code: "NOT_FOUND",
		})
	case errors.Is(err, domain.ErrLeaveInsufficientBalance):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "INSUFFICIENT_LEAVE_BALANCE",
		})
	case errors.Is(err, domain.ErrLeaveDateOverlap):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "LEAVE_DATE_OVERLAP",
		})
	case errors.Is(err, domain.ErrLeaveAlreadyReviewed), errors.Is(err, domain.ErrLeaveNotPending):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "LEAVE_STATUS_CONFLICT",
		})
	case errors.Is(err, domain.ErrFileEmpty),
		errors.Is(err, domain.ErrFileTooLarge),
		errors.Is(err, domain.ErrUnsupportedFileType):
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
	case errors.Is(err, domain.ErrStorageUnavailable):
		response.Error(w, http.StatusServiceUnavailable, "Object storage service is not configured", &response.ErrorDetail{
			Code: "STORAGE_UNAVAILABLE",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}

func parseOptionalYearQuery(w http.ResponseWriter, r *http.Request, key string) (*int, bool) {
	raw := strings.TrimSpace(r.URL.Query().Get(key))
	if raw == "" {
		return nil, true
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil || parsed < 2000 || parsed > 2100 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{key: "must be a valid year"},
		})
		return nil, false
	}
	return &parsed, true
}

func parseSubmitLeaveRequest(w http.ResponseWriter, r *http.Request) (domain.SubmitLeaveInput, func(), bool) {
	contentType := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
	if strings.HasPrefix(contentType, "multipart/form-data") {
		return parseSubmitLeaveMultipart(w, r)
	}
	return parseSubmitLeaveJSON(w, r)
}

func parseSubmitLeaveJSON(w http.ResponseWriter, r *http.Request) (domain.SubmitLeaveInput, func(), bool) {
	var req submitLeaveJSONRequest
	if !decodeJSONBody(w, r, &req) {
		return domain.SubmitLeaveInput{}, func() {}, false
	}

	fields := make(map[string]string)
	leaveTypeID := parseUUIDFieldIntoMap(req.LeaveTypeID, "leave_type_id", true, fields)
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.SubmitLeaveInput{}, func() {}, false
	}

	return domain.SubmitLeaveInput{
		LeaveTypeID: leaveTypeID,
		StartDate:   strings.TrimSpace(req.StartDate),
		EndDate:     strings.TrimSpace(req.EndDate),
		Reason:      req.Reason,
	}, func() {}, true
}

func parseSubmitLeaveMultipart(w http.ResponseWriter, r *http.Request) (domain.SubmitLeaveInput, func(), bool) {
	const maxRequestBytes = domain.MaxLeaveAttachmentBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid multipart form data or file exceeds 5MB limit", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return domain.SubmitLeaveInput{}, func() {}, false
	}

	fields := make(map[string]string)
	leaveTypeID := parseUUIDFieldIntoMap(r.FormValue("leave_type_id"), "leave_type_id", true, fields)
	startDate := strings.TrimSpace(r.FormValue("start_date"))
	endDate := strings.TrimSpace(r.FormValue("end_date"))
	reason := r.FormValue("reason")

	cleanup := func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}

	file, header, fileErr := r.FormFile("attachment")
	hasFile := fileErr == nil
	if fileErr != nil && !errors.Is(fileErr, http.ErrMissingFile) {
		cleanup()
		response.Error(w, http.StatusBadRequest, "Invalid attachment upload", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"attachment": "invalid file upload"},
		})
		return domain.SubmitLeaveInput{}, func() {}, false
	}

	if len(fields) > 0 {
		if hasFile {
			_ = file.Close()
		}
		cleanup()
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.SubmitLeaveInput{}, func() {}, false
	}

	input := domain.SubmitLeaveInput{
		LeaveTypeID: leaveTypeID,
		StartDate:   startDate,
		EndDate:     endDate,
		Reason:      reason,
	}

	if !hasFile {
		return input, cleanup, true
	}

	fullCleanup := func() {
		_ = file.Close()
		cleanup()
	}

	head, readErr := sniffMultipartFileHead(file)
	if readErr != nil {
		fullCleanup()
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded attachment", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return domain.SubmitLeaveInput{}, func() {}, false
	}

	detectedType := http.DetectContentType(head)
	// pdf magic often sniffed as application/octet-stream; honor declared pdf when bytes match
	if detectedType == "application/octet-stream" && strings.HasPrefix(string(head), "%PDF") {
		detectedType = "application/pdf"
	}

	input.HasFile = true
	input.FileContent = file
	input.FileSize = header.Size
	input.ContentType = detectedType
	return input, fullCleanup, true
}
