package usecase

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	presignedContractTTL      = 15 * time.Minute
	maxContractNumberLen      = 100
	maxContractNotesLen       = 2000
	defaultExpiringWithinDays = 30
	maxExpiringWithinDays     = 365
)

type EmployeeContractUsecase struct {
	repo         domain.EmployeeContractRepository
	employeeRepo domain.EmployeeRepository
	storage      domain.StorageService
	audit        domain.AuditService
	wibLoc       *time.Location
}

var _ domain.EmployeeContractUsecase = (*EmployeeContractUsecase)(nil)

func NewEmployeeContractUsecase(
	repo domain.EmployeeContractRepository,
	employeeRepo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
) *EmployeeContractUsecase {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &EmployeeContractUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		storage:      storage,
		audit:        audit,
		wibLoc:       loc,
	}
}

func (u *EmployeeContractUsecase) ListMyContracts(ctx context.Context) ([]domain.EmployeeContract, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	emp, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	items, err := u.repo.ListByEmployee(ctx, companyID, emp.ID)
	if err != nil {
		return nil, err
	}
	u.enrichContracts(ctx, items)
	return items, nil
}

func (u *EmployeeContractUsecase) ListEmployeeContracts(ctx context.Context, employeeID uuid.UUID) ([]domain.EmployeeContract, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}

	items, err := u.repo.ListByEmployee(ctx, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	u.enrichContracts(ctx, items)
	return items, nil
}

func (u *EmployeeContractUsecase) ListExpiringContracts(ctx context.Context, withinDays int) ([]domain.EmployeeContract, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}
	if claims.Role != domain.RoleHC {
		return nil, domain.ErrEmployeeContractForbidden
	}

	if withinDays <= 0 {
		withinDays = defaultExpiringWithinDays
	} else if withinDays > maxExpiringWithinDays {
		withinDays = maxExpiringWithinDays
	}

	todayWIB := u.todayWIB()
	maxEndDate := todayWIB.AddDate(0, 0, withinDays)

	items, err := u.repo.ListExpiring(ctx, companyID, maxEndDate)
	if err != nil {
		return nil, err
	}
	u.enrichContracts(ctx, items)
	return items, nil
}

func (u *EmployeeContractUsecase) CreateEmployeeContract(
	ctx context.Context,
	employeeID uuid.UUID,
	input domain.UpsertEmployeeContractInput,
) (*domain.EmployeeContract, error) {
	companyID, claims, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}

	parsed, err := validateEmployeeContractInput(input, domain.ContractStatusActive)
	if err != nil {
		return nil, err
	}

	var uploadedKey *string
	if input.FileContent != nil {
		key, uploadErr := u.uploadContractPDF(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
		if uploadErr != nil {
			return nil, uploadErr
		}
		uploadedKey = &key
	}

	created, err := u.repo.Create(ctx, &domain.EmployeeContract{
		CompanyID:      companyID,
		EmployeeID:     employeeID,
		ContractType:   parsed.contractType,
		ContractNumber: parsed.contractNumber,
		StartDate:      parsed.startDate,
		EndDate:        parsed.endDate,
		Status:         parsed.status,
		DocumentKey:    uploadedKey,
		Notes:          parsed.notes,
		CreatedBy:      &claims.UserID,
	})
	if err != nil {
		if uploadedKey != nil && u.storage != nil {
			_ = u.storage.Delete(ctx, *uploadedKey)
		}
		return nil, err
	}

	u.enrichContract(ctx, created)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "CREATE_EMPLOYEE_CONTRACT", "employee_contracts", created.ID, map[string]any{
			"employee_id":     employeeID,
			"contract_type":   created.ContractType,
			"contract_number": created.ContractNumber,
			"status":          created.Status,
			"has_document":    created.DocumentKey != nil,
		})
	}

	return created, nil
}

