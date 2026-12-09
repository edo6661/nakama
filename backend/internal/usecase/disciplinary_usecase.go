package usecase

import (
	"context"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	presignedDisciplinaryTTL  = 15 * time.Minute
	maxDisciplinaryReasonLen  = 2000
	disciplinaryDateFormatISO = "2006-01-02"
)

type DisciplinaryUsecase struct {
	repo         domain.DisciplinaryRepository
	employeeRepo domain.EmployeeRepository
	storage      domain.StorageService
	audit        domain.AuditService
	notification domain.NotificationService
}

var _ domain.DisciplinaryUsecase = (*DisciplinaryUsecase)(nil)

func NewDisciplinaryUsecase(
	repo domain.DisciplinaryRepository,
	employeeRepo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
	notification domain.NotificationService,
) *DisciplinaryUsecase {
	return &DisciplinaryUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		storage:      storage,
		audit:        audit,
		notification: notification,
	}
}

func (u *DisciplinaryUsecase) ListMyDisciplinary(ctx context.Context) ([]domain.DisciplinaryRecord, error) {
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
	u.enrichRecords(ctx, items)
	return items, nil
}

func (u *DisciplinaryUsecase) ListEmployeeDisciplinary(ctx context.Context, employeeID uuid.UUID) ([]domain.DisciplinaryRecord, error) {
	companyID, _, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}

	items, err := u.repo.ListByEmployee(ctx, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	u.enrichRecords(ctx, items)
	return items, nil
}

func (u *DisciplinaryUsecase) CreateDisciplinary(
	ctx context.Context,
	employeeID uuid.UUID,
	input domain.UpsertDisciplinaryInput,
) (*domain.DisciplinaryRecord, error) {
	companyID, claims, emp, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}

	parsed, err := validateDisciplinaryInput(input)
	if err != nil {
		return nil, err
	}

	var documentKey *string
	if input.FileContent != nil {
		key, uploadErr := u.uploadDisciplinaryPDF(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
		if uploadErr != nil {
			return nil, uploadErr
		}
		documentKey = &key
	}

	created, err := u.repo.Create(ctx, &domain.DisciplinaryRecord{
		CompanyID:   companyID,
		EmployeeID:  employeeID,
		Level:       parsed.Level,
		IssuedDate:  parsed.IssuedDate,
		ValidUntil:  parsed.ValidUntil,
		Reason:      parsed.Reason,
		DocumentKey: documentKey,
		IssuedBy:    &claims.UserID,
	})
	if err != nil {
		if documentKey != nil && u.storage != nil {
			_ = u.storage.Delete(ctx, *documentKey)
		}
		return nil, err
	}

	u.presignRecordURL(ctx, created)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "CREATE_DISCIPLINARY_RECORD", "disciplinary_records", created.ID, map[string]any{
			"employee_id": employeeID,
			"level":       created.Level,
			"issued_date": created.IssuedDate,
			"valid_until": created.ValidUntil,
		})
	}

	// best-effort in-app notification so warning letter creation never fails if notifications fail
	if u.notification != nil && emp.UserID != uuid.Nil {
		linkPath := "/profile?tab=disciplinary"
		_, _ = u.notification.Notify(ctx, domain.CreateNotificationInput{
			CompanyID: companyID,
			UserID:    emp.UserID,
			Title:     fmt.Sprintf("Disciplinary Record Issued (%s)", created.Level),
			Message:   fmt.Sprintf("A %s disciplinary record was issued effective %s.", created.Level, created.IssuedDate),
			Type:      domain.NotificationTypeDisciplinaryIssued,
			LinkPath:  &linkPath,
		})
	}

	return created, nil
}

