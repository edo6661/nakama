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

type EmployeeContractHandler struct {
	contractUsecase domain.EmployeeContractUsecase
}

func NewEmployeeContractHandler(contractUsecase domain.EmployeeContractUsecase) *EmployeeContractHandler {
	return &EmployeeContractHandler{contractUsecase: contractUsecase}
}

type upsertEmployeeContractJSON struct {
	ContractType   string  `json:"contract_type"`
	ContractNumber string  `json:"contract_number"`
	StartDate      string  `json:"start_date"`
	EndDate        *string `json:"end_date"`
	Status         string  `json:"status"`
	Notes          *string `json:"notes"`
}

func (h *EmployeeContractHandler) ListMyContracts(w http.ResponseWriter, r *http.Request) {
	items, err := h.contractUsecase.ListMyContracts(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee contracts fetched", items)
}

func (h *EmployeeContractHandler) ListEmployeeContracts(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}

	items, err := h.contractUsecase.ListEmployeeContracts(r.Context(), employeeID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee contracts fetched", items)
}

func (h *EmployeeContractHandler) ListExpiringContracts(w http.ResponseWriter, r *http.Request) {
	withinDays := 30
	if rawDays := strings.TrimSpace(r.URL.Query().Get("days")); rawDays != "" {
		parsed, err := strconv.Atoi(rawDays)
		if err != nil || parsed <= 0 {
			response.Error(w, http.StatusBadRequest, "Invalid days parameter", &response.ErrorDetail{
				Code:   "VALIDATION_ERROR",
				Fields: map[string]string{"days": "must be a positive integer"},
			})
			return
		}
		withinDays = parsed
	}

	items, err := h.contractUsecase.ListExpiringContracts(r.Context(), withinDays)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Expiring employee contracts fetched", items)
}

func (h *EmployeeContractHandler) CreateEmployeeContract(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}

	input, cleanup, ok := parseUpsertEmployeeContractRequest(w, r)
	if !ok {
		return
	}
	defer cleanup()

	created, err := h.contractUsecase.CreateEmployeeContract(r.Context(), employeeID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Employee contract created", created)
}

func (h *EmployeeContractHandler) UpdateEmployeeContract(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	contractID, ok := parseContractIDParam(w, r)
	if !ok {
		return
	}

	input, cleanup, ok := parseUpsertEmployeeContractRequest(w, r)
	if !ok {
		return
	}
	defer cleanup()

	updated, err := h.contractUsecase.UpdateEmployeeContract(r.Context(), employeeID, contractID, input)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee contract updated", updated)
}

func (h *EmployeeContractHandler) UploadContractDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	contractID, ok := parseContractIDParam(w, r)
	if !ok {
		return
	}

	const maxRequestBytes = domain.MaxEmployeeContractBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)
	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		handleContractMultipartErr(w, err)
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

	updated, err := h.contractUsecase.UploadContractDocument(r.Context(), employeeID, contractID, domain.UploadContractDocumentInput{
		FileContent: file,
		FileSize:    header.Size,
		ContentType: detectResumeContentType(head, header),
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Contract document uploaded", updated)
}

func (h *EmployeeContractHandler) DeleteContractDocument(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	contractID, ok := parseContractIDParam(w, r)
	if !ok {
		return
	}

	updated, err := h.contractUsecase.DeleteContractDocument(r.Context(), employeeID, contractID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Contract document deleted", updated)
}

func (h *EmployeeContractHandler) DeleteEmployeeContract(w http.ResponseWriter, r *http.Request) {
	employeeID, ok := parseEmployeeIDParam(w, r)
	if !ok {
		return
	}
	contractID, ok := parseContractIDParam(w, r)
	if !ok {
		return
	}

	if err := h.contractUsecase.DeleteEmployeeContract(r.Context(), employeeID, contractID); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Employee contract deleted", nil)
}

func (h *EmployeeContractHandler) handleError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrEmployeeContractForbidden):
		response.Error(w, http.StatusForbidden, "You do not have permission to access employee contracts", &response.ErrorDetail{
			Code: "FORBIDDEN",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound), errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrEmployeeContractNotFound):
		response.Error(w, http.StatusNotFound, "Employee contract not found", &response.ErrorDetail{
			Code: "CONTRACT_NOT_FOUND",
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

func parseEmployeeIDParam(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	employeeID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || employeeID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid employee id", &response.ErrorDetail{
			Code: "INVALID_EMPLOYEE_ID",
		})
		return uuid.Nil, false
	}
	return employeeID, true
}

func parseContractIDParam(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	contractID, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "contractId")))
	if err != nil || contractID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid contract id", &response.ErrorDetail{
			Code: "INVALID_CONTRACT_ID",
		})
		return uuid.Nil, false
	}
	return contractID, true
}

func parseUpsertEmployeeContractRequest(w http.ResponseWriter, r *http.Request) (domain.UpsertEmployeeContractInput, func(), bool) {
	contentType := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
	if strings.HasPrefix(contentType, "multipart/form-data") {
		return parseUpsertEmployeeContractMultipart(w, r)
	}

	var req upsertEmployeeContractJSON
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return domain.UpsertEmployeeContractInput{}, func() {}, false
	}

	return domain.UpsertEmployeeContractInput{
		ContractType:   req.ContractType,
		ContractNumber: req.ContractNumber,
		StartDate:      req.StartDate,
		EndDate:        req.EndDate,
		Status:         req.Status,
		Notes:          req.Notes,
	}, func() {}, true
}

func parseUpsertEmployeeContractMultipart(w http.ResponseWriter, r *http.Request) (domain.UpsertEmployeeContractInput, func(), bool) {
	const maxRequestBytes = domain.MaxEmployeeContractBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		handleContractMultipartErr(w, err)
		return domain.UpsertEmployeeContractInput{}, func() {}, false
	}

	var endDatePtr *string
	if rawEnd := strings.TrimSpace(r.FormValue("end_date")); rawEnd != "" {
		endDatePtr = &rawEnd
	}
	var notesPtr *string
	if rawNotes := strings.TrimSpace(r.FormValue("notes")); rawNotes != "" {
		notesPtr = &rawNotes
	}

	input := domain.UpsertEmployeeContractInput{
		ContractType:   r.FormValue("contract_type"),
		ContractNumber: r.FormValue("contract_number"),
		StartDate:      r.FormValue("start_date"),
		EndDate:        endDatePtr,
		Status:         r.FormValue("status"),
		Notes:          notesPtr,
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
		response.Error(w, http.StatusBadRequest, "Invalid contract file upload", &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"file": "invalid file upload"},
		})
		return domain.UpsertEmployeeContractInput{}, func() {}, false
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
		return domain.UpsertEmployeeContractInput{}, func() {}, false
	}

	input.FileContent = file
	input.FileSize = header.Size
	input.ContentType = detectResumeContentType(head, header)

	return input, fullCleanup, true
}

func handleContractMultipartErr(w http.ResponseWriter, err error) {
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
