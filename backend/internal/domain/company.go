package domain

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

const (
	ManpowerPolicyDirectManager = "DIRECT_MANAGER"
	ManpowerPolicyHC            = "HC_DEPARTMENT"
)

var (
	ErrCompanyNotFound     = errors.New("company not found")
	ErrCompanyCodeConflict = errors.New("company code already exists")
	ErrUserEmailConflict   = errors.New("user email already exists")
)

// ValidationError carries per-field validation messages across usecase boundaries without transport coupling
type ValidationError struct {
	Message string
	Fields  map[string]string
}

func (e *ValidationError) Error() string {
	if e.Message != "" {
		return e.Message
	}
	return "validation failed"
}

type Company struct {
	ID             uuid.UUID `json:"id"`
	Name           string    `json:"name"`
	Code           string    `json:"code"`
	LogoURL        *string   `json:"logo_url"`
	Address        *string   `json:"address"`
	TaxID          *string   `json:"tax_id"`
	SignatoryName  *string   `json:"signatory_name"`
	SignatoryTitle *string   `json:"signatory_title"`
	BrandColor     *string   `json:"brand_color"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type CompanySettings struct {
	ID                      uuid.UUID `json:"id"`
	CompanyID               uuid.UUID `json:"company_id"`
	WorkDaysPerWeek         int       `json:"work_days_per_week"`
	FaceSimilarityThreshold float64   `json:"face_similarity_threshold"`
	PayrollCutoffDay        int       `json:"payroll_cutoff_day"`
	ManpowerApprovalPolicy  string    `json:"manpower_approval_policy"`
	CreatedAt               time.Time `json:"created_at"`
	UpdatedAt               time.Time `json:"updated_at"`
}

type CompanyDetail struct {
	ID             uuid.UUID       `json:"id"`
	Name           string          `json:"name"`
	Code           string          `json:"code"`
	LogoURL        *string         `json:"logo_url"`
	Address        *string         `json:"address"`
	TaxID          *string         `json:"tax_id"`
	SignatoryName  *string         `json:"signatory_name"`
	SignatoryTitle *string         `json:"signatory_title"`
	BrandColor     *string         `json:"brand_color"`
	UserCount      int64           `json:"user_count"`
	CreatedAt      time.Time       `json:"created_at"`
	UpdatedAt      time.Time       `json:"updated_at"`
	Settings       CompanySettings `json:"settings"`
}

type CompanyListResult struct {
	Items  []CompanyDetail `json:"items"`
	Total  int64           `json:"total"`
	Limit  int             `json:"limit"`
	Offset int             `json:"offset"`
}

type CreateCompanyInput struct {
	Name                    string
	Code                    string
	LogoURL                 *string
	AdminEmail              string
	AdminPassword           string
	WorkDaysPerWeek         *int
	FaceSimilarityThreshold *float64
	PayrollCutoffDay        *int
	ManpowerApprovalPolicy  *string
}

type UpdateCompanyInput struct {
	Name                    string
	Code                    string
	LogoURL                 *string
	WorkDaysPerWeek         *int
	FaceSimilarityThreshold *float64
	PayrollCutoffDay        *int
	ManpowerApprovalPolicy  *string
}

type UpdateCompanyProfileInput struct {
	Name           string
	Address        *string
	TaxID          *string
	SignatoryName  *string
	SignatoryTitle *string
	BrandColor     *string
}

type UploadCompanyLogoInput struct {
	FileBytes   []byte
	ContentType string
}

type CompanyRepository interface {
	ListCompanies(ctx context.Context, search string, limit, offset int) ([]CompanyDetail, int64, error)
	GetCompanyByID(ctx context.Context, id uuid.UUID) (*CompanyDetail, error)
	CreateCompanyWithAdmin(ctx context.Context, company *Company, settings *CompanySettings, adminUser *User, passwordHash string) (*CompanyDetail, error)
	UpdateCompanyAndSettings(ctx context.Context, company *Company, settings *CompanySettings) (*CompanyDetail, error)
	UpdateCompanyProfile(ctx context.Context, company *Company) (*CompanyDetail, error)
	UpdateCompanyLogo(ctx context.Context, companyID uuid.UUID, logoKey *string) error
	DeleteCompany(ctx context.Context, id uuid.UUID) error
}

type CompanyUsecase interface {
	ListCompanies(ctx context.Context, search string, limit, offset int) (*CompanyListResult, error)
	GetCompanyByID(ctx context.Context, id uuid.UUID) (*CompanyDetail, error)
	CreateCompany(ctx context.Context, input CreateCompanyInput) (*CompanyDetail, error)
	UpdateCompany(ctx context.Context, id uuid.UUID, input UpdateCompanyInput) (*CompanyDetail, error)
	DeleteCompany(ctx context.Context, id uuid.UUID) error
	GetCompanyProfile(ctx context.Context, companyID uuid.UUID) (*CompanyDetail, error)
	UpdateCompanyProfile(ctx context.Context, companyID uuid.UUID, input UpdateCompanyProfileInput) (*CompanyDetail, error)
	UploadCompanyLogo(ctx context.Context, companyID uuid.UUID, input UploadCompanyLogoInput) (*CompanyDetail, error)
	DeleteCompanyLogo(ctx context.Context, companyID uuid.UUID) (*CompanyDetail, error)
}
