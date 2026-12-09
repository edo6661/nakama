package usecase

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

const (
	recruitmentTimezone    = "Asia/Jakarta"
	presignedRecruitmentTTL = 15 * time.Minute
	maxManpowerHeadcount   = 100
)

type RecruitmentUsecase struct {
	repo         domain.RecruitmentRepository
	employeeRepo domain.EmployeeRepository
	companyRepo  domain.CompanyRepository
	storage      domain.StorageService
	audit        domain.AuditService
	notifier     domain.NotificationService
	pdfGen       *OfferingPDFGenerator
	cvParser     domain.CVParserService
	wibLoc       *time.Location
}

var _ domain.RecruitmentUsecase = (*RecruitmentUsecase)(nil)

func NewRecruitmentUsecase(
	repo domain.RecruitmentRepository,
	employeeRepo domain.EmployeeRepository,
	companyRepo domain.CompanyRepository,
	storage domain.StorageService,
	audit domain.AuditService,
	notifier domain.NotificationService,
	pdfGen *OfferingPDFGenerator,
	cvParser domain.CVParserService,
) *RecruitmentUsecase {
	loc, err := time.LoadLocation(recruitmentTimezone)
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	if pdfGen == nil {
		pdfGen = NewOfferingPDFGenerator()
	}
	return &RecruitmentUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		companyRepo:  companyRepo,
		storage:      storage,
		audit:        audit,
		notifier:     notifier,
		pdfGen:       pdfGen,
		cvParser:     cvParser,
		wibLoc:       loc,
	}
}

func (u *RecruitmentUsecase) GetPublicCareers(ctx context.Context, companyCode string) (*domain.PublicCareersResponse, error) {
	code := strings.TrimSpace(companyCode)
	if code == "" {
		return nil, domain.ErrCompanyNotFound
	}

	company, err := u.repo.GetCompanyByCode(ctx, code)
	if err != nil {
		return nil, err
	}

	vacancies, err := u.repo.ListPublicVacancies(ctx, company.ID)
	if err != nil {
		return nil, err
	}

	logoURL := company.LogoURL
	if logoURL != nil && strings.TrimSpace(*logoURL) != "" && u.storage != nil &&
		!strings.HasPrefix(strings.ToLower(*logoURL), "http://") &&
		!strings.HasPrefix(strings.ToLower(*logoURL), "https://") {
		if presigned, presignErr := u.storage.GetPresignedURL(ctx, *logoURL, presignedRecruitmentTTL); presignErr == nil && presigned != "" {
			logoURL = &presigned
		}
	}

	return &domain.PublicCareersResponse{
		Company: domain.PublicCompanyProfile{
			Name:       company.Name,
			Code:       company.Code,
			LogoURL:    logoURL,
			BrandColor: company.BrandColor,
		},
		Vacancies: vacancies,
	}, nil
}

func (u *RecruitmentUsecase) VerifyPublicCareersOpen(ctx context.Context, companyCode string) error {
	code := strings.TrimSpace(companyCode)
	if code == "" {
		return domain.ErrCompanyNotFound
	}

	company, err := u.repo.GetCompanyByCode(ctx, code)
	if err != nil {
		return err
	}

	vacancies, err := u.repo.ListPublicVacancies(ctx, company.ID)
	if err != nil {
		return err
	}
	for _, v := range vacancies {
		if v.RemainingQuota > 0 {
			return nil
		}
	}
	return domain.ErrVacancyNotAvailable
}

func (u *RecruitmentUsecase) ParsePublicCV(
	ctx context.Context,
	companyCode string,
	input domain.CVParseInput,
) (*domain.CVExtractResult, error) {
	if err := u.VerifyPublicCareersOpen(ctx, companyCode); err != nil {
		return nil, err
	}

	if err := domain.ValidateFileUpload(
		input.ContentType,
		int64(len(input.FileBytes)),
		domain.AllowedResumeTypes,
		domain.MaxResumeBytes,
	); err != nil {
		return nil, err
	}

	if u.cvParser == nil {
		return nil, fmt.Errorf("cv parser not configured")
	}
	return u.cvParser.ExtractCV(ctx, input.FileBytes, input.ContentType, input.Lang)
}

