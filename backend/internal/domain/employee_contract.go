package domain

import (
	"context"
	"errors"
	"io"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	ContractTypePKWT       = "PKWT"
	ContractTypePKWTT      = "PKWTT"
	ContractTypeProbation  = "PROBATION"
	ContractTypeInternship = "INTERNSHIP"

	ContractStatusActive     = "ACTIVE"
	ContractStatusExpired    = "EXPIRED"
	ContractStatusRenewed    = "RENEWED"
	ContractStatusTerminated = "TERMINATED"
)

var ValidContractTypes = []string{
	ContractTypePKWT,
	ContractTypePKWTT,
	ContractTypeProbation,
	ContractTypeInternship,
}

var ValidContractStatuses = []string{
	ContractStatusActive,
	ContractStatusExpired,
	ContractStatusRenewed,
	ContractStatusTerminated,
}

var (
	ErrEmployeeContractNotFound  = errors.New("employee contract not found")
	ErrEmployeeContractForbidden = errors.New("you do not have permission to access employee contracts")
)

type EmployeeContract struct {
	ID             uuid.UUID  `json:"id"`
	CompanyID      uuid.UUID  `json:"company_id"`
	EmployeeID     uuid.UUID  `json:"employee_id"`
	EmployeeCode   *string    `json:"employee_code,omitempty"`
	EmployeeName   *string    `json:"employee_name,omitempty"`
	DepartmentName *string    `json:"department_name,omitempty"`
	PositionName   *string    `json:"position_name,omitempty"`
	ContractType   string     `json:"contract_type"`
	ContractNumber string     `json:"contract_number"`
	StartDate      string     `json:"start_date"`
	EndDate        *string    `json:"end_date"`
	DaysRemaining  *int       `json:"days_remaining,omitempty"`
	Status         string     `json:"status"`
	DocumentKey    *string    `json:"-"`
	DocumentURL    *string    `json:"document_url"`
	Notes          *string    `json:"notes"`
	CreatedBy      *uuid.UUID `json:"created_by"`
	CreatedByName  *string    `json:"created_by_name,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
}

type UpsertEmployeeContractInput struct {
	ContractType   string
	ContractNumber string
	StartDate      string
	EndDate        *string
	Status         string
	Notes          *string
	FileContent    io.Reader
	FileSize       int64
	ContentType    string
}

type UploadContractDocumentInput struct {
	FileContent io.Reader
	FileSize    int64
	ContentType string
}

func IsValidContractType(contractType string) bool {
	return slices.Contains(ValidContractTypes, strings.ToUpper(strings.TrimSpace(contractType)))
}

func IsValidContractStatus(status string) bool {
	return slices.Contains(ValidContractStatuses, strings.ToUpper(strings.TrimSpace(status)))
}

func ContractRequiresEndDate(contractType string) bool {
	switch strings.ToUpper(strings.TrimSpace(contractType)) {
	case ContractTypePKWT, ContractTypeProbation, ContractTypeInternship:
		return true
	default:
		return false
	}
}

type EmployeeContractRepository interface {
	ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]EmployeeContract, error)
	ListExpiring(ctx context.Context, companyID uuid.UUID, maxEndDate time.Time) ([]EmployeeContract, error)
	GetByID(ctx context.Context, companyID, employeeID, contractID uuid.UUID) (*EmployeeContract, error)
	Create(ctx context.Context, contract *EmployeeContract) (*EmployeeContract, error)
	Update(ctx context.Context, contract *EmployeeContract) (*EmployeeContract, error)
	UpdateDocumentKey(ctx context.Context, companyID, employeeID, contractID uuid.UUID, documentKey *string) (*EmployeeContract, error)
	Delete(ctx context.Context, companyID, employeeID, contractID uuid.UUID) (*EmployeeContract, error)
}

type EmployeeContractUsecase interface {
	ListMyContracts(ctx context.Context) ([]EmployeeContract, error)
	ListEmployeeContracts(ctx context.Context, employeeID uuid.UUID) ([]EmployeeContract, error)
	ListExpiringContracts(ctx context.Context, withinDays int) ([]EmployeeContract, error)
	CreateEmployeeContract(ctx context.Context, employeeID uuid.UUID, input UpsertEmployeeContractInput) (*EmployeeContract, error)
	UpdateEmployeeContract(ctx context.Context, employeeID, contractID uuid.UUID, input UpsertEmployeeContractInput) (*EmployeeContract, error)
	UploadContractDocument(ctx context.Context, employeeID, contractID uuid.UUID, input UploadContractDocumentInput) (*EmployeeContract, error)
	DeleteContractDocument(ctx context.Context, employeeID, contractID uuid.UUID) (*EmployeeContract, error)
	DeleteEmployeeContract(ctx context.Context, employeeID, contractID uuid.UUID) error
}
