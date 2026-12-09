package usecase

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	maxAssetCodeLen         = 60
	maxAssetNameLen         = 160
	maxAssetSerialNumberLen = 120
	maxAssetNotesLen        = 2000
)

type CompanyAssetUsecase struct {
	repo         domain.CompanyAssetRepository
	employeeRepo domain.EmployeeRepository
	audit        domain.AuditService
}

var _ domain.CompanyAssetUsecase = (*CompanyAssetUsecase)(nil)

func NewCompanyAssetUsecase(
	repo domain.CompanyAssetRepository,
	employeeRepo domain.EmployeeRepository,
	audit domain.AuditService,
) *CompanyAssetUsecase {
	return &CompanyAssetUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		audit:        audit,
	}
}

func (u *CompanyAssetUsecase) ListAssets(ctx context.Context, filter domain.CompanyAssetFilter) ([]domain.CompanyAsset, error) {
	companyID, _, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	if cat := strings.TrimSpace(filter.Category); cat != "" && !domain.IsValidAssetCategory(cat) {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  map[string]string{"category": "must be one of LAPTOP, PHONE, ACCESS_CARD, OTHER"},
		}
	}
	if status := strings.TrimSpace(filter.Status); status != "" && !domain.IsValidAssetStatus(status) {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  map[string]string{"status": "must be one of AVAILABLE, ASSIGNED, MAINTENANCE, RETIRED"},
		}
	}

	return u.repo.List(ctx, companyID, filter)
}

func (u *CompanyAssetUsecase) ListEmployeeAssets(ctx context.Context, employeeID uuid.UUID) ([]domain.CompanyAsset, error) {
	companyID, _, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	if _, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false); err != nil {
		return nil, err
	}

	return u.repo.ListByEmployee(ctx, companyID, employeeID)
}

func (u *CompanyAssetUsecase) ListMyAssets(ctx context.Context) ([]domain.CompanyAsset, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	emp, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	return u.repo.ListByEmployee(ctx, companyID, emp.ID)
}

func (u *CompanyAssetUsecase) CreateAsset(ctx context.Context, input domain.UpsertCompanyAssetInput) (*domain.CompanyAsset, error) {
	companyID, _, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	parsed, err := validateCompanyAssetInput(input, "")
	if err != nil {
		return nil, err
	}

	created, err := u.repo.Create(ctx, &domain.CompanyAsset{
		CompanyID:    companyID,
		AssetCode:    parsed.AssetCode,
		Name:         parsed.Name,
		Category:     parsed.Category,
		SerialNumber: parsed.SerialNumber,
		Status:       parsed.Status,
		Notes:        parsed.Notes,
	})
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "COMPANY_ASSET_CREATED", "company_asset", created.ID, map[string]any{
			"asset_code": created.AssetCode,
			"name":       created.Name,
			"category":   created.Category,
			"status":     created.Status,
		})
	}

	return created, nil
}

func (u *CompanyAssetUsecase) UpdateAsset(ctx context.Context, assetID uuid.UUID, input domain.UpsertCompanyAssetInput) (*domain.CompanyAsset, error) {
	companyID, _, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	existing, err := u.repo.GetByID(ctx, companyID, assetID)
	if err != nil {
		return nil, err
	}

	parsed, err := validateCompanyAssetInput(input, existing.Status)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.Update(ctx, &domain.CompanyAsset{
		ID:           assetID,
		CompanyID:    companyID,
		AssetCode:    parsed.AssetCode,
		Name:         parsed.Name,
		Category:     parsed.Category,
		SerialNumber: parsed.SerialNumber,
		Status:       parsed.Status,
		Notes:        parsed.Notes,
	})
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "COMPANY_ASSET_UPDATED", "company_asset", updated.ID, map[string]any{
			"asset_code": updated.AssetCode,
			"name":       updated.Name,
			"category":   updated.Category,
			"status":     updated.Status,
		})
	}

	return updated, nil
}

func (u *CompanyAssetUsecase) AssignAsset(ctx context.Context, assetID uuid.UUID, input domain.AssignCompanyAssetInput) (*domain.CompanyAsset, error) {
	companyID, _, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	if input.EmployeeID == uuid.Nil {
		fields["employee_id"] = "required"
	}
	notes, notesErr := normalizeOptionalAssetNotes(input.Notes)
	if notesErr != "" {
		fields["notes"] = notesErr
	}
	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	emp, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, input.EmployeeID, false)
	if err != nil {
		return nil, err
	}

	assigned, err := u.repo.Assign(ctx, companyID, assetID, emp.ID, notes)
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "COMPANY_ASSET_ASSIGNED", "company_asset", assigned.ID, map[string]any{
			"asset_code":    assigned.AssetCode,
			"employee_id":   emp.ID.String(),
			"employee_name": emp.FullName,
		})
	}

	return assigned, nil
}

