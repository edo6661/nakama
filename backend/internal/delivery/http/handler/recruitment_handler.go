package handler

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/middleware"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
	airepo "github.com/nakama-hris/backend/internal/repository/ai"
)

type RecruitmentHandler struct {
	recruitmentUsecase domain.RecruitmentUsecase
	aiBudget           *middleware.DailyTokenBudget
	aiUsage            *middleware.AIUsageTracker
	aiTimeout          time.Duration
}

func NewRecruitmentHandler(
	recruitmentUsecase domain.RecruitmentUsecase,
	aiBudget *middleware.DailyTokenBudget,
	aiUsage *middleware.AIUsageTracker,
	aiTimeout time.Duration,
) *RecruitmentHandler {
	if aiTimeout <= 0 {
		aiTimeout = 30 * time.Second
	}
	return &RecruitmentHandler{
		recruitmentUsecase: recruitmentUsecase,
		aiBudget:           aiBudget,
		aiUsage:            aiUsage,
		aiTimeout:          aiTimeout,
	}
}

type createManpowerRequestBody struct {
	PositionID     string  `json:"position_id"`
	Headcount      *int    `json:"headcount"`
	Reason         string  `json:"reason"`
	JobTitle       *string `json:"job_title"`
	JobDescription *string `json:"job_description"`
}

type reviewManpowerRequestBody struct {
	Decision   string  `json:"decision"`
	ReviewNote *string `json:"review_note"`
}

type publishManpowerRequestBody struct {
	IsPublished    *bool   `json:"is_published"`
	JobTitle       *string `json:"job_title"`
	JobDescription *string `json:"job_description"`
}

type updateApplicantStageBody struct {
	Stage string  `json:"stage"`
	Notes *string `json:"notes"`
}

type generateOfferingBody struct {
	PositionTitle        string   `json:"position_title"`
	StartDate            string   `json:"start_date"`
	BasicSalary          *float64 `json:"basic_salary"`
	FixedAllowance       *float64 `json:"fixed_allowance"`
	ConfirmationDeadline string   `json:"confirmation_deadline"`
	Notes                *string  `json:"notes"`
}

type convertToEmployeeBody struct {
	NIK              string   `json:"nik"`
	Email            string   `json:"email"`
	BranchID         string   `json:"branch_id"`
	DepartmentID     string   `json:"department_id"`
	PositionID       string   `json:"position_id"`
	ShiftID          string   `json:"shift_id"`
	ReportsToID      *string  `json:"reports_to_id"`
	JoinDate         string   `json:"join_date"`
	EmploymentStatus string   `json:"employment_status"`
	BasicSalary      *float64 `json:"basic_salary"`
	FixedAllowance   *float64 `json:"fixed_allowance"`
	PtkpStatus       string   `json:"ptkp_status"`
	InitialPassword  string   `json:"initial_password"`
}

// --- Public Careers Endpoints ---

func (h *RecruitmentHandler) GetPublicCareers(w http.ResponseWriter, r *http.Request) {
	companyCode := strings.TrimSpace(chi.URLParam(r, "companyCode"))
	res, err := h.recruitmentUsecase.GetPublicCareers(r.Context(), companyCode)
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Public careers fetched", res)
}

func (h *RecruitmentHandler) ApplyPublicJob(w http.ResponseWriter, r *http.Request) {
	companyCode := strings.TrimSpace(chi.URLParam(r, "companyCode"))
	input, cleanup, ok := parsePublicApplyMultipart(w, r)
	if !ok {
		return
	}
	defer cleanup()

	created, err := h.recruitmentUsecase.ApplyPublicJob(r.Context(), companyCode, input)
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Application submitted successfully", created)
}

