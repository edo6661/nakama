package domain

import (
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	MinFaceEmbeddingDim = 64
	MaxFaceEmbeddingDim = 2048
	MaxFacePhotoBytes   = 5 * 1024 * 1024
)

const (
	EmploymentStatusPermanent = "PERMANENT"
	EmploymentStatusContract  = "CONTRACT"
	EmploymentStatusProbation = "PROBATION"
	EmploymentStatusIntern    = "INTERN"
)

const (
	EmployeeStatusActive     = "ACTIVE"
	EmployeeStatusInactive   = "INACTIVE"
	EmployeeStatusResigned   = "RESIGNED"
	EmployeeStatusTerminated = "TERMINATED"
)

// ValidPTKPStatuses enumerates Indonesian PPh 21 PTKP statuses used by PP 58/2023 TER categories.
var ValidPTKPStatuses = []string{
	"TK/0", "TK/1", "TK/2", "TK/3",
	"K/0", "K/1", "K/2", "K/3",
}

var (
	ErrEmployeeNotFound        = errors.New("employee not found")
	ErrEmployeeNIKConflict     = errors.New("employee NIK already exists in this company")
	ErrEmployeeUserConflict    = errors.New("user is already linked to an employee profile")
	ErrSelfManagerNotAllowed   = errors.New("employee cannot report to themselves")
	ErrInvalidFaceEmbedding    = errors.New("invalid face embedding vector")
	ErrStorageUnavailable      = errors.New("object storage service is not configured")
)

