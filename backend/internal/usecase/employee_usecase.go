package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

const presignedPhotoTTL = 15 * time.Minute

type EmployeeUsecase struct {
	repo    domain.EmployeeRepository
	storage domain.StorageService
	audit   domain.AuditService
}

var _ domain.EmployeeUsecase = (*EmployeeUsecase)(nil)

func NewEmployeeUsecase(
	repo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
) *EmployeeUsecase {
	return &EmployeeUsecase{
		repo:    repo,
		storage: storage,
		audit:   audit,
	}
}

func (u *EmployeeUsecase) GetMyProfile(ctx context.Context) (*domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	detail, err := u.repo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}
	u.resolveDetailPhotoURL(ctx, detail)
	return detail, nil
}

func (u *EmployeeUsecase) ListEmployees(ctx context.Context, filter domain.EmployeeListFilter) (*domain.EmployeeListResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	if filter.Limit <= 0 {
		filter.Limit = defaultListLimit
	} else if filter.Limit > maxListLimit {
		filter.Limit = maxListLimit
	}
	if filter.Offset < 0 {
		filter.Offset = 0
	}
	filter.Search = strings.TrimSpace(filter.Search)
	filter.Status = strings.ToUpper(strings.TrimSpace(filter.Status))

	items, total, err := u.repo.ListEmployees(ctx, companyID, filter)
	if err != nil {
		return nil, err
	}
	u.resolveListPhotoURLs(ctx, items)

	return &domain.EmployeeListResult{
		Items:  items,
		Total:  total,
		Limit:  filter.Limit,
		Offset: filter.Offset,
	}, nil
}

func (u *EmployeeUsecase) ListDirectReports(ctx context.Context) ([]domain.EmployeeListItem, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	me, err := u.repo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	items, err := u.repo.ListDirectReports(ctx, companyID, me.ID)
	if err != nil {
		return nil, err
	}
	u.resolveListPhotoURLs(ctx, items)
	return items, nil
}

func (u *EmployeeUsecase) GetEmployeeByID(ctx context.Context, employeeID uuid.UUID, includeSalary bool) (*domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if employeeID == uuid.Nil {
		return nil, domain.ErrEmployeeNotFound
	}

	// enforce strict payroll/salary confidentiality even if caller asks for salary
	if claims, ok := domain.GetAuthContext(ctx); ok && claims.Role != domain.RoleHC {
		includeSalary = false
	}

	detail, err := u.repo.GetEmployeeByID(ctx, companyID, employeeID, includeSalary)
	if err != nil {
		return nil, err
	}
	u.resolveDetailPhotoURL(ctx, detail)
	return detail, nil
}

func (u *EmployeeUsecase) CreateEmployee(ctx context.Context, input domain.CreateEmployeeInput) (*domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)

	var userID *uuid.UUID
	var cleanEmail string
	if input.UserID != nil && *input.UserID != uuid.Nil {
		uid := *input.UserID
		userID = &uid
	} else {
		cleanEmail = validateEmail(input.Email, "email", fields)
		if input.Password != "" {
			if len(input.Password) < minAdminPasswordLen {
				fields["password"] = fmt.Sprintf("must be at least %d characters", minAdminPasswordLen)
			} else if len([]byte(input.Password)) > maxBcryptPasswordLen {
				fields["password"] = fmt.Sprintf("must be at most %d bytes", maxBcryptPasswordLen)
			}
		}
	}

	nik, fullName, phone, gender, joinDate, empStatus, empRowStatus := validateEmployeeCoreFields(
		input.NIK,
		input.FullName,
		input.Phone,
		input.Gender,
		input.JoinDate,
		input.EmploymentStatus,
		input.Status,
		input.BranchID,
		input.DepartmentID,
		input.PositionID,
		input.ShiftID,
		fields,
	)

	var reportsToID *uuid.UUID
	if input.ReportsToID != nil && *input.ReportsToID != uuid.Nil {
		rid := *input.ReportsToID
		reportsToID = &rid
	}

	relFields, err := u.repo.ValidateRelations(ctx, companyID, input.BranchID, input.DepartmentID, input.PositionID, input.ShiftID, reportsToID)
	if err != nil {
		return nil, err
	}
	for k, v := range relFields {
		if _, exists := fields[k]; !exists {
			fields[k] = v
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	var passwordHash string
	if userID == nil && input.Password != "" {
		hashed, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
		if err != nil {
			return nil, fmt.Errorf("hash employee password: %w", err)
		}
		passwordHash = string(hashed)
	}

	cleaned := domain.CreateEmployeeInput{
		UserID:           userID,
		Email:            cleanEmail,
		NIK:              nik,
		FullName:         fullName,
		Phone:            phone,
		Gender:           gender,
		JoinDate:         joinDate,
		EmploymentStatus: empStatus,
		ReportsToID:      reportsToID,
		BranchID:         input.BranchID,
		DepartmentID:     input.DepartmentID,
		PositionID:       input.PositionID,
		ShiftID:          input.ShiftID,
		Status:           empRowStatus,
	}

	created, err := u.repo.CreateEmployeeWithAccount(ctx, companyID, cleaned, passwordHash)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_EMPLOYEE", "employees", created.ID, map[string]any{
		"nik":           created.NIK,
		"full_name":     created.FullName,
		"department_id": created.DepartmentID.String(),
		"position_id":   created.PositionID.String(),
		"branch_id":     created.BranchID.String(),
	})

	u.resolveDetailPhotoURL(ctx, created)
	return created, nil
}