func (u *DisciplinaryUsecase) UpdateDisciplinary(
	ctx context.Context,
	employeeID, recordID uuid.UUID,
	input domain.UpsertDisciplinaryInput,
) (*domain.DisciplinaryRecord, error) {
	companyID, _, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if recordID == uuid.Nil {
		return nil, domain.ErrDisciplinaryNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, recordID)
	if err != nil {
		return nil, err
	}

	parsed, err := validateDisciplinaryInput(input)
	if err != nil {
		return nil, err
	}

	nextDocKey := existing.DocumentKey
	var uploadedKey *string
	if input.FileContent != nil {
		key, uploadErr := u.uploadDisciplinaryPDF(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
		if uploadErr != nil {
			return nil, uploadErr
		}
		nextDocKey = &key
		uploadedKey = &key
	}

	updated, err := u.repo.Update(ctx, &domain.DisciplinaryRecord{
		ID:          recordID,
		CompanyID:   companyID,
		EmployeeID:  employeeID,
		Level:       parsed.Level,
		IssuedDate:  parsed.IssuedDate,
		ValidUntil:  parsed.ValidUntil,
		Reason:      parsed.Reason,
		DocumentKey: nextDocKey,
	})
	if err != nil {
		if uploadedKey != nil && u.storage != nil {
			_ = u.storage.Delete(ctx, *uploadedKey)
		}
		return nil, err
	}

	if uploadedKey != nil && existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	u.presignRecordURL(ctx, updated)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPDATE_DISCIPLINARY_RECORD", "disciplinary_records", updated.ID, map[string]any{
			"employee_id": employeeID,
			"level":       updated.Level,
			"issued_date": updated.IssuedDate,
			"valid_until": updated.ValidUntil,
		})
	}

	return updated, nil
}

func (u *DisciplinaryUsecase) UploadDisciplinaryDocument(
	ctx context.Context,
	employeeID, recordID uuid.UUID,
	input domain.UploadDisciplinaryDocumentInput,
) (*domain.DisciplinaryRecord, error) {
	companyID, _, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if recordID == uuid.Nil {
		return nil, domain.ErrDisciplinaryNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, recordID)
	if err != nil {
		return nil, err
	}

	key, err := u.uploadDisciplinaryPDF(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.UpdateDocumentKey(ctx, companyID, employeeID, recordID, &key)
	if err != nil {
		_ = u.storage.Delete(ctx, key)
		return nil, err
	}

	if existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	u.presignRecordURL(ctx, updated)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPLOAD_DISCIPLINARY_DOCUMENT", "disciplinary_records", updated.ID, map[string]any{
			"employee_id": employeeID,
			"level":       updated.Level,
		})
	}

	return updated, nil
}

func (u *DisciplinaryUsecase) DeleteDisciplinaryDocument(
	ctx context.Context,
	employeeID, recordID uuid.UUID,
) (*domain.DisciplinaryRecord, error) {
	companyID, _, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if recordID == uuid.Nil {
		return nil, domain.ErrDisciplinaryNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, recordID)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.UpdateDocumentKey(ctx, companyID, employeeID, recordID, nil)
	if err != nil {
		return nil, err
	}

	if existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_DISCIPLINARY_DOCUMENT", "disciplinary_records", updated.ID, map[string]any{
			"employee_id": employeeID,
			"level":       updated.Level,
		})
	}

	return updated, nil
}

func (u *DisciplinaryUsecase) DeleteDisciplinary(ctx context.Context, employeeID, recordID uuid.UUID) error {
	companyID, _, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return err
	}
	if recordID == uuid.Nil {
		return domain.ErrDisciplinaryNotFound
	}

	deleted, err := u.repo.Delete(ctx, companyID, employeeID, recordID)
	if err != nil {
		return err
	}

	if deleted.DocumentKey != nil && strings.TrimSpace(*deleted.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *deleted.DocumentKey)
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_DISCIPLINARY_RECORD", "disciplinary_records", deleted.ID, map[string]any{
			"employee_id": employeeID,
			"level":       deleted.Level,
			"issued_date": deleted.IssuedDate,
		})
	}

	return nil
}