func (u *CompanyAssetUsecase) ReturnAsset(ctx context.Context, assetID uuid.UUID, input domain.ReturnCompanyAssetInput) (*domain.CompanyAsset, error) {
	companyID, _, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	nextStatus := strings.ToUpper(strings.TrimSpace(input.Status))
	if nextStatus == "" {
		nextStatus = domain.AssetStatusAvailable
	}
	if nextStatus != domain.AssetStatusAvailable && nextStatus != domain.AssetStatusMaintenance && nextStatus != domain.AssetStatusRetired {
		fields["status"] = "must be one of AVAILABLE, MAINTENANCE, RETIRED"
	}

	notes, notesErr := normalizeOptionalAssetNotes(input.Notes)
	if notesErr != "" {
		fields["notes"] = notesErr
	}
	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	returned, err := u.repo.Return(ctx, companyID, assetID, nextStatus, notes)
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "COMPANY_ASSET_RETURNED", "company_asset", returned.ID, map[string]any{
			"asset_code": returned.AssetCode,
			"status":     returned.Status,
		})
	}

	return returned, nil
}

func (u *CompanyAssetUsecase) DeleteAsset(ctx context.Context, assetID uuid.UUID) error {
	companyID, _, err := requireTenantClaims(ctx)
	if err != nil {
		return err
	}

	existing, err := u.repo.GetByID(ctx, companyID, assetID)
	if err != nil {
		return err
	}

	if err := u.repo.Delete(ctx, companyID, assetID); err != nil {
		return err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "COMPANY_ASSET_DELETED", "company_asset", existing.ID, map[string]any{
			"asset_code": existing.AssetCode,
			"name":       existing.Name,
		})
	}

	return nil
}

type validatedCompanyAssetInput struct {
	AssetCode    string
	Name         string
	Category     string
	SerialNumber *string
	Status       string
	Notes        *string
}

func validateCompanyAssetInput(input domain.UpsertCompanyAssetInput, currentStatus string) (*validatedCompanyAssetInput, error) {
	fields := make(map[string]string)

	assetCode := strings.ToUpper(strings.TrimSpace(input.AssetCode))
	if assetCode == "" {
		fields["asset_code"] = "required"
	} else if utf8.RuneCountInString(assetCode) > maxAssetCodeLen {
		fields["asset_code"] = fmt.Sprintf("must be at most %d characters", maxAssetCodeLen)
	}

	name := strings.TrimSpace(input.Name)
	if name == "" {
		fields["name"] = "required"
	} else if utf8.RuneCountInString(name) > maxAssetNameLen {
		fields["name"] = fmt.Sprintf("must be at most %d characters", maxAssetNameLen)
	}

	category := strings.ToUpper(strings.TrimSpace(input.Category))
	if category == "" {
		fields["category"] = "required"
	} else if !domain.IsValidAssetCategory(category) {
		fields["category"] = "must be one of LAPTOP, PHONE, ACCESS_CARD, OTHER"
	}

	var serialPtr *string
	if input.SerialNumber != nil {
		trimmed := strings.TrimSpace(*input.SerialNumber)
		if trimmed != "" {
			if utf8.RuneCountInString(trimmed) > maxAssetSerialNumberLen {
				fields["serial_number"] = fmt.Sprintf("must be at most %d characters", maxAssetSerialNumberLen)
			} else {
				serialPtr = &trimmed
			}
		}
	}

	status := strings.ToUpper(strings.TrimSpace(input.Status))
	if status == "" {
		if currentStatus != "" {
			status = currentStatus
		} else {
			status = domain.AssetStatusAvailable
		}
	}

	if currentStatus == domain.AssetStatusAssigned {
		if status != domain.AssetStatusAssigned {
			fields["status"] = "assigned asset status can only be changed via return"
		}
	} else if status != domain.AssetStatusAvailable && status != domain.AssetStatusMaintenance && status != domain.AssetStatusRetired {
		fields["status"] = "must be one of AVAILABLE, MAINTENANCE, RETIRED"
	}

	notesPtr, notesErr := normalizeOptionalAssetNotes(input.Notes)
	if notesErr != "" {
		fields["notes"] = notesErr
	}

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	return &validatedCompanyAssetInput{
		AssetCode:    assetCode,
		Name:         name,
		Category:     category,
		SerialNumber: serialPtr,
		Status:       status,
		Notes:        notesPtr,
	}, nil
}

func normalizeOptionalAssetNotes(raw *string) (*string, string) {
	if raw == nil {
		return nil, ""
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil, ""
	}
	if utf8.RuneCountInString(trimmed) > maxAssetNotesLen {
		return nil, fmt.Sprintf("must be at most %d characters", maxAssetNotesLen)
	}
	return &trimmed, ""
}