func (h *RecruitmentHandler) ParsePublicCV(w http.ResponseWriter, r *http.Request) {
	companyCode := strings.TrimSpace(chi.URLParam(r, "companyCode"))
	if err := h.recruitmentUsecase.VerifyPublicCareersOpen(r.Context(), companyCode); err != nil {
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "NOT_FOUND")
		h.handleRecruitmentError(w, err)
		return
	}

	const maxRequestBytes = domain.MaxResumeBytes + (1 << 20)
	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		if middleware.IsBodyTooLargeError(err) {
			h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "AI_INPUT_TOO_LARGE")
			response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded CV exceeds 5MB limit", &response.ErrorDetail{
				Code: "AI_INPUT_TOO_LARGE",
			})
			return
		}
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "INVALID_REQUEST")
		response.Error(w, http.StatusBadRequest, "Invalid multipart form data", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}
	defer func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}()

	file, header, fileErr := openMultipartResumeFile(r, "cv", "resume")
	if fileErr != nil {
		msg := "invalid CV upload"
		if errors.Is(fileErr, http.ErrMissingFile) {
			msg = "CV file (PDF or DOCX) is required"
		}
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "VALIDATION_ERROR")
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"cv": msg},
		})
		return
	}
	defer func() { _ = file.Close() }()

	if header.Size > domain.MaxResumeBytes {
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "AI_INPUT_TOO_LARGE")
		response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded CV exceeds 5MB limit", &response.ErrorDetail{
			Code: "AI_INPUT_TOO_LARGE",
		})
		return
	}

	// read in memory up to 5MB + 1 byte without trusting header.Size or storing the file
	fileBytes, readErr := io.ReadAll(io.LimitReader(file, domain.MaxResumeBytes+1))
	if readErr != nil {
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "INVALID_FILE_UPLOAD")
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded CV", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return
	}
	if len(fileBytes) == 0 {
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "INVALID_FILE_UPLOAD")
		response.Error(w, http.StatusBadRequest, domain.ErrFileEmpty.Error(), &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return
	}
	if len(fileBytes) > domain.MaxResumeBytes {
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "AI_INPUT_TOO_LARGE")
		response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded CV exceeds 5MB limit", &response.ErrorDetail{
			Code: "AI_INPUT_TOO_LARGE",
		})
		return
	}

	head := fileBytes[:min(512, len(fileBytes))]
	detectedType := detectResumeContentType(head, header)
	if err := domain.ValidateFileUpload(detectedType, int64(len(fileBytes)), domain.AllowedResumeTypes, domain.MaxResumeBytes); err != nil {
		if errors.Is(err, domain.ErrUnsupportedFileType) {
			h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "INVALID_FILE_UPLOAD")
			response.Error(w, http.StatusUnsupportedMediaType, "Only PDF and DOCX files up to 5MB are supported", &response.ErrorDetail{
				Code: "INVALID_FILE_UPLOAD",
			})
			return
		}
		if errors.Is(err, domain.ErrFileTooLarge) {
			h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "AI_INPUT_TOO_LARGE")
			response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded CV exceeds 5MB limit", &response.ErrorDetail{
				Code: "AI_INPUT_TOO_LARGE",
			})
			return
		}
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, "INVALID_FILE_UPLOAD")
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return
	}

	lang := strings.TrimSpace(r.FormValue("lang"))
	if lang == "" {
		lang = strings.TrimSpace(r.URL.Query().Get("lang"))
	}

	ctx, cancel := context.WithTimeout(r.Context(), h.aiTimeout)
	defer cancel()

	res, err := h.recruitmentUsecase.ParsePublicCV(ctx, companyCode, domain.CVParseInput{
		FileBytes:   fileBytes,
		ContentType: detectedType,
		Lang:        lang,
	})
	if err != nil {
		h.aiUsage.RecordError(middleware.AIFeatureCVAutofill, 0, cvErrorCode(err))
		h.handleCVParseError(w, err)
		return
	}

	if h.aiBudget != nil {
		h.aiBudget.Consume(res.Usage.TotalTokens)
	}
	h.aiUsage.RecordSuccess(middleware.AIFeatureCVAutofill, res.Usage.TotalTokens, false)
	response.Success(w, http.StatusOK, "CV extracted successfully", res.Profile)
}

func cvErrorCode(err error) string {
	switch {
	case errors.Is(err, domain.ErrCompanyNotFound), errors.Is(err, domain.ErrVacancyNotAvailable):
		return "NOT_FOUND"
	case errors.Is(err, airepo.ErrAIInputTooLarge), errors.Is(err, domain.ErrFileTooLarge):
		return "AI_INPUT_TOO_LARGE"
	case errors.Is(err, airepo.ErrAIUnsupportedMedia), errors.Is(err, airepo.ErrAIInvalidFileUpload),
		errors.Is(err, domain.ErrUnsupportedFileType), errors.Is(err, domain.ErrFileEmpty):
		return "INVALID_FILE_UPLOAD"
	case errors.Is(err, airepo.ErrAIBadOutput):
		return "AI_BAD_OUTPUT"
	default:
		return "AI_UNAVAILABLE"
	}
}