func (u *DisciplinaryUsecase) authorizeHCAndEmployee(ctx context.Context, employeeID uuid.UUID) (uuid.UUID, *domain.AuthClaims, *domain.EmployeeDetail, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return uuid.Nil, nil, nil, err
	}
	if claims.Role != domain.RoleHC {
		return uuid.Nil, nil, nil, domain.ErrDisciplinaryForbidden
	}
	if employeeID == uuid.Nil {
		return uuid.Nil, nil, nil, domain.ErrEmployeeNotFound
	}

	emp, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false)
	if err != nil {
		return uuid.Nil, nil, nil, err
	}
	return companyID, claims, emp, nil
}

type validatedDisciplinary struct {
	Level      string
	IssuedDate string
	ValidUntil *string
	Reason     string
}

func validateDisciplinaryInput(input domain.UpsertDisciplinaryInput) (*validatedDisciplinary, error) {
	fields := make(map[string]string)

	level := strings.ToUpper(strings.TrimSpace(input.Level))
	if level == "" {
		fields["level"] = "required"
	} else if !domain.IsValidDisciplinaryLevel(level) {
		fields["level"] = "must be one of VERBAL, SP1, SP2, SP3"
	}

	issuedDateStr := strings.TrimSpace(input.IssuedDate)
	var issuedTime time.Time
	if issuedDateStr == "" {
		fields["issued_date"] = "required"
	} else {
		parsedTime, err := time.Parse(disciplinaryDateFormatISO, issuedDateStr)
		if err != nil {
			fields["issued_date"] = "must be in YYYY-MM-DD format"
		} else {
			issuedTime = parsedTime
		}
	}

	var validUntilPtr *string
	if input.ValidUntil != nil {
		trimmed := strings.TrimSpace(*input.ValidUntil)
		if trimmed != "" {
			validTime, err := time.Parse(disciplinaryDateFormatISO, trimmed)
			if err != nil {
				fields["valid_until"] = "must be in YYYY-MM-DD format"
			} else if !issuedTime.IsZero() && validTime.Before(issuedTime) {
				fields["valid_until"] = "must be on or after issued_date"
			} else {
				validUntilPtr = &trimmed
			}
		}
	}

	reason := strings.TrimSpace(input.Reason)
	if reason == "" {
		fields["reason"] = "required"
	} else if utf8.RuneCountInString(reason) > maxDisciplinaryReasonLen {
		fields["reason"] = fmt.Sprintf("must be at most %d characters", maxDisciplinaryReasonLen)
	}

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	return &validatedDisciplinary{
		Level:      level,
		IssuedDate: issuedDateStr,
		ValidUntil: validUntilPtr,
		Reason:     reason,
	}, nil
}

func (u *DisciplinaryUsecase) uploadDisciplinaryPDF(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	fileContent io.Reader,
	contentType string,
	fileSize int64,
) (string, error) {
	if fileContent == nil {
		return "", domain.ErrFileEmpty
	}
	if err := domain.ValidateFileUpload(contentType, fileSize, domain.AllowedPDFTypes, domain.MaxDisciplinaryDocBytes); err != nil {
		return "", err
	}
	if u.storage == nil {
		return "", domain.ErrStorageUnavailable
	}

	folder := fmt.Sprintf("%s/%s", domain.FolderDisciplinary, employeeID.String())
	key := u.storage.BuildObjectKey(companyID, folder, "pdf")
	uploadedKey, err := u.storage.Upload(ctx, key, fileContent, contentType, fileSize)
	if err != nil {
		return "", fmt.Errorf("upload disciplinary pdf: %w", err)
	}
	return uploadedKey, nil
}

func (u *DisciplinaryUsecase) enrichRecords(ctx context.Context, records []domain.DisciplinaryRecord) {
	for i := range records {
		u.presignRecordURL(ctx, &records[i])
	}
}

func (u *DisciplinaryUsecase) presignRecordURL(ctx context.Context, rec *domain.DisciplinaryRecord) {
	if rec == nil || rec.DocumentKey == nil || u.storage == nil {
		return
	}
	key := strings.TrimSpace(*rec.DocumentKey)
	if key == "" {
		return
	}
	if presigned, err := u.storage.GetPresignedURL(ctx, key, presignedDisciplinaryTTL); err == nil && presigned != "" {
		rec.DocumentURL = &presigned
	}
}