func (u *EmployeeContractUsecase) UpdateEmployeeContract(
	ctx context.Context,
	employeeID, contractID uuid.UUID,
	input domain.UpsertEmployeeContractInput,
) (*domain.EmployeeContract, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if contractID == uuid.Nil {
		return nil, domain.ErrEmployeeContractNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, contractID)
	if err != nil {
		return nil, err
	}

	parsed, err := validateEmployeeContractInput(input, existing.Status)
	if err != nil {
		return nil, err
	}

	documentKey := existing.DocumentKey
	var newlyUploadedKey *string
	if input.FileContent != nil {
		key, uploadErr := u.uploadContractPDF(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
		if uploadErr != nil {
			return nil, uploadErr
		}
		newlyUploadedKey = &key
		documentKey = newlyUploadedKey
	}

	updated, err := u.repo.Update(ctx, &domain.EmployeeContract{
		ID:             existing.ID,
		CompanyID:      companyID,
		EmployeeID:     employeeID,
		ContractType:   parsed.contractType,
		ContractNumber: parsed.contractNumber,
		StartDate:      parsed.startDate,
		EndDate:        parsed.endDate,
		Status:         parsed.status,
		DocumentKey:    documentKey,
		Notes:          parsed.notes,
	})
	if err != nil {
		if newlyUploadedKey != nil && u.storage != nil {
			_ = u.storage.Delete(ctx, *newlyUploadedKey)
		}
		return nil, err
	}

	if newlyUploadedKey != nil && existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	u.enrichContract(ctx, updated)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPDATE_EMPLOYEE_CONTRACT", "employee_contracts", updated.ID, map[string]any{
			"employee_id":     employeeID,
			"contract_type":   updated.ContractType,
			"contract_number": updated.ContractNumber,
			"status":          updated.Status,
			"has_document":    updated.DocumentKey != nil,
		})
	}

	return updated, nil
}

func (u *EmployeeContractUsecase) UploadContractDocument(
	ctx context.Context,
	employeeID, contractID uuid.UUID,
	input domain.UploadContractDocumentInput,
) (*domain.EmployeeContract, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if contractID == uuid.Nil {
		return nil, domain.ErrEmployeeContractNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, contractID)
	if err != nil {
		return nil, err
	}

	key, err := u.uploadContractPDF(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.UpdateDocumentKey(ctx, companyID, employeeID, contractID, &key)
	if err != nil {
		if u.storage != nil {
			_ = u.storage.Delete(ctx, key)
		}
		return nil, err
	}

	if existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	u.enrichContract(ctx, updated)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPLOAD_EMPLOYEE_CONTRACT_DOCUMENT", "employee_contracts", updated.ID, map[string]any{
			"employee_id":     employeeID,
			"contract_number": updated.ContractNumber,
		})
	}

	return updated, nil
}

func (u *EmployeeContractUsecase) DeleteContractDocument(
	ctx context.Context,
	employeeID, contractID uuid.UUID,
) (*domain.EmployeeContract, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if contractID == uuid.Nil {
		return nil, domain.ErrEmployeeContractNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, contractID)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.UpdateDocumentKey(ctx, companyID, employeeID, contractID, nil)
	if err != nil {
		return nil, err
	}

	if existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	u.enrichContract(ctx, updated)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_EMPLOYEE_CONTRACT_DOCUMENT", "employee_contracts", updated.ID, map[string]any{
			"employee_id":     employeeID,
			"contract_number": updated.ContractNumber,
		})
	}

	return updated, nil
}

func (u *EmployeeContractUsecase) DeleteEmployeeContract(ctx context.Context, employeeID, contractID uuid.UUID) error {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return err
	}
	if contractID == uuid.Nil {
		return domain.ErrEmployeeContractNotFound
	}

	deleted, err := u.repo.Delete(ctx, companyID, employeeID, contractID)
	if err != nil {
		return err
	}

	if deleted.DocumentKey != nil && strings.TrimSpace(*deleted.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *deleted.DocumentKey)
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_EMPLOYEE_CONTRACT", "employee_contracts", deleted.ID, map[string]any{
			"employee_id":     employeeID,
			"contract_type":   deleted.ContractType,
			"contract_number": deleted.ContractNumber,
		})
	}

	return nil
}

func requireTenantClaims(ctx context.Context) (uuid.UUID, *domain.AuthClaims, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims == nil || claims.UserID == uuid.Nil {
		return uuid.Nil, nil, domain.ErrUserNotFound
	}
	return companyID, claims, nil
}

func (u *EmployeeContractUsecase) authorizeHCAndEmployee(ctx context.Context, employeeID uuid.UUID) (uuid.UUID, *domain.AuthClaims, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	if claims.Role != domain.RoleHC {
		return uuid.Nil, nil, domain.ErrEmployeeContractForbidden
	}
	if employeeID == uuid.Nil {
		return uuid.Nil, nil, domain.ErrEmployeeNotFound
	}
	if _, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false); err != nil {
		return uuid.Nil, nil, err
	}
	return companyID, claims, nil
}

func (u *EmployeeContractUsecase) uploadContractPDF(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	fileContent any,
	contentType string,
	fileSize int64,
) (string, error) {
	reader, ok := fileContent.(interface{ Read([]byte) (int, error) })
	if !ok || reader == nil {
		return "", domain.ErrFileEmpty
	}
	if err := domain.ValidateFileUpload(contentType, fileSize, domain.AllowedPDFTypes, domain.MaxEmployeeContractBytes); err != nil {
		return "", err
	}
	if u.storage == nil {
		return "", domain.ErrStorageUnavailable
	}

	folder := fmt.Sprintf("%s/%s", domain.FolderEmployeeContract, employeeID.String())
	key := u.storage.BuildObjectKey(companyID, folder, "pdf")
	uploadedKey, err := u.storage.Upload(ctx, key, reader, "application/pdf", fileSize)
	if err != nil {
		return "", fmt.Errorf("upload contract pdf: %w", err)
	}
	return uploadedKey, nil
}