func (u *RecruitmentUsecase) ApplyPublicJob(
	ctx context.Context,
	companyCode string,
	input domain.ApplyPublicJobInput,
) (*domain.Applicant, error) {
	code := strings.TrimSpace(companyCode)
	if code == "" {
		return nil, domain.ErrCompanyNotFound
	}

	company, err := u.repo.GetCompanyByCode(ctx, code)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	if input.ManpowerRequestID == uuid.Nil {
		fields["manpower_request_id"] = "required"
	}
	fullName := validateRequiredName(input.FullName, "full_name", 150, fields)
	email := validateEmail(input.Email, "email", fields)
	phone := validateRequiredName(input.Phone, "phone", 30, fields)
	notes := validateOptionalString(input.Notes, "notes", 1000, fields)
	profile := validateApplicantProfile(input, fields)

	if input.FileContent == nil || input.FileSize <= 0 {
		fields["resume"] = "resume file (PDF or DOCX) is required"
	} else {
		if u.storage == nil {
			return nil, domain.ErrStorageUnavailable
		}
		if err := domain.ValidateFileUpload(
			input.ContentType,
			input.FileSize,
			domain.AllowedResumeTypes,
			domain.MaxResumeBytes,
		); err != nil {
			fields["resume"] = err.Error()
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	vacancy, err := u.repo.GetPublishedVacancyByID(ctx, company.ID, input.ManpowerRequestID)
	if err != nil {
		return nil, err
	}
	if vacancy.RemainingQuota <= 0 {
		return nil, domain.ErrManpowerQuotaFull
	}

	ext := resumeExtFromContentType(input.ContentType)
	key := u.storage.BuildObjectKey(company.ID, domain.FolderResume, ext)
	uploadedKey, uploadErr := u.storage.Upload(ctx, key, input.FileContent, input.ContentType, input.FileSize)
	if uploadErr != nil {
		return nil, fmt.Errorf("upload applicant resume: %w", uploadErr)
	}

	manpowerID := vacancy.ID
	created, err := u.repo.CreateApplicant(ctx, &domain.Applicant{
		CompanyID:         company.ID,
		ManpowerRequestID: &manpowerID,
		FullName:          fullName,
		Email:             email,
		Phone:             phone,
		ResumeURL:         uploadedKey,
		Stage:             domain.StageApplied,
		Notes:             notes,
		Profile:           profile,
	})
	if err != nil {
		_ = u.storage.Delete(ctx, uploadedKey)
		return nil, err
	}

	if u.notifier != nil {
		link := "/recruitment/pipeline"
		_ = u.notifier.NotifyRole(
			ctx,
			company.ID,
			domain.RoleHC,
			nil,
			"New Job Applicant",
			fmt.Sprintf("%s applied for %s.", created.FullName, vacancy.JobTitle),
			domain.NotificationTypeNewApplicant,
			&link,
		)
	}

	return created, nil
}

func (u *RecruitmentUsecase) ListManpowerRequests(
	ctx context.Context,
	filter domain.ManpowerRequestFilter,
) ([]domain.ManpowerRequest, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	status := strings.ToUpper(strings.TrimSpace(filter.Status))
	if status != "" {
		switch status {
		case domain.ManpowerStatusPending, domain.ManpowerStatusApproved, domain.ManpowerStatusRejected:
		default:
			return nil, validationErr(map[string]string{"status": "must be PENDING, APPROVED, or REJECTED"})
		}
	}

	items, err := u.repo.ListManpowerRequests(ctx, companyID, domain.ManpowerRequestFilter{Status: status})
	if err != nil {
		return nil, err
	}

	// policy is per company, so read it once for the whole list
	policy, err := u.repo.GetManpowerApprovalPolicy(ctx, companyID)
	if err != nil {
		return nil, err
	}

	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		if !errors.Is(err, domain.ErrEmployeeNotFound) {
			return nil, err
		}
		me = nil
	}

	isHC := claims.Role == domain.RoleHC
	if !isHC && me == nil {
		return []domain.ManpowerRequest{}, nil
	}

	visible := make([]domain.ManpowerRequest, 0, len(items))
	for _, item := range items {
		// non-hc employees/managers only see requests they submitted or must review as direct manager
		if !isHC {
			isRequester := item.RequestedBy == me.ID
			isDirectManager := item.RequesterManagerID != nil && *item.RequesterManagerID == me.ID
			if !isRequester && !isDirectManager {
				continue
			}
		}
		item.ApprovalPolicy = policy
		item.CanReview = item.Status == domain.ManpowerStatusPending &&
			checkManpowerReviewPermission(policy, isHC, me, &item) == nil
		visible = append(visible, item)
	}
	return visible, nil
}

// checkManpowerReviewPermission is the single reviewer rule shared by list (can_review) and review action.
func checkManpowerReviewPermission(policy string, isHC bool, me *domain.EmployeeDetail, mr *domain.ManpowerRequest) error {
	if me != nil && mr.RequestedBy == me.ID {
		return domain.ErrManpowerSelfReview
	}

	if policy == domain.ManpowerPolicyHC {
		if !isHC {
			return domain.ErrManpowerNotAllowed
		}
		return nil
	}

	// DIRECT_MANAGER allows requester's direct manager or HC
	isDirectManager := me != nil && mr.RequesterManagerID != nil && *mr.RequesterManagerID == me.ID
	if !isHC && !isDirectManager {
		return domain.ErrManpowerNotAllowed
	}
	return nil
}

func (u *RecruitmentUsecase) CreateManpowerRequest(
	ctx context.Context,
	input domain.CreateManpowerRequestInput,
) (*domain.ManpowerRequest, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}
	if me.Status != domain.EmployeeStatusActive {
		return nil, domain.ErrEmployeeInactive
	}

	fields := make(map[string]string)
	if input.PositionID == uuid.Nil {
		fields["position_id"] = "required"
	}
	if input.Headcount < 1 || input.Headcount > maxManpowerHeadcount {
		fields["headcount"] = fmt.Sprintf("must be between 1 and %d", maxManpowerHeadcount)
	}
	reason := strings.TrimSpace(input.Reason)
	if reason == "" {
		fields["reason"] = "required"
	} else if utf8.RuneCountInString(reason) > 1000 {
		fields["reason"] = "must be at most 1000 characters"
	}
	jobTitle := validateOptionalString(input.JobTitle, "job_title", 150, fields)
	jobDesc := validateOptionalString(input.JobDescription, "job_description", 5000, fields)

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	posExists, err := u.repo.PositionExistsInCompany(ctx, companyID, input.PositionID)
	if err != nil {
		return nil, err
	}
	if !posExists {
		return nil, domain.ErrPositionNotFound
	}

	created, err := u.repo.CreateManpowerRequest(ctx, &domain.ManpowerRequest{
		CompanyID:      companyID,
		RequestedBy:    me.ID,
		PositionID:     input.PositionID,
		Headcount:      input.Headcount,
		Reason:         reason,
		JobTitle:       jobTitle,
		JobDescription: jobDesc,
		Status:         domain.ManpowerStatusPending,
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_MANPOWER_REQUEST", "manpower_requests", created.ID, map[string]any{
		"position_id": created.PositionID.String(),
		"headcount":   created.Headcount,
	})

	policy, policyErr := u.repo.GetManpowerApprovalPolicy(ctx, companyID)
	if policyErr != nil {
		policy = domain.ManpowerPolicyDirectManager
	}
	created.ApprovalPolicy = policy

	notifTitle := "New Manpower Request"
	notifMsg := fmt.Sprintf("%s requested %d headcount for %s.", me.FullName, created.Headcount, created.PositionName)
	if policy == domain.ManpowerPolicyHC {
		if u.notifier != nil {
			link := "/recruitment/manpower"
			_ = u.notifier.NotifyRole(ctx, companyID, domain.RoleHC, &me.UserID, notifTitle, notifMsg, domain.NotificationTypeManpowerSubmitted, &link)
		}
	} else {
		notifySupervisorOrHC(ctx, u.notifier, u.employeeRepo, companyID, me, notifTitle, notifMsg, domain.NotificationTypeManpowerSubmitted, "/recruitment/manpower")
	}

	return created, nil
}

