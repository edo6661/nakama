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

type DisciplinaryHandler struct {
	disciplinaryUsecase domain.DisciplinaryUsecase
}

func NewDisciplinaryHandler(disciplinaryUsecase domain.DisciplinaryUsecase) *DisciplinaryHandler {
	return &DisciplinaryHandler{disciplinaryUsecase: disciplinaryUsecase}
}

type upsertDisciplinaryJSON struct {
	Level      string  `json:"level"`
	IssuedDate string  `json:"issued_date"`
	ValidUntil *string `json:"valid_until"`
	Reason     string  `json:"reason"`
}

func (h *DisciplinaryHandler) ListMyDisciplinary(w http.ResponseWriter, r *http.Request) {
	items, err := h.disciplinaryUsecase.ListMyDisciplinary(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Disciplinary records fetched", items)
}

func (h *DisciplinaryHandler) ListEmployeeDisciplinary(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}

	items, err := h.disciplinaryUsecase.ListEmployeeDisciplinary(r.Context(), employeeID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Disciplinary records fetched", items)
}

func (h *DisciplinaryHandler) CreateDisciplinary(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}

	input, cleanup, ok := parseUpsertDisciplinaryRequest(w, r)
	if !ok {
		return
	}
	defer cleanup()

	created, err := h.disciplinaryUsecase.CreateDisciplinary(r.Context(), employeeID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Disciplinary record created", created)
}

func (h *DisciplinaryHandler) UpdateDisciplinary(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	recordID, ok := parseDisciplinaryIDParam(w, r)
	if !ok {
		return
	}

	input, cleanup, ok := parseUpsertDisciplinaryRequest(w, r)
	if !ok {
		return
	}
	defer cleanup()

	updated, err := h.disciplinaryUsecase.UpdateDisciplinary(r.Context(), employeeID, recordID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Disciplinary record updated", updated)
}

func (h *DisciplinaryHandler) UploadDisciplinaryDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	recordID, ok := parseDisciplinaryIDParam(w, r)
	if !ok {
		return
	}

	const maxRequestBytes = domain.MaxDisciplinaryDocBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)
	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		handleDisciplinaryMultipartErr(w, err)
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

	updated, err := h.disciplinaryUsecase.UploadDisciplinaryDocument(r.Context(), employeeID, recordID, domain.UploadDisciplinaryDocumentInput{
		FileContent: file,
		FileSize:    header.Size,
		ContentType: detectResumeContentType(head, header),
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Disciplinary document uploaded", updated)
}

func (h *DisciplinaryHandler) DeleteDisciplinaryDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	recordID, ok := parseDisciplinaryIDParam(w, r)
	if !ok {
		return
	}

	updated, err := h.disciplinaryUsecase.DeleteDisciplinaryDocument(r.Context(), employeeID, recordID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Disciplinary document deleted", updated)
}

func (h *DisciplinaryHandler) DeleteDisciplinary(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	recordID, ok := parseDisciplinaryIDParam(w, r)
	if !ok {
		return
	}

	if err := h.disciplinaryUsecase.DeleteDisciplinary(r.Context(), employeeID, recordID); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Disciplinary record deleted", nil)
}

func (h *DisciplinaryHandler) handleError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrDisciplinaryForbidden):
		response.Error(w, http.StatusForbidden, "You do not have permission to access disciplinary records", &response.ErrorDetail{
			Code: "FORBIDDEN",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound), errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrDisciplinaryNotFound):
		response.Error(w, http.StatusNotFound, "Disciplinary record not found", &response.ErrorDetail{
			Code: "DISCIPLINARY_NOT_FOUND",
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

func parseDisciplinaryIDParam(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	recordID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "recordId")))
	if err != nil || recordID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid disciplinary record id", &response.ErrorDetail{
			Code: "INVALID_DISCIPLINARY_ID",
		})
		return uuid.Nil, false
	}
	return recordID, true
}

func parseUpsertDisciplinaryRequest(w http.ResponseWriter, r *http.Request) (domain.UpsertDisciplinaryInput, func(), bool) {
	contentType := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
	if strings.HasPrefix(contentType, "multipart/form-data") {
		return parseUpsertDisciplinaryMultipart(w, r)
	}

	var req upsertDisciplinaryJSON
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return domain.UpsertDisciplinaryInput{}, func() {}, false
	}

	return domain.UpsertDisciplinaryInput{
		Level:      req.Level,
		IssuedDate: req.IssuedDate,
		ValidUntil: req.ValidUntil,
		Reason:     req.Reason,
	}, func() {}, true
}

func parseUpsertDisciplinaryMultipart(w http.ResponseWriter, r *http.Request) (domain.UpsertDisciplinaryInput, func(), bool) {
	const maxRequestBytes = domain.MaxDisciplinaryDocBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		handleDisciplinaryMultipartErr(w, err)
		return domain.UpsertDisciplinaryInput{}, func() {}, false
	}

	var validUntilPtr *string
	if rawValidUntil := strings.TrimSpace(r.FormValue("valid_until")); rawValidUntil != "" {
		validUntilPtr = &rawValidUntil
	}

	input := domain.UpsertDisciplinaryInput{
		Level:      r.FormValue("level"),
		IssuedDate: r.FormValue("issued_date"),
		ValidUntil: validUntilPtr,
		Reason:     r.FormValue("reason"),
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
		response.Error(w, http.StatusBadRequest, "Invalid disciplinary file upload", &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"file": "invalid file upload"},
		})
		return domain.UpsertDisciplinaryInput{}, func() {}, false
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
		return domain.UpsertDisciplinaryInput{}, func() {}, false
	}

	input.FileContent = file
	input.FileSize = header.Size
	input.ContentType = detectResumeContentType(head, header)

	return input, fullCleanup, true
}

func handleDisciplinaryMultipartErr(w http.ResponseWriter, err error) {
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
