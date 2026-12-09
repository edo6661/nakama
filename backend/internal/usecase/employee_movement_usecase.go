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
	presignedMovementTTL   = 15 * time.Minute
	maxMovementLabelLen    = 200
	maxMovementNotesLen    = 2000
	movementDateFormatISO  = "2006-01-02"
)

type EmployeeMovementUsecase struct {
	repo         domain.EmployeeMovementRepository
	employeeRepo domain.EmployeeRepository
	storage      domain.StorageService
	audit        domain.AuditService
}

var _ domain.EmployeeMovementUsecase = (*EmployeeMovementUsecase)(nil)

func NewEmployeeMovementUsecase(
	repo domain.EmployeeMovementRepository,
	employeeRepo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
) *EmployeeMovementUsecase {
	return &EmployeeMovementUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		storage:      storage,
		audit:        audit,
	}
}

func (u *EmployeeMovementUsecase) ListMyMovements(ctx context.Context) ([]domain.EmployeeMovement, error) {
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
	u.enrichMovements(ctx, items)
	return items, nil
}

func (u *EmployeeMovementUsecase) ListEmployeeMovements(ctx context.Context, employeeID uuid.UUID) ([]domain.EmployeeMovement, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}

	items, err := u.repo.ListByEmployee(ctx, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	u.enrichMovements(ctx, items)
	return items, nil
}

func (u *EmployeeMovementUsecase) CreateEmployeeMovement(
	ctx context.Context,
	employeeID uuid.UUID,
	input domain.UpsertEmployeeMovementInput,
) (*domain.EmployeeMovement, error) {
	companyID, claims, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}

	parsed, err := validateEmployeeMovementInput(input)
	if err != nil {
		return nil, err
	}

	var documentKey *string
	if input.FileContent != nil {
		key, uploadErr := u.uploadMovementSK(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
		if uploadErr != nil {
			return nil, uploadErr
		}
		documentKey = &key
	}

	// career movement is an audit log only; never auto-mutate employee_salaries or payroll
	created, err := u.repo.Create(ctx, &domain.EmployeeMovement{
		CompanyID:     companyID,
		EmployeeID:    employeeID,
		MovementType:  parsed.MovementType,
		EffectiveDate: parsed.EffectiveDate,
		FromLabel:     parsed.FromLabel,
		ToLabel:       parsed.ToLabel,
		Notes:         parsed.Notes,
		DocumentKey:   documentKey,
		CreatedBy:     &claims.UserID,
	})
	if err != nil {
		if documentKey != nil && u.storage != nil {
			_ = u.storage.Delete(ctx, *documentKey)
		}
		return nil, err
	}

	u.presignMovementDocument(ctx, created)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "CREATE_EMPLOYEE_MOVEMENT", "employee_movements", created.ID, map[string]any{
			"employee_id":    employeeID,
			"movement_type":  created.MovementType,
			"effective_date": created.EffectiveDate,
			"from_label":     created.FromLabel,
			"to_label":       created.ToLabel,
		})
	}

	return created, nil
}