func (u *RecruitmentUsecase) ReviewManpowerRequest(
	ctx context.Context,
	requestID uuid.UUID,
	input domain.ReviewManpowerRequestInput,
) (*domain.ManpowerRequest, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrManpowerRequestNotFound
	}

	decision := strings.ToUpper(strings.TrimSpace(input.Decision))
	if decision != domain.ManpowerStatusApproved && decision != domain.ManpowerStatusRejected {
		return nil, validationErr(map[string]string{"decision": "must be APPROVED or REJECTED"})
	}

	// input validation runs before state checks so errors stay deterministic
	reviewNote, noteFields := normalizeReviewNote(decision == domain.ManpowerStatusRejected, input.ReviewNote)
	if noteFields != nil {
		return nil, validationErr(noteFields)
	}

	mr, err := u.repo.GetManpowerRequestByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if mr.Status != domain.ManpowerStatusPending {
		return nil, domain.ErrManpowerAlreadyReviewed
	}

	policy, err := u.repo.GetManpowerApprovalPolicy(ctx, companyID)
	if err != nil {
		return nil, err
	}

	me, empErr := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if empErr != nil && !errors.Is(empErr, domain.ErrEmployeeNotFound) {
		return nil, empErr
	}
	if err := checkManpowerReviewPermission(policy, claims.Role == domain.RoleHC, me, mr); err != nil {
		return nil, err
	}

	var approverEmployeeID uuid.UUID
	if me != nil {
		approverEmployeeID = me.ID
	}

	reviewed, err := u.repo.ReviewManpowerRequest(ctx, companyID, requestID, approverEmployeeID, decision, reviewNote)
	if err != nil {
		return nil, err
	}

	reviewed.ApprovalPolicy = policy

	u.recordAudit(ctx, "REVIEW_MANPOWER_REQUEST", "manpower_requests", reviewed.ID, map[string]any{
		"decision":    reviewed.Status,
		"policy":      policy,
		"review_note": reviewed.ReviewNote,
	})

	statusTitle := "Rejected"
	statusWord := "rejected"
	if reviewed.Status == domain.ManpowerStatusApproved {
		statusTitle = "Approved"
		statusWord = "approved"
	}
	notifyEmployeeByID(
		ctx,
		u.notifier,
		u.employeeRepo,
		companyID,
		reviewed.RequestedBy,
		"Manpower Request "+statusTitle,
		fmt.Sprintf("Your manpower request for %s (%d headcount) has been %s.%s", reviewed.PositionName, reviewed.Headcount, statusWord, reviewNoteForNotification(reviewed.ReviewNote)),
		domain.NotificationTypeManpowerSubmitted,
		"/recruitment/manpower",
	)

	return reviewed, nil
}

