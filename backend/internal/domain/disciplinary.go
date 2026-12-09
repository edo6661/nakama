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
	DisciplinaryLevelVerbal = "VERBAL"
	DisciplinaryLevelSP1    = "SP1"
	DisciplinaryLevelSP2    = "SP2"
	DisciplinaryLevelSP3    = "SP3"
)

var ValidDisciplinaryLevels = []string{
	DisciplinaryLevelVerbal,
	DisciplinaryLevelSP1,
	DisciplinaryLevelSP2,
	DisciplinaryLevelSP3,
}

var (
	ErrDisciplinaryNotFound  = errors.New("disciplinary record not found")
	ErrDisciplinaryForbidden = errors.New("you do not have permission to access disciplinary records")
)

type DisciplinaryRecord struct {
	ID           uuid.UUID  `json:"id"`
	CompanyID    uuid.UUID  `json:"company_id"`
	EmployeeID   uuid.UUID  `json:"employee_id"`
	Level        string     `json:"level"`
	IssuedDate   string     `json:"issued_date"`
	ValidUntil   *string    `json:"valid_until"`
	Reason       string     `json:"reason"`
	DocumentKey  *string    `json:"-"`
	DocumentURL  *string    `json:"document_url"`
	IssuedBy     *uuid.UUID `json:"issued_by"`
	IssuedByName *string    `json:"issued_by_name,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

type UpsertDisciplinaryInput struct {
	Level       string
	IssuedDate  string
	ValidUntil  *string
	Reason      string
	FileContent io.Reader
	FileSize    int64
	ContentType string
}

type UploadDisciplinaryDocumentInput struct {
	FileContent io.Reader
	FileSize    int64
	ContentType string
}

func IsValidDisciplinaryLevel(level string) bool {
	return slices.Contains(ValidDisciplinaryLevels, strings.ToUpper(strings.TrimSpace(level)))
}

type DisciplinaryRepository interface {
	ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]DisciplinaryRecord, error)
	GetByID(ctx context.Context, companyID, employeeID, recordID uuid.UUID) (*DisciplinaryRecord, error)
	Create(ctx context.Context, record *DisciplinaryRecord) (*DisciplinaryRecord, error)
	Update(ctx context.Context, record *DisciplinaryRecord) (*DisciplinaryRecord, error)
	UpdateDocumentKey(ctx context.Context, companyID, employeeID, recordID uuid.UUID, documentKey *string) (*DisciplinaryRecord, error)
	Delete(ctx context.Context, companyID, employeeID, recordID uuid.UUID) (*DisciplinaryRecord, error)
}

type DisciplinaryUsecase interface {
	ListMyDisciplinary(ctx context.Context) ([]DisciplinaryRecord, error)
	ListEmployeeDisciplinary(ctx context.Context, employeeID uuid.UUID) ([]DisciplinaryRecord, error)
	CreateDisciplinary(ctx context.Context, employeeID uuid.UUID, input UpsertDisciplinaryInput) (*DisciplinaryRecord, error)
	UpdateDisciplinary(ctx context.Context, employeeID, recordID uuid.UUID, input UpsertDisciplinaryInput) (*DisciplinaryRecord, error)
	UploadDisciplinaryDocument(ctx context.Context, employeeID, recordID uuid.UUID, input UploadDisciplinaryDocumentInput) (*DisciplinaryRecord, error)
	DeleteDisciplinaryDocument(ctx context.Context, employeeID, recordID uuid.UUID) (*DisciplinaryRecord, error)
	DeleteDisciplinary(ctx context.Context, employeeID, recordID uuid.UUID) error
}