func (u *EmployeeUsecase) UpdateEmployee(ctx context.Context, employeeID uuid.UUID, input domain.UpdateEmployeeInput) (*domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if employeeID == uuid.Nil {
		return nil, domain.ErrEmployeeNotFound
	}

	if input.ReportsToID != nil && *input.ReportsToID == employeeID {
		return nil, domain.ErrSelfManagerNotAllowed
	}

	fields := make(map[string]string)
	nik, fullName, phone, gender, joinDate, empStatus, empRowStatus := validateEmployeeCoreFields(
		input.NIK,
		input.FullName,
		input.Phone,
		input.Gender,
		input.JoinDate,
		input.EmploymentStatus,
		input.Status,
		input.BranchID,
		input.DepartmentID,
		input.PositionID,
		input.ShiftID,
		fields,
	)

	var reportsToID *uuid.UUID
	if input.ReportsToID != nil && *input.ReportsToID != uuid.Nil {
		rid := *input.ReportsToID
		reportsToID = &rid
	}

	relFields, err := u.repo.ValidateRelations(ctx, companyID, input.BranchID, input.DepartmentID, input.PositionID, input.ShiftID, reportsToID)
	if err != nil {
		return nil, err
	}
	for k, v := range relFields {
		if _, exists := fields[k]; !exists {
			fields[k] = v
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	cleaned := domain.UpdateEmployeeInput{
		NIK:              nik,
		FullName:         fullName,
		Phone:            phone,
		Gender:           gender,
		JoinDate:         joinDate,
		EmploymentStatus: empStatus,
		ReportsToID:      reportsToID,
		BranchID:         input.BranchID,
		DepartmentID:     input.DepartmentID,
		PositionID:       input.PositionID,
		ShiftID:          input.ShiftID,
		Status:           empRowStatus,
	}

	updated, err := u.repo.UpdateEmployee(ctx, companyID, employeeID, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_EMPLOYEE", "employees", updated.ID, map[string]any{
		"nik":       updated.NIK,
		"full_name": updated.FullName,
		"status":    updated.Status,
	})

	u.resolveDetailPhotoURL(ctx, updated)
	return updated, nil
}

func (u *EmployeeUsecase) DeleteEmployee(ctx context.Context, employeeID uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if employeeID == uuid.Nil {
		return domain.ErrEmployeeNotFound
	}

	// snapshot label before hard delete; the row can't be read afterwards
	var snapshotName, snapshotNIK string
	if existing, lookupErr := u.repo.GetEmployeeByID(ctx, companyID, employeeID, false); lookupErr == nil && existing != nil {
		snapshotName = existing.FullName
		snapshotNIK = existing.NIK
	}

	oldPhotoURL, err := u.repo.DeleteEmployee(ctx, companyID, employeeID)
	if err != nil {
		return err
	}

	if oldPhotoURL != nil && *oldPhotoURL != "" && u.storage != nil {
		// best-effort cleanup so failed object deletion never blocks hard delete
		_ = u.storage.Delete(ctx, *oldPhotoURL)
	}

	payload := map[string]any{"employee_id": employeeID.String()}
	if snapshotName != "" {
		payload["full_name"] = snapshotName
	}
	if snapshotNIK != "" {
		payload["nik"] = snapshotNIK
	}
	u.recordAudit(ctx, "DELETE_EMPLOYEE", "employees", employeeID, payload)
	return nil
}

func (u *EmployeeUsecase) UpsertBankTax(ctx context.Context, employeeID uuid.UUID, input domain.UpsertBankTaxInput) (*domain.EmployeeBankTax, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if employeeID == uuid.Nil {
		return nil, domain.ErrEmployeeNotFound
	}

	fields := make(map[string]string)
	ptkp := strings.ToUpper(strings.TrimSpace(input.PTKPStatus))
	if ptkp == "" {
		ptkp = "TK/0"
	} else if !domain.IsValidPTKPStatus(ptkp) {
		fields["ptkp_status"] = "must be one of TK/0, TK/1, TK/2, TK/3, K/0, K/1, K/2, K/3"
	}

	bankName := validateOptionalString(input.BankName, "bank_name", 50, fields)
	bankAccount := validateOptionalString(input.BankAccountNumber, "bank_account_number", 50, fields)
	npwp := validateOptionalString(input.NPWP, "npwp", 50, fields)
	bpjsKes := validateOptionalString(input.BPJSKesNumber, "bpjs_kes_number", 50, fields)
	bpjsTK := validateOptionalString(input.BPJSTKNumber, "bpjs_tk_number", 50, fields)

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	res, err := u.repo.UpsertBankTax(ctx, companyID, employeeID, domain.UpsertBankTaxInput{
		BankName:          bankName,
		BankAccountNumber: bankAccount,
		NPWP:              npwp,
		PTKPStatus:        ptkp,
		BPJSKesNumber:     bpjsKes,
		BPJSTKNumber:      bpjsTK,
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPSERT_EMPLOYEE_BANK_TAX", "employee_bank_tax", res.ID, map[string]any{
		"employee_id": employeeID.String(),
		"ptkp_status": res.PTKPStatus,
	})
	return res, nil
}

func (u *EmployeeUsecase) GetSalary(ctx context.Context, employeeID uuid.UUID) (*domain.EmployeeSalary, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if employeeID == uuid.Nil {
		return nil, domain.ErrEmployeeNotFound
	}
	if claims, ok := domain.GetAuthContext(ctx); ok && claims.Role != domain.RoleHC {
		return nil, domain.ErrCompanyAccessDenied
	}

	return u.repo.GetSalary(ctx, companyID, employeeID)
}

func (u *EmployeeUsecase) UpsertSalary(ctx context.Context, employeeID uuid.UUID, input domain.UpsertSalaryInput) (*domain.EmployeeSalary, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if employeeID == uuid.Nil {
		return nil, domain.ErrEmployeeNotFound
	}
	if claims, ok := domain.GetAuthContext(ctx); ok && claims.Role != domain.RoleHC {
		return nil, domain.ErrCompanyAccessDenied
	}

	fields := make(map[string]string)
	if math.IsNaN(input.BasicSalary) || math.IsInf(input.BasicSalary, 0) || input.BasicSalary < 0 {
		fields["basic_salary"] = "must be 0 or greater"
	}
	if math.IsNaN(input.FixedAllowance) || math.IsInf(input.FixedAllowance, 0) || input.FixedAllowance < 0 {
		fields["fixed_allowance"] = "must be 0 or greater"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	res, err := u.repo.UpsertSalary(ctx, companyID, employeeID, input)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPSERT_EMPLOYEE_SALARY", "employee_salaries", res.ID, map[string]any{
		"employee_id": employeeID.String(),
	})
	return res, nil
}