type Employee struct {
	ID               uuid.UUID  `json:"id"`
	CompanyID        uuid.UUID  `json:"company_id"`
	UserID           uuid.UUID  `json:"user_id"`
	NIK              string     `json:"nik"`
	FullName         string     `json:"full_name"`
	Email            string     `json:"email"`
	Phone            *string    `json:"phone"`
	Gender           *string    `json:"gender"`
	JoinDate         string     `json:"join_date"`
	EmploymentStatus string     `json:"employment_status"`
	ReportsToID      *uuid.UUID `json:"reports_to_id"`
	BranchID         uuid.UUID  `json:"branch_id"`
	DepartmentID     uuid.UUID  `json:"department_id"`
	PositionID       uuid.UUID  `json:"position_id"`
	ShiftID          uuid.UUID  `json:"shift_id"`
	Status           string     `json:"status"`
	HasFaceEnrolled  bool       `json:"has_face_enrolled"`
	FacePhotoURL     *string    `json:"face_photo_url"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type EmployeeBranchDetail struct {
	ID           uuid.UUID `json:"id"`
	Name         string    `json:"name"`
	Latitude     float64   `json:"latitude"`
	Longitude    float64   `json:"longitude"`
	RadiusMeters int       `json:"radius_meters"`
}

type EmployeeListItem struct {
	ID               uuid.UUID  `json:"id"`
	CompanyID        uuid.UUID  `json:"company_id"`
	UserID           uuid.UUID  `json:"user_id"`
	NIK              string     `json:"nik"`
	FullName         string     `json:"full_name"`
	Email            string     `json:"email"`
	Phone            *string    `json:"phone"`
	Gender           *string    `json:"gender"`
	JoinDate         string     `json:"join_date"`
	EmploymentStatus string     `json:"employment_status"`
	ReportsToID      *uuid.UUID `json:"reports_to_id"`
	ReportsToName    *string    `json:"reports_to_name"`
	BranchID         uuid.UUID  `json:"branch_id"`
	BranchName       string     `json:"branch_name"`
	DepartmentID     uuid.UUID  `json:"department_id"`
	DepartmentName   string     `json:"department_name"`
	PositionID       uuid.UUID  `json:"position_id"`
	PositionName     string     `json:"position_name"`
	ShiftID          uuid.UUID  `json:"shift_id"`
	ShiftName        string     `json:"shift_name"`
	Status           string     `json:"status"`
	HasFaceEnrolled  bool       `json:"has_face_enrolled"`
	FacePhotoURL     *string    `json:"face_photo_url"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type EmployeeListResult struct {
	Items  []EmployeeListItem `json:"items"`
	Total  int64              `json:"total"`
	Limit  int                `json:"limit"`
	Offset int                `json:"offset"`
}

type EmployeeDetail struct {
	ID               uuid.UUID            `json:"id"`
	CompanyID        uuid.UUID            `json:"company_id"`
	UserID           uuid.UUID            `json:"user_id"`
	NIK              string               `json:"nik"`
	FullName         string               `json:"full_name"`
	Email            string               `json:"email"`
	Phone            *string              `json:"phone"`
	Gender           *string              `json:"gender"`
	JoinDate         string               `json:"join_date"`
	EmploymentStatus string               `json:"employment_status"`
	ReportsToID      *uuid.UUID           `json:"reports_to_id"`
	ReportsToName    *string              `json:"reports_to_name"`
	BranchID         uuid.UUID            `json:"branch_id"`
	Branch           EmployeeBranchDetail `json:"branch"`
	DepartmentID     uuid.UUID            `json:"department_id"`
	DepartmentName   string               `json:"department_name"`
	PositionID       uuid.UUID            `json:"position_id"`
	PositionName     string               `json:"position_name"`
	ShiftID          uuid.UUID            `json:"shift_id"`
	ShiftName        string               `json:"shift_name"`
	ShiftStartTime   string               `json:"shift_start_time"`
	ShiftEndTime     string               `json:"shift_end_time"`
	Status           string               `json:"status"`
	IsManager        bool                 `json:"is_manager"`
	HasFaceEnrolled  bool                 `json:"has_face_enrolled"`
	FacePhotoURL     *string              `json:"face_photo_url"`
	BankTax          *EmployeeBankTax     `json:"bank_tax"`
	Salary           *EmployeeSalary      `json:"salary,omitempty"`
	CreatedAt        time.Time            `json:"created_at"`
	UpdatedAt        time.Time            `json:"updated_at"`
}

type EmployeeBankTax struct {
	ID                uuid.UUID `json:"id"`
	CompanyID         uuid.UUID `json:"company_id"`
	EmployeeID        uuid.UUID `json:"employee_id"`
	BankName          *string   `json:"bank_name"`
	BankAccountNumber *string   `json:"bank_account_number"`
	NPWP              *string   `json:"npwp"`
	PTKPStatus        string    `json:"ptkp_status"`
	BPJSKesNumber     *string   `json:"bpjs_kes_number"`
	BPJSTKNumber      *string   `json:"bpjs_tk_number"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

type EmployeeSalary struct {
	ID             uuid.UUID `json:"id"`
	CompanyID      uuid.UUID `json:"company_id"`
	EmployeeID     uuid.UUID `json:"employee_id"`
	BasicSalary    float64   `json:"basic_salary"`
	FixedAllowance float64   `json:"fixed_allowance"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type FaceEnrollmentResult struct {
	EmployeeID      uuid.UUID `json:"employee_id"`
	HasFaceEnrolled bool      `json:"has_face_enrolled"`
	FacePhotoURL    string    `json:"face_photo_url"`
	EmbeddingDim    int       `json:"embedding_dim"`
}

type FaceClearResult struct {
	EmployeeID      uuid.UUID `json:"employee_id"`
	HasFaceEnrolled bool      `json:"has_face_enrolled"`
	WasEnrolled     bool      `json:"was_enrolled"`
}

type EmployeeListFilter struct {
	Search       string
	DepartmentID *uuid.UUID
	BranchID     *uuid.UUID
	ReportsToID  *uuid.UUID
	Status       string
	Limit        int
	Offset       int
}

type CreateEmployeeInput struct {
	UserID           *uuid.UUID
	Email            string
	Password         string
	NIK              string
	FullName         string
	Phone            *string
	Gender           *string
	JoinDate         string
	EmploymentStatus string
	ReportsToID      *uuid.UUID
	BranchID         uuid.UUID
	DepartmentID     uuid.UUID
	PositionID       uuid.UUID
	ShiftID          uuid.UUID
	Status           string
}

type UpdateEmployeeInput struct {
	NIK              string
	FullName         string
	Phone            *string
	Gender           *string
	JoinDate         string
	EmploymentStatus string
	ReportsToID      *uuid.UUID
	BranchID         uuid.UUID
	DepartmentID     uuid.UUID
	PositionID       uuid.UUID
	ShiftID          uuid.UUID
	Status           string
}

type UpsertBankTaxInput struct {
	BankName          *string
	BankAccountNumber *string
	NPWP              *string
	PTKPStatus        string
	BPJSKesNumber     *string
	BPJSTKNumber      *string
}

type UpsertSalaryInput struct {
	BasicSalary    float64
	FixedAllowance float64
}

type FaceEnrollmentInput struct {
	FileContent io.Reader
	FileSize    int64
	ContentType string
	Embedding   []float64
}

func IsValidPTKPStatus(status string) bool {
	return slices.Contains(ValidPTKPStatuses, strings.ToUpper(strings.TrimSpace(status)))
}

// ValidateFaceEmbedding ensures client-extracted biometric vectors are finite, non-zero, and >= 64 dimensions.
func ValidateFaceEmbedding(vec []float64) error {
	if len(vec) < MinFaceEmbeddingDim {
		return fmt.Errorf("%w: must contain at least %d dimensions", ErrInvalidFaceEmbedding, MinFaceEmbeddingDim)
	}
	if len(vec) > MaxFaceEmbeddingDim {
		return fmt.Errorf("%w: must contain at most %d dimensions", ErrInvalidFaceEmbedding, MaxFaceEmbeddingDim)
	}

	var normSq float64
	for i, val := range vec {
		if math.IsNaN(val) || math.IsInf(val, 0) {
			return fmt.Errorf("%w: element at index %d must be a finite number", ErrInvalidFaceEmbedding, i)
		}
		normSq += val * val
	}

	if normSq == 0 || math.IsNaN(normSq) || math.IsInf(normSq, 0) {
		return fmt.Errorf("%w: zero vector is not allowed", ErrInvalidFaceEmbedding)
	}

	return nil
}

type EmployeeRepository interface {
	ListEmployees(ctx context.Context, companyID uuid.UUID, filter EmployeeListFilter) ([]EmployeeListItem, int64, error)
	ListDirectReports(ctx context.Context, companyID, managerEmployeeID uuid.UUID) ([]EmployeeListItem, error)
	GetEmployeeByID(ctx context.Context, companyID, employeeID uuid.UUID, includeSalary bool) (*EmployeeDetail, error)
	GetEmployeeByUserID(ctx context.Context, companyID, userID uuid.UUID) (*EmployeeDetail, error)
	GetFacePhotoURL(ctx context.Context, companyID, employeeID uuid.UUID) (*string, error)
	ValidateRelations(ctx context.Context, companyID, branchID, departmentID, positionID, shiftID uuid.UUID, reportsToID *uuid.UUID) (map[string]string, error)
	CreateEmployeeWithAccount(ctx context.Context, companyID uuid.UUID, input CreateEmployeeInput, passwordHash string) (*EmployeeDetail, error)
	UpdateEmployee(ctx context.Context, companyID, employeeID uuid.UUID, input UpdateEmployeeInput) (*EmployeeDetail, error)
	DeleteEmployee(ctx context.Context, companyID, employeeID uuid.UUID) (*string, error)
	UpsertBankTax(ctx context.Context, companyID, employeeID uuid.UUID, input UpsertBankTaxInput) (*EmployeeBankTax, error)
	GetSalary(ctx context.Context, companyID, employeeID uuid.UUID) (*EmployeeSalary, error)
	UpsertSalary(ctx context.Context, companyID, employeeID uuid.UUID, input UpsertSalaryInput) (*EmployeeSalary, error)
	UpdateFaceBiometric(ctx context.Context, companyID, employeeID uuid.UUID, embeddingJSON []byte, photoURL string) error
	ClearFaceBiometric(ctx context.Context, companyID, employeeID uuid.UUID) (oldPhotoKey *string, wasEnrolled bool, err error)
}

type EmployeeUsecase interface {
	GetMyProfile(ctx context.Context) (*EmployeeDetail, error)
	ListEmployees(ctx context.Context, filter EmployeeListFilter) (*EmployeeListResult, error)
	ListDirectReports(ctx context.Context) ([]EmployeeListItem, error)
	GetEmployeeByID(ctx context.Context, employeeID uuid.UUID, includeSalary bool) (*EmployeeDetail, error)
	CreateEmployee(ctx context.Context, input CreateEmployeeInput) (*EmployeeDetail, error)
	UpdateEmployee(ctx context.Context, employeeID uuid.UUID, input UpdateEmployeeInput) (*EmployeeDetail, error)
	DeleteEmployee(ctx context.Context, employeeID uuid.UUID) error
	UpsertBankTax(ctx context.Context, employeeID uuid.UUID, input UpsertBankTaxInput) (*EmployeeBankTax, error)
	GetSalary(ctx context.Context, employeeID uuid.UUID) (*EmployeeSalary, error)
	UpsertSalary(ctx context.Context, employeeID uuid.UUID, input UpsertSalaryInput) (*EmployeeSalary, error)
	EnrollMyFace(ctx context.Context, input FaceEnrollmentInput) (*FaceEnrollmentResult, error)
	EnrollEmployeeFace(ctx context.Context, employeeID uuid.UUID, input FaceEnrollmentInput) (*FaceEnrollmentResult, error)
	ClearMyFace(ctx context.Context) (*FaceClearResult, error)
	ClearEmployeeFace(ctx context.Context, employeeID uuid.UUID) (*FaceClearResult, error)
}