func (h *RecruitmentHandler) handleCVParseError(w http.ResponseWriter, err error) {
	var apiErr *airepo.APIError
	switch {
	case errors.Is(err, domain.ErrCompanyNotFound), errors.Is(err, domain.ErrVacancyNotAvailable):
		h.handleRecruitmentError(w, err)
	case errors.Is(err, airepo.ErrAIInputTooLarge):
		msg := "Uploaded CV exceeds maximum allowed size or page limit"
		if errors.As(err, &apiErr) && strings.TrimSpace(apiErr.Message) != "" {
			msg = apiErr.Message
		}
		status := http.StatusRequestEntityTooLarge
		if errors.As(err, &apiErr) && apiErr.StatusCode == http.StatusUnprocessableEntity {
			status = http.StatusUnprocessableEntity
		}
		response.Error(w, status, msg, &response.ErrorDetail{
			Code: "AI_INPUT_TOO_LARGE",
		})
	case errors.Is(err, airepo.ErrAIUnsupportedMedia), errors.Is(err, domain.ErrUnsupportedFileType):
		response.Error(w, http.StatusUnsupportedMediaType, "Only PDF and DOCX files up to 5MB are supported", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
	case errors.Is(err, airepo.ErrAIInvalidFileUpload):
		msg := "Uploaded CV file is invalid or unsupported"
		if errors.As(err, &apiErr) && strings.TrimSpace(apiErr.Message) != "" {
			msg = apiErr.Message
		}
		response.Error(w, http.StatusUnprocessableEntity, msg, &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
	case errors.Is(err, airepo.ErrAIBadOutput):
		response.Error(w, http.StatusUnprocessableEntity, "Unable to extract structured data from this CV", &response.ErrorDetail{
			Code: "AI_BAD_OUTPUT",
		})
	case errors.Is(err, domain.ErrFileEmpty), errors.Is(err, domain.ErrFileTooLarge):
		h.handleRecruitmentError(w, err)
	default:
		response.Error(w, http.StatusServiceUnavailable, "AI service is currently unavailable", &response.ErrorDetail{
			Code: "AI_UNAVAILABLE",
		})
	}
}

// --- Manpower Requests ---

func (h *RecruitmentHandler) ListManpowerRequests(w http.ResponseWriter, r *http.Request) {
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	items, err := h.recruitmentUsecase.ListManpowerRequests(r.Context(), domain.ManpowerRequestFilter{
		Status: status,
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Manpower requests fetched", items)
}

func (h *RecruitmentHandler) CreateManpowerRequest(w http.ResponseWriter, r *http.Request) {
	var req createManpowerRequestBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)
	posID := parseUUIDFieldIntoMap(req.PositionID, "position_id", true, fields)
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	headcount := 1
	if req.Headcount != nil {
		headcount = *req.Headcount
	}

	created, err := h.recruitmentUsecase.CreateManpowerRequest(r.Context(), domain.CreateManpowerRequestInput{
		PositionID:     posID,
		Headcount:      headcount,
		Reason:         req.Reason,
		JobTitle:       req.JobTitle,
		JobDescription: req.JobDescription,
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Manpower request submitted", created)
}

func (h *RecruitmentHandler) ReviewManpowerRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req reviewManpowerRequestBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	reviewed, err := h.recruitmentUsecase.ReviewManpowerRequest(r.Context(), id, domain.ReviewManpowerRequestInput{
		Decision:   req.Decision,
		ReviewNote: req.ReviewNote,
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Manpower request reviewed", reviewed)
}

func (h *RecruitmentHandler) PublishManpowerRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req publishManpowerRequestBody
	if !decodeJSONBody(w, r, &req) {
		return
	}
	if req.IsPublished == nil {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: map[string]string{"is_published": "required"},
		})
		return
	}

	updated, err := h.recruitmentUsecase.PublishManpowerRequest(r.Context(), id, domain.PublishManpowerRequestInput{
		IsPublished:    *req.IsPublished,
		JobTitle:       req.JobTitle,
		JobDescription: req.JobDescription,
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Manpower request publication updated", updated)
}

// --- Applicants Pipeline, Offering & Auto-Onboarding ---

func (h *RecruitmentHandler) ListApplicants(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	fields := make(map[string]string)

	var manpowerID *uuid.UUID
	if rawMR := strings.TrimSpace(q.Get("manpower_request_id")); rawMR != "" {
		parsed, err := uuid.Parse(rawMR)
		if err != nil || parsed == uuid.Nil {
			fields["manpower_request_id"] = "must be a valid UUID"
		} else {
			manpowerID = &parsed
		}
	}
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	res, err := h.recruitmentUsecase.ListApplicants(r.Context(), domain.ApplicantFilter{
		ManpowerRequestID: manpowerID,
		Stage:             strings.TrimSpace(q.Get("stage")),
		Search:            strings.TrimSpace(q.Get("search")),
		Converted:         strings.TrimSpace(q.Get("converted")),
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Applicants fetched", res)
}

func (h *RecruitmentHandler) GetApplicantResumeURL(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	res, err := h.recruitmentUsecase.GetApplicantResumeURL(r.Context(), id)
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Applicant resume URL generated", res)
}

func (h *RecruitmentHandler) GetApplicantOfferingLetterURL(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	res, err := h.recruitmentUsecase.GetApplicantOfferingLetterURL(r.Context(), id)
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Offering letter URL generated", res)
}

func (h *RecruitmentHandler) UpdateApplicantStage(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req updateApplicantStageBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	updated, err := h.recruitmentUsecase.UpdateApplicantStage(r.Context(), id, domain.UpdateApplicantStageInput{
		Stage: req.Stage,
		Notes: req.Notes,
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Applicant stage updated", updated)
}

func (h *RecruitmentHandler) GenerateOfferingLetter(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req generateOfferingBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)
	if req.BasicSalary == nil {
		fields["basic_salary"] = "required"
	}
	var fixedAllowance float64
	if req.FixedAllowance != nil {
		fixedAllowance = *req.FixedAllowance
	}
	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	res, err := h.recruitmentUsecase.GenerateOfferingLetter(r.Context(), id, domain.GenerateOfferingInput{
		PositionTitle:        req.PositionTitle,
		StartDate:            req.StartDate,
		BasicSalary:          *req.BasicSalary,
		FixedAllowance:       fixedAllowance,
		ConfirmationDeadline: req.ConfirmationDeadline,
		Notes:                req.Notes,
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Offering letter generated", res)
}

func (h *RecruitmentHandler) ConvertToEmployee(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req convertToEmployeeBody
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)
	branchID := parseUUIDFieldIntoMap(req.BranchID, "branch_id", true, fields)
	departmentID := parseUUIDFieldIntoMap(req.DepartmentID, "department_id", true, fields)
	positionID := parseUUIDFieldIntoMap(req.PositionID, "position_id", true, fields)
	shiftID := parseUUIDFieldIntoMap(req.ShiftID, "shift_id", true, fields)

	var reportsToID *uuid.UUID
	if req.ReportsToID != nil && strings.TrimSpace(*req.ReportsToID) != "" {
		parsed := parseUUIDFieldIntoMap(*req.ReportsToID, "reports_to_id", false, fields)
		if parsed != uuid.Nil {
			reportsToID = &parsed
		}
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	res, err := h.recruitmentUsecase.ConvertToEmployee(r.Context(), id, domain.ConvertToEmployeeInput{
		NIK:              req.NIK,
		Email:            req.Email,
		BranchID:         branchID,
		DepartmentID:     departmentID,
		PositionID:       positionID,
		ShiftID:          shiftID,
		ReportsToID:      reportsToID,
		JoinDate:         req.JoinDate,
		EmploymentStatus: req.EmploymentStatus,
		BasicSalary:      req.BasicSalary,
		FixedAllowance:   req.FixedAllowance,
		PtkpStatus:       req.PtkpStatus,
		InitialPassword:  req.InitialPassword,
	})
	if err != nil {
		h.handleRecruitmentError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Applicant converted to active employee", res)
}

func (h *RecruitmentHandler) handleRecruitmentError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrCompanyAccessDenied), errors.Is(err, domain.ErrManpowerNotAllowed):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_ROLE",
		})
	case errors.Is(err, domain.ErrManpowerSelfReview):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "SELF_REVIEW_FORBIDDEN",
		})
	case errors.Is(err, domain.ErrEmployeeInactive):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "EMPLOYEE_INACTIVE",
		})
	case errors.Is(err, domain.ErrUserNotFound),
		errors.Is(err, domain.ErrEmployeeNotFound),
		errors.Is(err, domain.ErrCompanyNotFound),
		errors.Is(err, domain.ErrPositionNotFound),
		errors.Is(err, domain.ErrManpowerRequestNotFound),
		errors.Is(err, domain.ErrVacancyNotAvailable),
		errors.Is(err, domain.ErrApplicantNotFound),
		errors.Is(err, domain.ErrApplicantResumeMissing),
		errors.Is(err, domain.ErrApplicantOfferingMissing):
		response.Error(w, http.StatusNotFound, err.Error(), &response.ErrorDetail{
			Code: "NOT_FOUND",
		})
	case errors.Is(err, domain.ErrManpowerAlreadyReviewed),
		errors.Is(err, domain.ErrManpowerNotApproved),
		errors.Is(err, domain.ErrManpowerQuotaFull):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "MANPOWER_STATUS_CONFLICT",
		})
	case errors.Is(err, domain.ErrInvalidStageTransition):
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code:   "INVALID_STAGE_TRANSITION",
			Fields: map[string]string{"stage": err.Error()},
		})
	case errors.Is(err, domain.ErrApplicantNotHired),
		errors.Is(err, domain.ErrApplicantAlreadyConverted),
		errors.Is(err, domain.ErrApplicantRejectedForOffering):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "APPLICANT_CONVERSION_CONFLICT",
		})
	case errors.Is(err, domain.ErrEmployeeNIKConflict):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "NIK_CONFLICT",
		})
	case errors.Is(err, domain.ErrEmployeeUserConflict), errors.Is(err, domain.ErrUserEmailConflict):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "EMPLOYEE_USER_CONFLICT",
		})
	case errors.Is(err, domain.ErrConflict), errors.Is(err, domain.ErrInUse):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "CONFLICT",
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