func (u *EmployeeMovementUsecase) UpdateEmployeeMovement(
	ctx context.Context,
	employeeID, movementID uuid.UUID,
	input domain.UpsertEmployeeMovementInput,
) (*domain.EmployeeMovement, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if movementID == uuid.Nil {
		return nil, domain.ErrEmployeeMovementNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, movementID)
	if err != nil {
		return nil, err
	}

	parsed, err := validateEmployeeMovementInput(input)
	if err != nil {
		return nil, err
	}

	documentKey := existing.DocumentKey
	var oldKeyToDelete *string
	var newlyUploadedKey *string

	if input.FileContent != nil {
		key, uploadErr := u.uploadMovementSK(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
		if uploadErr != nil {
			return nil, uploadErr
		}
		newlyUploadedKey = &key
		if existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" {
			oldKeyToDelete = existing.DocumentKey
		}
		documentKey = &key
	}

	updated, err := u.repo.Update(ctx, &domain.EmployeeMovement{
		ID:            movementID,
		CompanyID:     companyID,
		EmployeeID:    employeeID,
		MovementType:  parsed.MovementType,
		EffectiveDate: parsed.EffectiveDate,
		FromLabel:     parsed.FromLabel,
		ToLabel:       parsed.ToLabel,
		Notes:         parsed.Notes,
		DocumentKey:   documentKey,
	})
	if err != nil {
		if newlyUploadedKey != nil && u.storage != nil {
			_ = u.storage.Delete(ctx, *newlyUploadedKey)
		}
		return nil, err
	}

	if oldKeyToDelete != nil && u.storage != nil {
		_ = u.storage.Delete(ctx, *oldKeyToDelete)
	}

	u.presignMovementDocument(ctx, updated)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPDATE_EMPLOYEE_MOVEMENT", "employee_movements", updated.ID, map[string]any{
			"employee_id":    employeeID,
			"movement_type":  updated.MovementType,
			"effective_date": updated.EffectiveDate,
			"from_label":     updated.FromLabel,
			"to_label":       updated.ToLabel,
		})
	}

	return updated, nil
}

func (u *EmployeeMovementUsecase) UploadMovementDocument(
	ctx context.Context,
	employeeID, movementID uuid.UUID,
	input domain.UploadMovementDocumentInput,
) (*domain.EmployeeMovement, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if movementID == uuid.Nil {
		return nil, domain.ErrEmployeeMovementNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, movementID)
	if err != nil {
		return nil, err
	}

	key, err := u.uploadMovementSK(ctx, companyID, employeeID, input.FileContent, input.ContentType, input.FileSize)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.UpdateDocumentKey(ctx, companyID, employeeID, movementID, &key)
	if err != nil {
		if u.storage != nil {
			_ = u.storage.Delete(ctx, key)
		}
		return nil, err
	}

	if existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	u.presignMovementDocument(ctx, updated)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPLOAD_MOVEMENT_DOCUMENT", "employee_movements", updated.ID, map[string]any{
			"employee_id":   employeeID,
			"movement_type": updated.MovementType,
		})
	}

	return updated, nil
}

func (u *EmployeeMovementUsecase) DeleteMovementDocument(ctx context.Context, employeeID, movementID uuid.UUID) (*domain.EmployeeMovement, error) {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if movementID == uuid.Nil {
		return nil, domain.ErrEmployeeMovementNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, employeeID, movementID)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.UpdateDocumentKey(ctx, companyID, employeeID, movementID, nil)
	if err != nil {
		return nil, err
	}

	if existing.DocumentKey != nil && strings.TrimSpace(*existing.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.DocumentKey)
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_MOVEMENT_DOCUMENT", "employee_movements", updated.ID, map[string]any{
			"employee_id":   employeeID,
			"movement_type": updated.MovementType,
		})
	}

	return updated, nil
}

func (u *EmployeeMovementUsecase) DeleteEmployeeMovement(ctx context.Context, employeeID, movementID uuid.UUID) error {
	companyID, _, err := u.authorizeHCAndEmployee(ctx, employeeID)
	if err != nil {
		return err
	}
	if movementID == uuid.Nil {
		return domain.ErrEmployeeMovementNotFound
	}

	deleted, err := u.repo.Delete(ctx, companyID, employeeID, movementID)
	if err != nil {
		return err
	}

	if deleted.DocumentKey != nil && strings.TrimSpace(*deleted.DocumentKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *deleted.DocumentKey)
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_EMPLOYEE_MOVEMENT", "employee_movements", deleted.ID, map[string]any{
			"employee_id":    employeeID,
			"movement_type":  deleted.MovementType,
			"effective_date": deleted.EffectiveDate,
		})
	}

	return nil
}

func (u *EmployeeMovementUsecase) authorizeHCAndEmployee(ctx context.Context, employeeID uuid.UUID) (uuid.UUID, *domain.AuthClaims, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	if claims.Role != domain.RoleHC {
		return uuid.Nil, nil, domain.ErrEmployeeMovementForbidden
	}
	if employeeID == uuid.Nil {
		return uuid.Nil, nil, domain.ErrEmployeeNotFound
	}
	if _, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false); err != nil {
		return uuid.Nil, nil, err
	}
	return companyID, claims, nil
}