func (u *RecruitmentUsecase) PublishManpowerRequest(
	ctx context.Context,
	requestID uuid.UUID,
	input domain.PublishManpowerRequestInput,
) (*domain.ManpowerRequest, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrManpowerRequestNotFound
	}

	fields := make(map[string]string)
	jobTitle := validateOptionalString(input.JobTitle, "job_title", 150, fields)
	jobDesc := validateOptionalString(input.JobDescription, "job_description", 5000, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	mr, err := u.repo.GetManpowerRequestByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if mr.Status != domain.ManpowerStatusApproved {
		return nil, domain.ErrManpowerNotApproved
	}

	updated, err := u.repo.UpdateManpowerPublish(ctx, companyID, requestID, input.IsPublished, jobTitle, jobDesc)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "PUBLISH_MANPOWER_REQUEST", "manpower_requests", updated.ID, map[string]any{
		"is_published": updated.IsPublished,
	})
	return updated, nil
}

func (u *RecruitmentUsecase) ListApplicants(
	ctx context.Context,
	filter domain.ApplicantFilter,
) (*domain.ApplicantListResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	stage := strings.ToUpper(strings.TrimSpace(filter.Stage))
	if stage != "" && !domain.IsValidApplicantStage(stage) {
		return nil, validationErr(map[string]string{
			"stage": "must be APPLIED, SCREENING, INTERVIEW, OFFERING, HIRED, or REJECTED",
		})
	}

	converted := strings.ToLower(strings.TrimSpace(filter.Converted))
	if converted == "" {
		converted = domain.ApplicantConvertedRecent
	} else if converted != domain.ApplicantConvertedRecent && converted != domain.ApplicantConvertedAll {
		return nil, validationErr(map[string]string{
			"converted": "must be recent or all",
		})
	}

	search := strings.TrimSpace(filter.Search)
	// non-empty search forces all so older onboarded candidates stay findable
	if search != "" {
		converted = domain.ApplicantConvertedAll
	}

	return u.repo.ListApplicants(ctx, companyID, domain.ApplicantFilter{
		ManpowerRequestID: filter.ManpowerRequestID,
		Stage:             stage,
		Search:            search,
		Converted:         converted,
	})
}