func parsePublicApplyMultipart(w http.ResponseWriter, r *http.Request) (domain.ApplyPublicJobInput, func(), bool) {
	const maxRequestBytes = domain.MaxResumeBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid multipart form data or resume exceeds 5MB limit", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return domain.ApplyPublicJobInput{}, func() {}, false
	}

	cleanup := func() {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}

	fields := make(map[string]string)
	manpowerRequestID := parseUUIDFieldIntoMap(r.FormValue("manpower_request_id"), "manpower_request_id", true, fields)
	fullName := r.FormValue("full_name")
	email := r.FormValue("email")
	phone := r.FormValue("phone")
	notes := optionalFormValue(r, "notes")
	headline := optionalFormValue(r, "headline")
	location := optionalFormValue(r, "location")
	linkedInURL := optionalFormValue(r, "linkedin_url")
	gitHubURL := optionalFormValue(r, "github_url")
	portfolioURL := optionalFormValue(r, "portfolio_url")
	yearsExpRaw := optionalFormValue(r, "years_experience")
	skillsRaw := optionalFormValue(r, "skills")
	summary := optionalFormValue(r, "summary")
	educationRaw := optionalFormValue(r, "education")
	experienceRaw := optionalFormValue(r, "experience")
	profileSource := optionalFormValue(r, "profile_source")

	file, header, fileErr := openMultipartResumeFile(r, "resume", "cv")
	if fileErr != nil {
		cleanup()
		msg := "invalid resume upload"
		if errors.Is(fileErr, http.ErrMissingFile) {
			msg = "resume file (PDF or DOCX) is required"
		}
		fields["resume"] = msg
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.ApplyPublicJobInput{}, func() {}, false
	}

	fullCleanup := func() {
		_ = file.Close()
		cleanup()
	}

	if len(fields) > 0 {
		fullCleanup()
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.ApplyPublicJobInput{}, func() {}, false
	}

	detectedType, readErr := sniffAndDetectResumeContentType(file, header)
	if readErr != nil {
		fullCleanup()
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded resume", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return domain.ApplyPublicJobInput{}, func() {}, false
	}

	return domain.ApplyPublicJobInput{
		ManpowerRequestID:  manpowerRequestID,
		FullName:           fullName,
		Email:              email,
		Phone:              phone,
		Notes:              notes,
		Headline:           headline,
		Location:           location,
		LinkedInURL:        linkedInURL,
		GitHubURL:          gitHubURL,
		PortfolioURL:       portfolioURL,
		YearsExperienceRaw: yearsExpRaw,
		SkillsRaw:          skillsRaw,
		Summary:            summary,
		EducationRaw:       educationRaw,
		ExperienceRaw:      experienceRaw,
		ProfileSource:      profileSource,
		FileContent:        file,
		FileSize:           header.Size,
		ContentType:        detectedType,
		OriginalFilename:   header.Filename,
	}, fullCleanup, true
}

func optionalFormValue(r *http.Request, name string) *string {
	raw := r.FormValue(name)
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	val := raw
	return &val
}