func (u *EmployeeMovementUsecase) uploadMovementSK(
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
	if err := domain.ValidateFileUpload(contentType, fileSize, domain.AllowedEmployeeDocTypes, domain.MaxEmployeeMovementBytes); err != nil {
		return "", err
	}
	if u.storage == nil {
		return "", domain.ErrStorageUnavailable
	}

	ext := employeeDocExtForMime(contentType)
	folder := fmt.Sprintf("%s/%s", domain.FolderEmployeeMovement, employeeID.String())
	key := u.storage.BuildObjectKey(companyID, folder, ext)
	normalizedType := strings.ToLower(strings.TrimSpace(strings.Split(contentType, ";")[0]))
	uploadedKey, err := u.storage.Upload(ctx, key, reader, normalizedType, fileSize)
	if err != nil {
		return "", fmt.Errorf("upload movement document: %w", err)
	}
	return uploadedKey, nil
}

type validatedMovementInput struct {
	MovementType  string
	EffectiveDate string
	FromLabel     string
	ToLabel       string
	Notes         *string
}

func validateEmployeeMovementInput(input domain.UpsertEmployeeMovementInput) (*validatedMovementInput, error) {
	fields := make(map[string]string)

	movementType := strings.ToUpper(strings.TrimSpace(input.MovementType))
	if movementType == "" {
		fields["movement_type"] = "required"
	} else if !domain.IsValidMovementType(movementType) {
		fields["movement_type"] = "must be one of PROMOTION, MUTATION, DEMOTION, SALARY_ADJUSTMENT"
	}

	effectiveDateStr := strings.TrimSpace(input.EffectiveDate)
	if effectiveDateStr == "" {
		fields["effective_date"] = "required"
	} else if _, err := time.Parse(movementDateFormatISO, effectiveDateStr); err != nil {
		fields["effective_date"] = "must be YYYY-MM-DD"
	}

	fromLabel := strings.TrimSpace(input.FromLabel)
	if fromLabel == "" {
		fields["from_label"] = "required"
	} else if utf8.RuneCountInString(fromLabel) > maxMovementLabelLen {
		fields["from_label"] = fmt.Sprintf("must be at most %d characters", maxMovementLabelLen)
	}

	toLabel := strings.TrimSpace(input.ToLabel)
	if toLabel == "" {
		fields["to_label"] = "required"
	} else if utf8.RuneCountInString(toLabel) > maxMovementLabelLen {
		fields["to_label"] = fmt.Sprintf("must be at most %d characters", maxMovementLabelLen)
	}

	var notesPtr *string
	if input.Notes != nil {
		trimmed := strings.TrimSpace(*input.Notes)
		if trimmed != "" {
			if utf8.RuneCountInString(trimmed) > maxMovementNotesLen {
				fields["notes"] = fmt.Sprintf("must be at most %d characters", maxMovementNotesLen)
			} else {
				notesPtr = &trimmed
			}
		}
	}

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	return &validatedMovementInput{
		MovementType:  movementType,
		EffectiveDate: effectiveDateStr,
		FromLabel:     fromLabel,
		ToLabel:       toLabel,
		Notes:         notesPtr,
	}, nil
}

func (u *EmployeeMovementUsecase) enrichMovements(ctx context.Context, items []domain.EmployeeMovement) {
	for i := range items {
		u.presignMovementDocument(ctx, &items[i])
	}
}

func (u *EmployeeMovementUsecase) presignMovementDocument(ctx context.Context, m *domain.EmployeeMovement) {
	if m == nil || m.DocumentKey == nil || u.storage == nil {
		return
	}
	key := strings.TrimSpace(*m.DocumentKey)
	if key == "" {
		return
	}
	if presigned, err := u.storage.GetPresignedURL(ctx, key, presignedMovementTTL); err == nil && presigned != "" {
		m.DocumentURL = &presigned
	}
}