func (u *RecruitmentUsecase) GetApplicantResumeURL(ctx context.Context, applicantID uuid.UUID) (*domain.ApplicantFileURL, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if applicantID == uuid.Nil {
		return nil, domain.ErrApplicantNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	applicant, err := u.repo.GetApplicantByID(ctx, companyID, applicantID)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(applicant.ResumeURL) == "" {
		return nil, domain.ErrApplicantResumeMissing
	}

	url, err := u.storage.GetPresignedURL(ctx, applicant.ResumeURL, presignedRecruitmentTTL)
	if err != nil {
		return nil, fmt.Errorf("presign applicant resume: %w", err)
	}

	return &domain.ApplicantFileURL{
		URL:       url,
		ExpiresIn: int64(presignedRecruitmentTTL.Seconds()),
	}, nil
}

func (u *RecruitmentUsecase) GetApplicantOfferingLetterURL(ctx context.Context, applicantID uuid.UUID) (*domain.ApplicantFileURL, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if applicantID == uuid.Nil {
		return nil, domain.ErrApplicantNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	applicant, err := u.repo.GetApplicantByID(ctx, companyID, applicantID)
	if err != nil {
		return nil, err
	}
	if applicant.OfferingLetterURL == nil || strings.TrimSpace(*applicant.OfferingLetterURL) == "" {
		return nil, domain.ErrApplicantOfferingMissing
	}

	url, err := u.storage.GetPresignedURL(ctx, *applicant.OfferingLetterURL, presignedRecruitmentTTL)
	if err != nil {
		return nil, fmt.Errorf("presign applicant offering letter: %w", err)
	}

	return &domain.ApplicantFileURL{
		URL:       url,
		ExpiresIn: int64(presignedRecruitmentTTL.Seconds()),
	}, nil
}

func (u *RecruitmentUsecase) UpdateApplicantStage(
	ctx context.Context,
	applicantID uuid.UUID,
	input domain.UpdateApplicantStageInput,
) (*domain.Applicant, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if applicantID == uuid.Nil {
		return nil, domain.ErrApplicantNotFound
	}

	fields := make(map[string]string)
	stage := strings.ToUpper(strings.TrimSpace(input.Stage))
	if !domain.IsValidApplicantStage(stage) {
		fields["stage"] = "must be APPLIED, SCREENING, INTERVIEW, OFFERING, HIRED, or REJECTED"
	}
	notes := validateOptionalString(input.Notes, "notes", 2000, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	existing, err := u.repo.GetApplicantByID(ctx, companyID, applicantID)
	if err != nil {
		return nil, err
	}
	if existing.ConvertedEmployeeID != nil && *existing.ConvertedEmployeeID != uuid.Nil {
		return nil, domain.ErrApplicantAlreadyConverted
	}
	if !domain.CanTransitionApplicantStage(existing.Stage, stage) {
		return nil, domain.ErrInvalidStageTransition
	}

	updated, err := u.repo.UpdateApplicantStage(ctx, companyID, applicantID, stage, notes)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_APPLICANT_STAGE", "applicants", updated.ID, map[string]any{
		"from_stage": existing.Stage,
		"to_stage":   updated.Stage,
	})
	return updated, nil
}

func (u *RecruitmentUsecase) GenerateOfferingLetter(
	ctx context.Context,
	applicantID uuid.UUID,
	input domain.GenerateOfferingInput,
) (*domain.GenerateOfferingResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if applicantID == uuid.Nil {
		return nil, domain.ErrApplicantNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	applicant, err := u.repo.GetApplicantByID(ctx, companyID, applicantID)
	if err != nil {
		return nil, err
	}
	if applicant.ConvertedEmployeeID != nil && *applicant.ConvertedEmployeeID != uuid.Nil {
		return nil, domain.ErrApplicantAlreadyConverted
	}
	if applicant.Stage == domain.StageRejected {
		return nil, domain.ErrApplicantRejectedForOffering
	}

	fields := make(map[string]string)
	positionTitle := strings.TrimSpace(input.PositionTitle)
	if positionTitle == "" {
		if applicant.JobTitle != nil && strings.TrimSpace(*applicant.JobTitle) != "" {
			positionTitle = strings.TrimSpace(*applicant.JobTitle)
		} else if applicant.PositionName != nil && strings.TrimSpace(*applicant.PositionName) != "" {
			positionTitle = strings.TrimSpace(*applicant.PositionName)
		} else {
			fields["position_title"] = "required"
		}
	} else if utf8.RuneCountInString(positionTitle) > 150 {
		fields["position_title"] = "must be at most 150 characters"
	}

	startDate := strings.TrimSpace(input.StartDate)
	if startDate == "" {
		fields["start_date"] = "required"
	} else if !isValidYYYYMMDD(startDate) {
		fields["start_date"] = "must use YYYY-MM-DD format"
	}

	confirmationDeadline := strings.TrimSpace(input.ConfirmationDeadline)
	if confirmationDeadline == "" {
		confirmationDeadline = u.nowWIB().AddDate(0, 0, 7).Format("2006-01-02")
	} else if !isValidYYYYMMDD(confirmationDeadline) {
		fields["confirmation_deadline"] = "must use YYYY-MM-DD format"
	}

	if math.IsNaN(input.BasicSalary) || math.IsInf(input.BasicSalary, 0) || input.BasicSalary <= 0 {
		fields["basic_salary"] = "must be greater than 0"
	}
	if math.IsNaN(input.FixedAllowance) || math.IsInf(input.FixedAllowance, 0) || input.FixedAllowance < 0 {
		fields["fixed_allowance"] = "must be 0 or greater"
	}
	notes := validateOptionalString(input.Notes, "notes", 2000, fields)

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	company, err := u.companyRepo.GetCompanyByID(ctx, companyID)
	if err != nil {
		return nil, err
	}

	issuedAt := u.nowWIB()
	verificationCode := generateVerificationCode()
	logoBytes, logoType := fetchPDFLogo(ctx, u.storage, company.LogoURL)
	pdfBytes, err := u.pdfGen.Generate(OfferingLetterData{
		CompanyName:          company.Name,
		CompanyCode:          company.Code,
		CompanyLogoBytes:     logoBytes,
		CompanyLogoType:      logoType,
		CompanyAddress:       company.Address,
		CompanyTaxID:         company.TaxID,
		SignatoryName:        company.SignatoryName,
		SignatoryTitle:       company.SignatoryTitle,
		BrandColor:           company.BrandColor,
		ApplicantName:        applicant.FullName,
		ApplicantEmail:       applicant.Email,
		PositionTitle:        positionTitle,
		StartDate:            startDate,
		BasicSalary:          input.BasicSalary,
		FixedAllowance:       input.FixedAllowance,
		ConfirmationDeadline: confirmationDeadline,
		Notes:                notes,
		IssuedAt:             issuedAt,
		VerificationCode:     &verificationCode,
	})
	if err != nil {
		return nil, fmt.Errorf("generate offering letter pdf: %w", err)
	}

	key := u.storage.BuildObjectKey(companyID, domain.FolderOfferingLetter, "pdf")
	uploadedKey, err := u.storage.Upload(ctx, key, bytes.NewReader(pdfBytes), "application/pdf", int64(len(pdfBytes)))
	if err != nil {
		return nil, fmt.Errorf("upload offering letter pdf: %w", err)
	}

	promote := domain.CanAdvanceStageToOffering(applicant.Stage)
	updated, err := u.repo.SaveOfferingLetter(ctx, companyID, applicantID, domain.SaveOfferingLetterInput{
		OfferingKey:          uploadedKey,
		VerificationCode:     verificationCode,
		PositionTitle:        positionTitle,
		BasicSalary:          input.BasicSalary,
		FixedAllowance:       input.FixedAllowance,
		StartDate:            startDate,
		ConfirmationDeadline: confirmationDeadline,
		Notes:                notes,
		GeneratedAt:          issuedAt,
		PromoteToOffering:    promote,
	})
	if err != nil {
		_ = u.storage.Delete(ctx, uploadedKey)
		return nil, err
	}

	presignedURL, err := u.storage.GetPresignedURL(ctx, uploadedKey, presignedRecruitmentTTL)
	if err != nil {
		return nil, fmt.Errorf("presign offering letter pdf: %w", err)
	}

	u.recordAudit(ctx, "GENERATE_OFFERING_LETTER", "applicants", updated.ID, map[string]any{
		"position_title":        positionTitle,
		"start_date":            startDate,
		"basic_salary":          input.BasicSalary,
		"fixed_allowance":       input.FixedAllowance,
		"confirmation_deadline": confirmationDeadline,
		"stage":                 updated.Stage,
	})

	return &domain.GenerateOfferingResult{
		Applicant:         updated,
		OfferingLetterURL: presignedURL,
		ExpiresIn:         int64(presignedRecruitmentTTL.Seconds()),
	}, nil
}

func (u *RecruitmentUsecase) ConvertToEmployee(
	ctx context.Context,
	applicantID uuid.UUID,
	input domain.ConvertToEmployeeInput,
) (*domain.ConvertToEmployeeResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if applicantID == uuid.Nil {
		return nil, domain.ErrApplicantNotFound
	}

	applicant, err := u.repo.GetApplicantByID(ctx, companyID, applicantID)
	if err != nil {
		return nil, err
	}

	// omitted compensation falls back to the latest saved offering letter terms
	var basicSalary float64
	if input.BasicSalary != nil {
		basicSalary = *input.BasicSalary
	} else if applicant.Offer != nil {
		basicSalary = applicant.Offer.BasicSalary
	}

	var fixedAllowance float64
	if input.FixedAllowance != nil {
		fixedAllowance = *input.FixedAllowance
	} else if applicant.Offer != nil {
		fixedAllowance = applicant.Offer.FixedAllowance
	}

	fields := make(map[string]string)
	nik := validateRequiredName(input.NIK, "nik", 50, fields)

	var email string
	if strings.TrimSpace(input.Email) != "" {
		email = validateEmail(input.Email, "email", fields)
	}

	joinDate := strings.TrimSpace(input.JoinDate)
	if joinDate == "" {
		fields["join_date"] = "required"
	} else if !isValidYYYYMMDD(joinDate) {
		fields["join_date"] = "must use YYYY-MM-DD format"
	}

	empStatus := strings.ToUpper(strings.TrimSpace(input.EmploymentStatus))
	if empStatus == "" {
		empStatus = domain.EmploymentStatusPermanent
	} else {
		switch empStatus {
		case domain.EmploymentStatusPermanent,
			domain.EmploymentStatusContract,
			domain.EmploymentStatusProbation,
			domain.EmploymentStatusIntern:
		default:
			fields["employment_status"] = "must be PERMANENT, CONTRACT, PROBATION, or INTERN"
		}
	}

	if input.BranchID == uuid.Nil {
		fields["branch_id"] = "required"
	}
	if input.DepartmentID == uuid.Nil {
		fields["department_id"] = "required"
	}
	if input.PositionID == uuid.Nil {
		fields["position_id"] = "required"
	}
	if input.ShiftID == uuid.Nil {
		fields["shift_id"] = "required"
	}

	if math.IsNaN(basicSalary) || math.IsInf(basicSalary, 0) || basicSalary <= 0 {
		fields["basic_salary"] = "must be greater than 0"
	}
	if math.IsNaN(fixedAllowance) || math.IsInf(fixedAllowance, 0) || fixedAllowance < 0 {
		fields["fixed_allowance"] = "must be 0 or greater"
	}

	ptkp := strings.ToUpper(strings.TrimSpace(input.PtkpStatus))
	if ptkp == "" {
		ptkp = "TK/0"
	} else if !domain.IsValidPTKPStatus(ptkp) {
		fields["ptkp_status"] = "must be one of TK/0, TK/1, TK/2, TK/3, K/0, K/1, K/2, K/3"
	}

	if input.InitialPassword == "" {
		fields["initial_password"] = "required"
	} else if len(input.InitialPassword) < minAdminPasswordLen {
		fields["initial_password"] = fmt.Sprintf("must be at least %d characters", minAdminPasswordLen)
	} else if len([]byte(input.InitialPassword)) > maxBcryptPasswordLen {
		fields["initial_password"] = fmt.Sprintf("must be at most %d bytes", maxBcryptPasswordLen)
	}

	var reportsToID *uuid.UUID
	if input.ReportsToID != nil && *input.ReportsToID != uuid.Nil {
		rid := *input.ReportsToID
		reportsToID = &rid
	}

	if input.BranchID != uuid.Nil && input.DepartmentID != uuid.Nil && input.PositionID != uuid.Nil && input.ShiftID != uuid.Nil {
		relFields, relErr := u.employeeRepo.ValidateRelations(ctx, companyID, input.BranchID, input.DepartmentID, input.PositionID, input.ShiftID, reportsToID)
		if relErr != nil {
			return nil, relErr
		}
		for k, v := range relFields {
			if _, exists := fields[k]; !exists {
				fields[k] = v
			}
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(input.InitialPassword), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("hash initial employee password: %w", err)
	}

	cleaned := domain.ConvertToEmployeeInput{
		NIK:              nik,
		Email:            email,
		BranchID:         input.BranchID,
		DepartmentID:     input.DepartmentID,
		PositionID:       input.PositionID,
		ShiftID:          input.ShiftID,
		ReportsToID:      reportsToID,
		JoinDate:         joinDate,
		EmploymentStatus: empStatus,
		BasicSalary:      &basicSalary,
		FixedAllowance:   &fixedAllowance,
		PtkpStatus:       ptkp,
	}

	periodYear := u.nowWIB().Year()
	updatedApplicant, newEmployeeID, accountCreated, err := u.repo.ConvertApplicantToEmployeeTx(
		ctx,
		companyID,
		applicantID,
		cleaned,
		string(hashed),
		periodYear,
	)
	if err != nil {
		return nil, err
	}

	empDetail, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, newEmployeeID, true)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CONVERT_APPLICANT_TO_EMPLOYEE", "applicants", updatedApplicant.ID, map[string]any{
		"employee_id":     newEmployeeID.String(),
		"nik":             empDetail.NIK,
		"account_created": accountCreated,
	})

	return &domain.ConvertToEmployeeResult{
		Applicant:      updatedApplicant,
		Employee:       empDetail,
		AccountCreated: accountCreated,
	}, nil
}

func (u *RecruitmentUsecase) nowWIB() time.Time {
	return time.Now().In(u.wibLoc)
}

func (u *RecruitmentUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}

func isValidYYYYMMDD(raw string) bool {
	if len(raw) != 10 {
		return false
	}
	_, err := time.Parse("2006-01-02", raw)
	return err == nil
}

func resumeExtFromContentType(contentType string) string {
	switch strings.ToLower(strings.TrimSpace(strings.Split(contentType, ";")[0])) {
	case "application/pdf":
		return "pdf"
	case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
		return "docx"
	default:
		return "bin"
	}
}