func (u *EmployeeUsecase) EnrollMyFace(ctx context.Context, input domain.FaceEnrollmentInput) (*domain.FaceEnrollmentResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	me, err := u.repo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	return u.enrollFace(ctx, companyID, me.ID, input)
}

func (u *EmployeeUsecase) EnrollEmployeeFace(ctx context.Context, employeeID uuid.UUID, input domain.FaceEnrollmentInput) (*domain.FaceEnrollmentResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if employeeID == uuid.Nil {
		return nil, domain.ErrEmployeeNotFound
	}

	return u.enrollFace(ctx, companyID, employeeID, input)
}

func (u *EmployeeUsecase) enrollFace(ctx context.Context, companyID, employeeID uuid.UUID, input domain.FaceEnrollmentInput) (*domain.FaceEnrollmentResult, error) {
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	fields := make(map[string]string)
	if input.FileContent == nil || input.FileSize <= 0 {
		fields["photo"] = "photo file is required"
	} else if err := domain.ValidateFileUpload(input.ContentType, input.FileSize, domain.AllowedImageTypes, domain.MaxFacePhotoBytes); err != nil {
		fields["photo"] = err.Error()
	}

	if err := domain.ValidateFaceEmbedding(input.Embedding); err != nil {
		fields["face_embedding"] = err.Error()
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	// check employee existence and capture prior key before uploading to r2
	oldPhotoKey, err := u.repo.GetFacePhotoURL(ctx, companyID, employeeID)
	if err != nil {
		return nil, err
	}

	embeddingJSON, err := json.Marshal(input.Embedding)
	if err != nil {
		return nil, fmt.Errorf("marshal face embedding: %w", err)
	}

	ext := imageExtFromContentType(input.ContentType)
	key := u.storage.BuildObjectKey(companyID, domain.FolderFaceMaster, ext)
	uploadedKey, err := u.storage.Upload(ctx, key, input.FileContent, input.ContentType, input.FileSize)
	if err != nil {
		return nil, fmt.Errorf("upload face master photo: %w", err)
	}

	if err := u.repo.UpdateFaceBiometric(ctx, companyID, employeeID, embeddingJSON, uploadedKey); err != nil {
		_ = u.storage.Delete(ctx, uploadedKey)
		return nil, err
	}

	if oldPhotoKey != nil && *oldPhotoKey != "" && *oldPhotoKey != uploadedKey {
		// best-effort deletion of replaced biometric photo
		_ = u.storage.Delete(ctx, *oldPhotoKey)
	}

	u.recordAudit(ctx, "ENROLL_FACE", "employees", employeeID, map[string]any{
		"employee_id":   employeeID.String(),
		"embedding_dim": len(input.Embedding),
	})

	resolvedURL := uploadedKey
	if presigned, err := u.storage.GetPresignedURL(ctx, uploadedKey, presignedPhotoTTL); err == nil && presigned != "" {
		resolvedURL = presigned
	}

	return &domain.FaceEnrollmentResult{
		EmployeeID:      employeeID,
		HasFaceEnrolled: true,
		FacePhotoURL:    resolvedURL,
		EmbeddingDim:    len(input.Embedding),
	}, nil
}

func (u *EmployeeUsecase) ClearMyFace(ctx context.Context) (*domain.FaceClearResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	me, err := u.repo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	return u.clearFace(ctx, companyID, me.ID)
}

func (u *EmployeeUsecase) ClearEmployeeFace(ctx context.Context, employeeID uuid.UUID) (*domain.FaceClearResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if employeeID == uuid.Nil {
		return nil, domain.ErrEmployeeNotFound
	}

	return u.clearFace(ctx, companyID, employeeID)
}

func (u *EmployeeUsecase) clearFace(ctx context.Context, companyID, employeeID uuid.UUID) (*domain.FaceClearResult, error) {
	// db first: a leaked r2 object is acceptable, a dangling key in employees is not
	oldPhotoKey, wasEnrolled, err := u.repo.ClearFaceBiometric(ctx, companyID, employeeID)
	if err != nil {
		return nil, err
	}

	if oldPhotoKey != nil && *oldPhotoKey != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *oldPhotoKey)
	}

	// idempotent repeat deletes should not spam the audit trail
	if wasEnrolled {
		u.recordAudit(ctx, "DELETE_FACE", "employees", employeeID, map[string]any{
			"employee_id": employeeID.String(),
		})
	}

	return &domain.FaceClearResult{
		EmployeeID:      employeeID,
		HasFaceEnrolled: false,
		WasEnrolled:     wasEnrolled,
	}, nil
}

