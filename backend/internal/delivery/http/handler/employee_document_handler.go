package handler

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type EmployeeDocumentHandler struct {
	docUsecase domain.EmployeeDocumentUsecase
}

func NewEmployeeDocumentHandler(docUsecase domain.EmployeeDocumentUsecase) *EmployeeDocumentHandler {
	return &EmployeeDocumentHandler{docUsecase: docUsecase}
}

func (h *EmployeeDocumentHandler) ListMyDocuments(w http.ResponseWriter, r *http.Request) {
	items, err := h.docUsecase.ListMyDocuments(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee documents fetched", items)
}

func (h *EmployeeDocumentHandler) UploadMyDocument(w http.ResponseWriter, r *http.Request) {
	input, cleanup, ok := parseEmployeeDocumentMultipart(w, r)
	if !ok {
		return
	}
	defer cleanup()

	doc, err := h.docUsecase.UploadMyDocument(r.Context(), input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Employee document uploaded", doc)
}

func (h *EmployeeDocumentHandler) DeleteMyDocument(w http.ResponseWriter, r *http.Request) {
	docID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "docId")))
	if err != nil || docID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid document id", &response.ErrorDetail{
			Code: "INVALID_DOCUMENT_ID",
		})
		return
	}

	if err := h.docUsecase.DeleteMyDocument(r.Context(), docID); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Employee document deleted", nil)
}

func (h *EmployeeDocumentHandler) ListEmployeeDocuments(w http.ResponseWriter, r *http.Request) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return
	}

	items, err := h.docUsecase.ListEmployeeDocuments(r.Context(), employeeID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee documents fetched", items)
}

func (h *EmployeeDocumentHandler) UploadEmployeeDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return
	}

	input, cleanup, ok := parseEmployeeDocumentMultipart(w, r)
	if !ok {
		return
	}
	defer cleanup()

	doc, err := h.docUsecase.UploadEmployeeDocument(r.Context(), employeeID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Employee document uploaded", doc)
}

func (h *EmployeeDocumentHandler) DeleteEmployeeDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return
	}
	docID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "docId")))
	if err != nil || docID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid document id", &response.ErrorDetail{
			Code: "INVALID_DOCUMENT_ID",
		})
		return
	}

	if err := h.docUsecase.DeleteEmployeeDocument(r.Context(), employeeID, docID); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Employee document deleted", nil)
}

func (h *EmployeeDocumentHandler) handleError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrEmployeeDocumentForbidden):
		response.Error(w, http.StatusForbidden, "You do not have permission to access this employee's documents", &response.ErrorDetail{
			Code: "FORBIDDEN",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound), errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrEmployeeDocumentNotFound):
		response.Error(w, http.StatusNotFound, "Employee document not found", &response.ErrorDetail{
			Code: "DOCUMENT_NOT_FOUND",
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

func parseEmployeeDocumentMultipart(w http.ResponseWriter, r *http.Request) (domain.UploadEmployeeDocumentInput, func(), bool) {
	const maxRequestBytes = domain.MaxEmployeeDocBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded file exceeds 5MB limit", &response.ErrorDetail{
				Code:   "FILE_TOO_LARGE",
				Fields: map[string]string{"file": "max 5MB"},
			})
			return domain.UploadEmployeeDocumentInput{}, func() {}, false
		}
		response.Error(w, http.StatusBadRequest, "Invalid multipart form data", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return domain.UploadEmployeeDocumentInput{}, func() {}, false
	}

	fields := make(map[string]string)
	docType := strings.TrimSpace(r.FormValue("doc_type"))
	title := strings.TrimSpace(r.FormValue("title"))

	file, header, err := openMultipartResumeFile(r, "file", "document")
	if err != nil {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
		fields["file"] = "file is required"
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.UploadEmployeeDocumentInput{}, func() {}, false
	}

	cleanup := func() {
		_ = file.Close()
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}

	// sniff magic bytes so spoofed multipart content-type headers are rejected
	head, readErr := sniffMultipartFileHead(file)
	if readErr != nil {
		cleanup()
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded file", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return domain.UploadEmployeeDocumentInput{}, func() {}, false
	}

	detectedType := detectResumeContentType(head, header)

	return domain.UploadEmployeeDocumentInput{
		DocType:     docType,
		Title:       title,
		FileContent: file,
		FileSize:    header.Size,
		ContentType: detectedType,
	}, cleanup, true
}
