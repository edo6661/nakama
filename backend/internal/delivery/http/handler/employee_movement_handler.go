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

type EmployeeMovementHandler struct {
	movementUsecase domain.EmployeeMovementUsecase
}

func NewEmployeeMovementHandler(movementUsecase domain.EmployeeMovementUsecase) *EmployeeMovementHandler {
	return &EmployeeMovementHandler{movementUsecase: movementUsecase}
}

type upsertEmployeeMovementJSON struct {
	MovementType  string  `json:"movement_type"`
	EffectiveDate string  `json:"effective_date"`
	FromLabel     string  `json:"from_label"`
	ToLabel       string  `json:"to_label"`
	Notes         *string `json:"notes"`
}

func (h *EmployeeMovementHandler) ListMyMovements(w http.ResponseWriter, r *http.Request) {
	items, err := h.movementUsecase.ListMyMovements(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee movements fetched", items)
}

func (h *EmployeeMovementHandler) ListEmployeeMovements(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}

	items, err := h.movementUsecase.ListEmployeeMovements(r.Context(), employeeID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee movements fetched", items)
}

func (h *EmployeeMovementHandler) CreateEmployeeMovement(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}

	input, cleanup, ok := parseUpsertEmployeeMovementRequest(w, r)
	if !ok {
		return
	}
	defer cleanup()

	created, err := h.movementUsecase.CreateEmployeeMovement(r.Context(), employeeID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Employee movement created", created)
}

func (h *EmployeeMovementHandler) UpdateEmployeeMovement(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	movementID, ok := parseMovementIDParam(w, r)
	if !ok {
		return
	}

	input, cleanup, ok := parseUpsertEmployeeMovementRequest(w, r)
	if !ok {
		return
	}
	defer cleanup()

	updated, err := h.movementUsecase.UpdateEmployeeMovement(r.Context(), employeeID, movementID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee movement updated", updated)
}

func (h *EmployeeMovementHandler) UploadMovementDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	movementID, ok := parseMovementIDParam(w, r)
	if !ok {
		return
	}

	const maxRequestBytes = domain.MaxEmployeeMovementBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)
	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		handleMovementMultipartErr(w, err)
		return
	}

	file, header, err := openMultipartResumeFile(r, "file", "document")
	if err != nil {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"file": "file is required"},
		})
		return
	}
	defer func() {
		_ = file.Close()
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}()

	head, readErr := sniffMultipartFileHead(file)
	if readErr != nil {
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded file", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return
	}

	updated, err := h.movementUsecase.UploadMovementDocument(r.Context(), employeeID, movementID, domain.UploadMovementDocumentInput{
		FileContent: file,
		FileSize:    header.Size,
		ContentType: detectResumeContentType(head, header),
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Movement document uploaded", updated)
}

func (h *EmployeeMovementHandler) DeleteMovementDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	movementID, ok := parseMovementIDParam(w, r)
	if !ok {
		return
	}

	updated, err := h.movementUsecase.DeleteMovementDocument(r.Context(), employeeID, movementID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Movement document deleted", updated)
}

func (h *EmployeeMovementHandler) DeleteEmployeeMovement(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	movementID, ok := parseMovementIDParam(w, r)
	if !ok {
		return
	}

	if err := h.movementUsecase.DeleteEmployeeMovement(r.Context(), employeeID, movementID); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Employee movement deleted", nil)
}

func (h *EmployeeMovementHandler) handleError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrEmployeeMovementForbidden):
		response.Error(w, http.StatusForbidden, "You do not have permission to access employee movements", &response.ErrorDetail{
			Code: "FORBIDDEN",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound), errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrEmployeeMovementNotFound):
		response.Error(w, http.StatusNotFound, "Employee movement not found", &response.ErrorDetail{
			Code: "MOVEMENT_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrFileEmpty), errors.Is(err, domain.ErrFileTooLarge), errors.Is(err, domain.ErrUnsupportedFileType):
		status := http.StatusBadRequest
		code := "INVALID_FILE_UPLOAD"
		if errors.Is(err, domain.ErrFileTooLarge) {
			status = http.StatusRequestEntityTooLarge
			code = "FILE_TOO_LARGE"
		}
		response.Error(w, status, err.Error(), &response.ErrorDetail{
			Code:   code,
			Fields: map[string]string{"file": err.Error()},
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

func parseMovementIDParam(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	movementID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "movementId")))
	if err != nil || movementID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid movement id", &response.ErrorDetail{
			Code: "INVALID_MOVEMENT_ID",
		})
		return uuid.Nil, false
	}
	return movementID, true
}

func parseUpsertEmployeeMovementRequest(w http.ResponseWriter, r *http.Request) (domain.UpsertEmployeeMovementInput, func(), bool) {
	contentType := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
	if strings.HasPrefix(contentType, "multipart/form-data") {
		return parseUpsertEmployeeMovementMultipart(w, r)
	}

	var req upsertEmployeeMovementJSON
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return domain.UpsertEmployeeMovementInput{}, func() {}, false
	}

	return domain.UpsertEmployeeMovementInput{
		MovementType:  req.MovementType,
		EffectiveDate: req.EffectiveDate,
		FromLabel:     req.FromLabel,
		ToLabel:       req.ToLabel,
		Notes:         req.Notes,
	}, func() {}, true
}

func parseUpsertEmployeeMovementMultipart(w http.ResponseWriter, r *http.Request) (domain.UpsertEmployeeMovementInput, func(), bool) {
	const maxRequestBytes = domain.MaxEmployeeMovementBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		handleMovementMultipartErr(w, err)
		return domain.UpsertEmployeeMovementInput{}, func() {}, false
	}

	var notesPtr *string
	if rawNotes := strings.TrimSpace(r.FormValue("notes")); rawNotes != "" {
		notesPtr = &rawNotes
	}

	input := domain.UpsertEmployeeMovementInput{
		MovementType:  r.FormValue("movement_type"),
		EffectiveDate: r.FormValue("effective_date"),
		FromLabel:     r.FormValue("from_label"),
		ToLabel:       r.FormValue("to_label"),
		Notes:         notesPtr,
	}

	cleanup := func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}

	file, header, err := openMultipartResumeFile(r, "file", "document")
	if err != nil {
		if errors.Is(err, http.ErrMissingFile) {
			return input, cleanup, true
		}
		cleanup()
		response.Error(w, http.StatusBadRequest, "Invalid movement file upload", &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"file": "invalid file upload"},
		})
		return domain.UpsertEmployeeMovementInput{}, func() {}, false
	}

	fullCleanup := func() {
		_ = file.Close()
		cleanup()
	}

	head, readErr := sniffMultipartFileHead(file)
	if readErr != nil {
		fullCleanup()
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded file", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return domain.UpsertEmployeeMovementInput{}, func() {}, false
	}

	input.FileContent = file
	input.FileSize = header.Size
	input.ContentType = detectResumeContentType(head, header)

	return input, fullCleanup, true
}

func handleMovementMultipartErr(w http.ResponseWriter, err error) {
	var maxErr *http.MaxBytesError
	if errors.As(err, &maxErr) {
		response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded file exceeds 5MB limit", &response.ErrorDetail{
			Code:   "FILE_TOO_LARGE",
			Fields: map[string]string{"file": "max 5MB"},
		})
		return
	}
	response.Error(w, http.StatusBadRequest, "Invalid multipart form data", &response.ErrorDetail{
		Code: "INVALID_FILE_UPLOAD",
	})
}
