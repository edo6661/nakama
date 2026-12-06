package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type EmployeeHandler struct {
	employeeUsecase domain.EmployeeUsecase
}

func NewEmployeeHandler(employeeUsecase domain.EmployeeUsecase) *EmployeeHandler {
	return &EmployeeHandler{employeeUsecase: employeeUsecase}
}

type createEmployeeRequest struct {
	UserID           *string `json:"user_id"`
	Email            string  `json:"email"`
	Password         string  `json:"password"`
	NIK              string  `json:"nik"`
	FullName         string  `json:"full_name"`
	Phone            *string `json:"phone"`
	Gender           *string `json:"gender"`
	JoinDate         string  `json:"join_date"`
	EmploymentStatus string  `json:"employment_status"`
	ReportsToID      *string `json:"reports_to_id"`
	BranchID         string  `json:"branch_id"`
	DepartmentID     string  `json:"department_id"`
	PositionID       string  `json:"position_id"`
	ShiftID          string  `json:"shift_id"`
	Status           string  `json:"status"`
}

type updateEmployeeRequest struct {
	NIK              string  `json:"nik"`
	FullName         string  `json:"full_name"`
	Phone            *string `json:"phone"`
	Gender           *string `json:"gender"`
	JoinDate         string  `json:"join_date"`
	EmploymentStatus string  `json:"employment_status"`
	ReportsToID      *string `json:"reports_to_id"`
	BranchID         string  `json:"branch_id"`
	DepartmentID     string  `json:"department_id"`
	PositionID       string  `json:"position_id"`
	ShiftID          string  `json:"shift_id"`
	Status           string  `json:"status"`
}

type upsertBankTaxRequest struct {
	BankName          *string `json:"bank_name"`
	BankAccountNumber *string `json:"bank_account_number"`
	NPWP              *string `json:"npwp"`
	PTKPStatus        string  `json:"ptkp_status"`
	BPJSKesNumber     *string `json:"bpjs_kes_number"`
	BPJSTKNumber      *string `json:"bpjs_tk_number"`
}

type upsertSalaryRequest struct {
	BasicSalary    *float64 `json:"basic_salary"`
	FixedAllowance *float64 `json:"fixed_allowance"`
}

func (h *EmployeeHandler) GetMyProfile(w http.ResponseWriter, r *http.Request) {
	profile, err := h.employeeUsecase.GetMyProfile(r.Context())
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee profile fetched", profile)
}

func (h *EmployeeHandler) ListDirectReports(w http.ResponseWriter, r *http.Request) {
	items, err := h.employeeUsecase.ListDirectReports(r.Context())
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Direct reports fetched", items)
}

func (h *EmployeeHandler) ListEmployees(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	fields := make(map[string]string)

	filter := domain.EmployeeListFilter{
		Search: strings.TrimSpace(q.Get("search")),
		Status: strings.TrimSpace(q.Get("status")),
		Limit:  20,
		Offset: 0,
	}

	if rawDeptID := strings.TrimSpace(q.Get("department_id")); rawDeptID != "" {
		parsed, err := uuid.Parse(rawDeptID)
		if err != nil || parsed == uuid.Nil {
			fields["department_id"] = "must be a valid UUID"
		} else {
			filter.DepartmentID = &parsed
		}
	}

	if rawBranchID := strings.TrimSpace(q.Get("branch_id")); rawBranchID != "" {
		parsed, err := uuid.Parse(rawBranchID)
		if err != nil || parsed == uuid.Nil {
			fields["branch_id"] = "must be a valid UUID"
		} else {
			filter.BranchID = &parsed
		}
	}

	if rawReportsToID := strings.TrimSpace(q.Get("reports_to_id")); rawReportsToID != "" {
		parsed, err := uuid.Parse(rawReportsToID)
		if err != nil || parsed == uuid.Nil {
			fields["reports_to_id"] = "must be a valid UUID"
		} else {
			filter.ReportsToID = &parsed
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

	res, err := h.employeeUsecase.ListEmployees(r.Context(), filter)
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employees fetched", res)
}

func (h *EmployeeHandler) GetEmployeeByID(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	includeSalary := false
	if claims, ok := domain.GetAuthContext(r.Context()); ok && claims.Role == domain.RoleHC {
		includeSalary = true
	}

	detail, err := h.employeeUsecase.GetEmployeeByID(r.Context(), id, includeSalary)
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee fetched", detail)
}

func (h *EmployeeHandler) CreateEmployee(w http.ResponseWriter, r *http.Request) {
	var req createEmployeeRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)

	var userID *uuid.UUID
	if req.UserID != nil && strings.TrimSpace(*req.UserID) != "" {
		parsed, err := uuid.Parse(strings.TrimSpace(*req.UserID))
		if err != nil || parsed == uuid.Nil {
			fields["user_id"] = "must be a valid UUID"
		} else {
			userID = &parsed
		}
	}

	branchID, deptID, posID, shiftID, reportsToID := parseEmployeeRelationIDs(
		req.BranchID,
		req.DepartmentID,
		req.PositionID,
		req.ShiftID,
		req.ReportsToID,
		fields,
	)

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	created, err := h.employeeUsecase.CreateEmployee(r.Context(), domain.CreateEmployeeInput{
		UserID:           userID,
		Email:            req.Email,
		Password:         req.Password,
		NIK:              req.NIK,
		FullName:         req.FullName,
		Phone:            req.Phone,
		Gender:           req.Gender,
		JoinDate:         req.JoinDate,
		EmploymentStatus: req.EmploymentStatus,
		ReportsToID:      reportsToID,
		BranchID:         branchID,
		DepartmentID:     deptID,
		PositionID:       posID,
		ShiftID:          shiftID,
		Status:           req.Status,
	})
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Employee created successfully", created)
}

func (h *EmployeeHandler) UpdateEmployee(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req updateEmployeeRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)
	branchID, deptID, posID, shiftID, reportsToID := parseEmployeeRelationIDs(
		req.BranchID,
		req.DepartmentID,
		req.PositionID,
		req.ShiftID,
		req.ReportsToID,
		fields,
	)

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	updated, err := h.employeeUsecase.UpdateEmployee(r.Context(), id, domain.UpdateEmployeeInput{
		NIK:              req.NIK,
		FullName:         req.FullName,
		Phone:            req.Phone,
		Gender:           req.Gender,
		JoinDate:         req.JoinDate,
		EmploymentStatus: req.EmploymentStatus,
		ReportsToID:      reportsToID,
		BranchID:         branchID,
		DepartmentID:     deptID,
		PositionID:       posID,
		ShiftID:          shiftID,
		Status:           req.Status,
	})
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee updated successfully", updated)
}