func (u *EmployeeUsecase) resolveDetailPhotoURL(ctx context.Context, detail *domain.EmployeeDetail) {
	if detail == nil || detail.FacePhotoURL == nil || *detail.FacePhotoURL == "" || u.storage == nil {
		return
	}
	if presigned, err := u.storage.GetPresignedURL(ctx, *detail.FacePhotoURL, presignedPhotoTTL); err == nil && presigned != "" {
		detail.FacePhotoURL = &presigned
	}
}

func (u *EmployeeUsecase) resolveListPhotoURLs(ctx context.Context, items []domain.EmployeeListItem) {
	if u.storage == nil {
		return
	}
	for i := range items {
		if items[i].FacePhotoURL == nil || *items[i].FacePhotoURL == "" {
			continue
		}
		if presigned, err := u.storage.GetPresignedURL(ctx, *items[i].FacePhotoURL, presignedPhotoTTL); err == nil && presigned != "" {
			items[i].FacePhotoURL = &presigned
		}
	}
}

func (u *EmployeeUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}

func validateEmployeeCoreFields(
	rawNIK, rawFullName string,
	rawPhone, rawGender *string,
	rawJoinDate, rawEmpStatus, rawStatus string,
	branchID, departmentID, positionID, shiftID uuid.UUID,
	fields map[string]string,
) (nik, fullName string, phone, gender *string, joinDate, empStatus, rowStatus string) {
	nik = validateRequiredName(rawNIK, "nik", 50, fields)
	fullName = validateRequiredName(rawFullName, "full_name", 150, fields)
	phone = validateOptionalString(rawPhone, "phone", 30, fields)

	if rawGender != nil {
		g := strings.ToUpper(strings.TrimSpace(*rawGender))
		if g != "" {
			if g != "MALE" && g != "FEMALE" {
				fields["gender"] = "must be MALE or FEMALE"
			} else {
				gender = &g
			}
		}
	}

	joinDate = strings.TrimSpace(rawJoinDate)
	if joinDate == "" {
		fields["join_date"] = "required"
	} else if len(joinDate) != 10 {
		fields["join_date"] = "must use YYYY-MM-DD format"
	} else if _, err := time.Parse("2006-01-02", joinDate); err != nil {
		fields["join_date"] = "must use YYYY-MM-DD format"
	}

	empStatus = strings.ToUpper(strings.TrimSpace(rawEmpStatus))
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

	rowStatus = strings.ToUpper(strings.TrimSpace(rawStatus))
	if rowStatus == "" {
		rowStatus = domain.EmployeeStatusActive
	} else {
		switch rowStatus {
		case domain.EmployeeStatusActive,
			domain.EmployeeStatusInactive,
			domain.EmployeeStatusResigned,
			domain.EmployeeStatusTerminated:
		default:
			fields["status"] = "must be ACTIVE, INACTIVE, RESIGNED, or TERMINATED"
		}
	}

	if branchID == uuid.Nil {
		fields["branch_id"] = "required"
	}
	if departmentID == uuid.Nil {
		fields["department_id"] = "required"
	}
	if positionID == uuid.Nil {
		fields["position_id"] = "required"
	}
	if shiftID == uuid.Nil {
		fields["shift_id"] = "required"
	}

	return nik, fullName, phone, gender, joinDate, empStatus, rowStatus
}

func validateOptionalString(raw *string, field string, maxLen int, fields map[string]string) *string {
	if raw == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil
	}
	if utf8.RuneCountInString(trimmed) > maxLen {
		fields[field] = fmt.Sprintf("must be at most %d characters", maxLen)
		return nil
	}
	return &trimmed
}

func imageExtFromContentType(contentType string) string {
	base := strings.ToLower(strings.TrimSpace(strings.Split(contentType, ";")[0]))
	switch base {
	case "image/png":
		return "png"
	case "image/webp":
		return "webp"
	default:
		return "jpg"
	}
}

