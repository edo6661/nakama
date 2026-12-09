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
	MovementTypePromotion        = "PROMOTION"
	MovementTypeMutation         = "MUTATION"
	MovementTypeDemotion         = "DEMOTION"
	MovementTypeSalaryAdjustment = "SALARY_ADJUSTMENT"
)

var ValidMovementTypes = []string{
	MovementTypePromotion,
	MovementTypeMutation,
	MovementTypeDemotion,
	MovementTypeSalaryAdjustment,
}

var (
	ErrEmployeeMovementNotFound  = errors.New("employee movement not found")
	ErrEmployeeMovementForbidden = errors.New("you do not have permission to access employee movements")
)

type EmployeeMovement struct {
	ID            uuid.UUID  `json:"id"`
	CompanyID     uuid.UUID  `json:"company_id"`
	EmployeeID    uuid.UUID  `json:"employee_id"`
	MovementType  string     `json:"movement_type"`
	EffectiveDate string     `json:"effective_date"`
	FromLabel     string     `json:"from_label"`
	ToLabel       string     `json:"to_label"`
	Notes         *string    `json:"notes"`
	DocumentKey   *string    `json:"-"`
	DocumentURL   *string    `json:"document_url"`
	CreatedBy     *uuid.UUID `json:"created_by"`
	CreatedByName *string    `json:"created_by_name,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

type UpsertEmployeeMovementInput struct {
	MovementType  string
	EffectiveDate string
	FromLabel     string
	ToLabel       string
	Notes         *string
	FileContent   io.Reader
	FileSize      int64
	ContentType   string
}

type UploadMovementDocumentInput struct {
	FileContent io.Reader
	FileSize    int64
	ContentType string
}

func IsValidMovementType(movementType string) bool {
	return slices.Contains(ValidMovementTypes, strings.ToUpper(strings.TrimSpace(movementType)))
}

type EmployeeMovementRepository interface {
	ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]EmployeeMovement, error)
	GetByID(ctx context.Context, companyID, employeeID, movementID uuid.UUID) (*EmployeeMovement, error)
	Create(ctx context.Context, movement *EmployeeMovement) (*EmployeeMovement, error)
	Update(ctx context.Context, movement *EmployeeMovement) (*EmployeeMovement, error)
	UpdateDocumentKey(ctx context.Context, companyID, employeeID, movementID uuid.UUID, documentKey *string) (*EmployeeMovement, error)
	Delete(ctx context.Context, companyID, employeeID, movementID uuid.UUID) (*EmployeeMovement, error)
}

type EmployeeMovementUsecase interface {
	ListMyMovements(ctx context.Context) ([]EmployeeMovement, error)
	ListEmployeeMovements(ctx context.Context, employeeID uuid.UUID) ([]EmployeeMovement, error)
	CreateEmployeeMovement(ctx context.Context, employeeID uuid.UUID, input UpsertEmployeeMovementInput) (*EmployeeMovement, error)
	UpdateEmployeeMovement(ctx context.Context, employeeID, movementID uuid.UUID, input UpsertEmployeeMovementInput) (*EmployeeMovement, error)
	UploadMovementDocument(ctx context.Context, employeeID, movementID uuid.UUID, input UploadMovementDocumentInput) (*EmployeeMovement, error)
	DeleteMovementDocument(ctx context.Context, employeeID, movementID uuid.UUID) (*EmployeeMovement, error)
	DeleteEmployeeMovement(ctx context.Context, employeeID, movementID uuid.UUID) error
}