func (h *EmployeeHandler) DeleteEmployee(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.employeeUsecase.DeleteEmployee(r.Context(), id); err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Employee deleted successfully")
}

func (h *EmployeeHandler) UpsertBankTax(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req upsertBankTaxRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	res, err := h.employeeUsecase.UpsertBankTax(r.Context(), id, domain.UpsertBankTaxInput{
		BankName:          req.BankName,
		BankAccountNumber: req.BankAccountNumber,
		NPWP:              req.NPWP,
		PTKPStatus:        req.PTKPStatus,
		BPJSKesNumber:     req.BPJSKesNumber,
		BPJSTKNumber:      req.BPJSTKNumber,
	})
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee bank and tax details updated", res)
}

func (h *EmployeeHandler) GetSalary(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	salary, err := h.employeeUsecase.GetSalary(r.Context(), id)
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee salary fetched", salary)
}

func (h *EmployeeHandler) UpsertSalary(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req upsertSalaryRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	if req.BasicSalary == nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"basic_salary": "required"},
		})
		return
	}

	fixedAllowance := 0.0
	if req.FixedAllowance != nil {
		fixedAllowance = *req.FixedAllowance
	}

	res, err := h.employeeUsecase.UpsertSalary(r.Context(), id, domain.UpsertSalaryInput{
		BasicSalary:    *req.BasicSalary,
		FixedAllowance: fixedAllowance,
	})
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee salary updated", res)
}

func (h *EmployeeHandler) EnrollMyFace(w http.ResponseWriter, r *http.Request) {
	input, cleanup, ok := parseFaceEnrollmentMultipart(w, r)
	if !ok {
		return
	}
	defer cleanup()

	res, err := h.employeeUsecase.EnrollMyFace(r.Context(), input)
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Face biometric enrolled successfully", res)
}

func (h *EmployeeHandler) EnrollEmployeeFace(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	input, cleanup, ok := parseFaceEnrollmentMultipart(w, r)
	if !ok {
		return
	}
	defer cleanup()

	res, err := h.employeeUsecase.EnrollEmployeeFace(r.Context(), id, input)
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Employee face biometric enrolled successfully", res)
}

func (h *EmployeeHandler) ClearMyFace(w http.ResponseWriter, r *http.Request) {
	res, err := h.employeeUsecase.ClearMyFace(r.Context())
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, faceClearMessage(res), res)
}

func (h *EmployeeHandler) ClearEmployeeFace(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	res, err := h.employeeUsecase.ClearEmployeeFace(r.Context(), id)
	if err != nil {
		h.handleEmployeeError(w, err)
		return
	}
	response.Success(w, http.StatusOK, faceClearMessage(res), res)
}

func faceClearMessage(res *domain.FaceClearResult) string {
	if res.WasEnrolled {
		return "Face biometric deleted successfully"
	}
	return "No face biometric was enrolled; nothing to delete"
}