type validatedContractInput struct {
	contractType   string
	contractNumber string
	startDate      string
	endDate        *string
	status         string
	notes          *string
}

func validateEmployeeContractInput(input domain.UpsertEmployeeContractInput, defaultStatus string) (*validatedContractInput, error) {
	fields := make(map[string]string)

	contractType := strings.ToUpper(strings.TrimSpace(input.ContractType))
	if contractType == "" {
		fields["contract_type"] = "required"
	} else if !domain.IsValidContractType(contractType) {
		fields["contract_type"] = "must be one of PKWT, PKWTT, PROBATION, INTERNSHIP"
	}

	contractNumber := strings.TrimSpace(input.ContractNumber)
	if contractNumber == "" {
		fields["contract_number"] = "required"
	} else if utf8.RuneCountInString(contractNumber) > maxContractNumberLen {
		fields["contract_number"] = fmt.Sprintf("must be at most %d characters", maxContractNumberLen)
	}

	startDateRaw := strings.TrimSpace(input.StartDate)
	var startParsed time.Time
	if startDateRaw == "" {
		fields["start_date"] = "required"
	} else {
		var err error
		startParsed, err = time.Parse("2006-01-02", startDateRaw)
		if err != nil {
			fields["start_date"] = "must be a valid YYYY-MM-DD date"
		}
	}

	var endDatePtr *string
	if input.EndDate != nil {
		trimmedEnd := strings.TrimSpace(*input.EndDate)
		if trimmedEnd != "" {
			endParsed, err := time.Parse("2006-01-02", trimmedEnd)
			if err != nil {
				fields["end_date"] = "must be a valid YYYY-MM-DD date"
			} else if !startParsed.IsZero() && endParsed.Before(startParsed) {
				fields["end_date"] = "must be on or after start_date"
			} else {
				normalizedEnd := endParsed.Format("2006-01-02")
				endDatePtr = &normalizedEnd
			}
		}
	}

	if domain.ContractRequiresEndDate(contractType) && endDatePtr == nil && fields["end_date"] == "" {
		fields["end_date"] = "required for PKWT, PROBATION, and INTERNSHIP contracts"
	}

	status := strings.ToUpper(strings.TrimSpace(input.Status))
	if status == "" {
		status = defaultStatus
	}
	if !domain.IsValidContractStatus(status) {
		fields["status"] = "must be one of ACTIVE, EXPIRED, RENEWED, TERMINATED"
	}

	var notesPtr *string
	if input.Notes != nil {
		trimmedNotes := strings.TrimSpace(*input.Notes)
		if trimmedNotes != "" {
			if utf8.RuneCountInString(trimmedNotes) > maxContractNotesLen {
				fields["notes"] = fmt.Sprintf("must be at most %d characters", maxContractNotesLen)
			} else {
				notesPtr = &trimmedNotes
			}
		}
	}

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	return &validatedContractInput{
		contractType:   contractType,
		contractNumber: contractNumber,
		startDate:      startParsed.Format("2006-01-02"),
		endDate:        endDatePtr,
		status:         status,
		notes:          notesPtr,
	}, nil
}

func (u *EmployeeContractUsecase) enrichContracts(ctx context.Context, items []domain.EmployeeContract) {
	for i := range items {
		u.enrichContract(ctx, &items[i])
	}
}

func (u *EmployeeContractUsecase) enrichContract(ctx context.Context, contract *domain.EmployeeContract) {
	if contract == nil {
		return
	}
	if contract.DocumentKey != nil && u.storage != nil {
		key := strings.TrimSpace(*contract.DocumentKey)
		if key != "" {
			if presigned, err := u.storage.GetPresignedURL(ctx, key, presignedContractTTL); err == nil && presigned != "" {
				contract.DocumentURL = &presigned
			}
		}
	}
	if contract.EndDate != nil && strings.TrimSpace(*contract.EndDate) != "" {
		if endParsed, err := time.ParseInLocation("2006-01-02", *contract.EndDate, u.wibLoc); err == nil {
			days := int(endParsed.Sub(u.todayWIB()).Hours() / 24)
			contract.DaysRemaining = &days
		}
	}
}

func (u *EmployeeContractUsecase) todayWIB() time.Time {
	now := time.Now().In(u.wibLoc)
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, u.wibLoc)
}
