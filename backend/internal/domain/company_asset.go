package domain

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	AssetCategoryLaptop     = "LAPTOP"
	AssetCategoryPhone      = "PHONE"
	AssetCategoryAccessCard = "ACCESS_CARD"
	AssetCategoryOther      = "OTHER"
)

const (
	AssetStatusAvailable   = "AVAILABLE"
	AssetStatusAssigned    = "ASSIGNED"
	AssetStatusMaintenance = "MAINTENANCE"
	AssetStatusRetired     = "RETIRED"
)

var ValidAssetCategories = []string{
	AssetCategoryLaptop,
	AssetCategoryPhone,
	AssetCategoryAccessCard,
	AssetCategoryOther,
}

var ValidAssetStatuses = []string{
	AssetStatusAvailable,
	AssetStatusAssigned,
	AssetStatusMaintenance,
	AssetStatusRetired,
}

var (
	ErrCompanyAssetNotFound      = errors.New("company asset not found")
	ErrCompanyAssetCodeDuplicate = errors.New("asset code already exists")
	ErrCompanyAssetConflict      = errors.New("company asset state conflict")
)

type CompanyAsset struct {
	ID                     uuid.UUID  `json:"id"`
	CompanyID              uuid.UUID  `json:"company_id"`
	AssetCode              string     `json:"asset_code"`
	Name                   string     `json:"name"`
	Category               string     `json:"category"`
	SerialNumber           *string    `json:"serial_number"`
	Status                 string     `json:"status"`
	AssignedToEmployeeID   *uuid.UUID `json:"assigned_to_employee_id"`
	AssignedToEmployeeName *string    `json:"assigned_to_employee_name,omitempty"`
	AssignedToEmployeeCode *string    `json:"assigned_to_employee_code,omitempty"`
	AssignedAt             *time.Time `json:"assigned_at"`
	ReturnedAt             *time.Time `json:"returned_at"`
	Notes                  *string    `json:"notes"`
	CreatedAt              time.Time  `json:"created_at"`
	UpdatedAt              time.Time  `json:"updated_at"`
}

type CompanyAssetFilter struct {
	Search               string
	Category             string
	Status               string
	AssignedToEmployeeID *uuid.UUID
}

type UpsertCompanyAssetInput struct {
	AssetCode    string
	Name         string
	Category     string
	SerialNumber *string
	Status       string
	Notes        *string
}

type AssignCompanyAssetInput struct {
	EmployeeID uuid.UUID
	Notes      *string
}

type ReturnCompanyAssetInput struct {
	Status string
	Notes  *string
}

func IsValidAssetCategory(category string) bool {
	return slices.Contains(ValidAssetCategories, strings.ToUpper(strings.TrimSpace(category)))
}

func IsValidAssetStatus(status string) bool {
	return slices.Contains(ValidAssetStatuses, strings.ToUpper(strings.TrimSpace(status)))
}

type CompanyAssetRepository interface {
	List(ctx context.Context, companyID uuid.UUID, filter CompanyAssetFilter) ([]CompanyAsset, error)
	ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]CompanyAsset, error)
	GetByID(ctx context.Context, companyID, assetID uuid.UUID) (*CompanyAsset, error)
	Create(ctx context.Context, asset *CompanyAsset) (*CompanyAsset, error)
	Update(ctx context.Context, asset *CompanyAsset) (*CompanyAsset, error)
	Assign(ctx context.Context, companyID, assetID, employeeID uuid.UUID, notes *string) (*CompanyAsset, error)
	Return(ctx context.Context, companyID, assetID uuid.UUID, nextStatus string, notes *string) (*CompanyAsset, error)
	Delete(ctx context.Context, companyID, assetID uuid.UUID) error
}

type CompanyAssetUsecase interface {
	ListAssets(ctx context.Context, filter CompanyAssetFilter) ([]CompanyAsset, error)
	ListEmployeeAssets(ctx context.Context, employeeID uuid.UUID) ([]CompanyAsset, error)
	ListMyAssets(ctx context.Context) ([]CompanyAsset, error)
	CreateAsset(ctx context.Context, input UpsertCompanyAssetInput) (*CompanyAsset, error)
	UpdateAsset(ctx context.Context, assetID uuid.UUID, input UpsertCompanyAssetInput) (*CompanyAsset, error)
	AssignAsset(ctx context.Context, assetID uuid.UUID, input AssignCompanyAssetInput) (*CompanyAsset, error)
	ReturnAsset(ctx context.Context, assetID uuid.UUID, input ReturnCompanyAssetInput) (*CompanyAsset, error)
	DeleteAsset(ctx context.Context, assetID uuid.UUID) error
}