func (h *EmployeeHandler) handleEmployeeError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrCompanyAccessDenied):
		response.Error(w, http.StatusForbidden, "Insufficient role permissions", &response.ErrorDetail{
			Code: "FORBIDDEN_ROLE",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound):
		response.Error(w, http.StatusNotFound, "Employee not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "User not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrEmployeeNIKConflict):
		response.Error(w, http.StatusConflict, "Employee NIK already exists in this company", &response.ErrorDetail{
			Code:   "EMPLOYEE_NIK_CONFLICT",
			Fields: map[string]string{"nik": "already exists in this company"},
		})
	case errors.Is(err, domain.ErrEmployeeUserConflict):
		response.Error(w, http.StatusConflict, "User is already linked to an employee profile", &response.ErrorDetail{
			Code:   "EMPLOYEE_USER_CONFLICT",
			Fields: map[string]string{"user_id": "already linked to an employee profile"},
		})
	case errors.Is(err, domain.ErrUserEmailConflict):
		response.Error(w, http.StatusConflict, "Email is already registered to another tenant", &response.ErrorDetail{
			Code:   "USER_EMAIL_CONFLICT",
			Fields: map[string]string{"email": "already registered"},
		})
	case errors.Is(err, domain.ErrConflict):
		response.Error(w, http.StatusConflict, "Record already exists", &response.ErrorDetail{
			Code: "CONFLICT",
		})
	case errors.Is(err, domain.ErrInUse):
		response.Error(w, http.StatusConflict, "Employee record is still referenced and cannot be deleted", &response.ErrorDetail{
			Code: "RESOURCE_IN_USE",
		})
	case errors.Is(err, domain.ErrSelfManagerNotAllowed):
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"reports_to_id": "employee cannot report to themselves"},
		})
	case errors.Is(err, domain.ErrInvalidFaceEmbedding):
		response.Error(w, http.StatusBadRequest, "Invalid face embedding vector", &response.ErrorDetail{
			Code:   "INVALID_FACE_EMBEDDING",
			Fields: map[string]string{"face_embedding": err.Error()},
		})
	case errors.Is(err, domain.ErrFileEmpty), errors.Is(err, domain.ErrFileTooLarge), errors.Is(err, domain.ErrUnsupportedFileType):
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"photo": err.Error()},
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

func parseEmployeeRelationIDs(
	rawBranchID, rawDeptID, rawPosID, rawShiftID string,
	rawReportsToID *string,
	fields map[string]string,
) (branchID, deptID, posID, shiftID uuid.UUID, reportsToID *uuid.UUID) {
	branchID = parseUUIDFieldIntoMap(rawBranchID, "branch_id", true, fields)
	deptID = parseUUIDFieldIntoMap(rawDeptID, "department_id", true, fields)
	posID = parseUUIDFieldIntoMap(rawPosID, "position_id", true, fields)
	shiftID = parseUUIDFieldIntoMap(rawShiftID, "shift_id", true, fields)

	if rawReportsToID != nil && strings.TrimSpace(*rawReportsToID) != "" {
		parsed := parseUUIDFieldIntoMap(*rawReportsToID, "reports_to_id", false, fields)
		if parsed != uuid.Nil {
			reportsToID = &parsed
		}
	}

	return branchID, deptID, posID, shiftID, reportsToID
}

func parseUUIDFieldIntoMap(raw, field string, required bool, fields map[string]string) uuid.UUID {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		if required {
			fields[field] = "required"
		}
		return uuid.Nil
	}
	parsed, err := uuid.Parse(trimmed)
	if err != nil || parsed == uuid.Nil {
		fields[field] = "must be a valid UUID"
		return uuid.Nil
	}
	return parsed
}

func parseFaceEnrollmentMultipart(w http.ResponseWriter, r *http.Request) (domain.FaceEnrollmentInput, func(), bool) {
	const maxRequestBytes = domain.MaxFacePhotoBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid multipart form data or file exceeds 5MB limit", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return domain.FaceEnrollmentInput{}, func() {}, false
	}

	fields := make(map[string]string)

	rawEmbedding := strings.TrimSpace(r.FormValue("face_embedding"))
	var embedding []float64
	if rawEmbedding == "" {
		fields["face_embedding"] = "required"
	} else if err := json.Unmarshal([]byte(rawEmbedding), &embedding); err != nil {
		fields["face_embedding"] = "must be a valid JSON array of numbers"
	}

	file, header, err := r.FormFile("photo")
	if err != nil {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
		fields["photo"] = "photo file is required"
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.FaceEnrollmentInput{}, func() {}, false
	}

	cleanup := func() {
		_ = file.Close()
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}

	if len(fields) > 0 {
		cleanup()
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.FaceEnrollmentInput{}, func() {}, false
	}

	// sniff magic bytes so spoofed multipart content-type headers are rejected
	head, readErr := sniffMultipartFileHead(file)
	if readErr != nil {
		cleanup()
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded photo", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return domain.FaceEnrollmentInput{}, func() {}, false
	}

	detectedType := http.DetectContentType(head)

	return domain.FaceEnrollmentInput{
		FileContent: file,
		FileSize:    header.Size,
		ContentType: detectedType,
		Embedding:   embedding,
	}, cleanup, true
}
