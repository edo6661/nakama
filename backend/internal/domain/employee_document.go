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
	EmployeeDocTypeKTP         = "KTP"
	EmployeeDocTypeNPWP        = "NPWP"
	EmployeeDocTypeBPJS        = "BPJS"
	EmployeeDocTypeIjazah      = "IJAZAH"
	EmployeeDocTypeCertificate = "CERTIFICATE"
	EmployeeDocTypeContract    = "CONTRACT"
	EmployeeDocTypeOther       = "OTHER"
)

var ValidEmployeeDocTypes = []string{
	EmployeeDocTypeKTP,
	EmployeeDocTypeNPWP,
	EmployeeDocTypeBPJS,
	EmployeeDocTypeIjazah,
	EmployeeDocTypeCertificate,
	EmployeeDocTypeContract,
	EmployeeDocTypeOther,
}

var (
	ErrEmployeeDocumentNotFound  = errors.New("employee document not found")
	ErrEmployeeDocumentForbidden = errors.New("you do not have permission to access this employee's documents")
)

type EmployeeDocument struct {
	ID             uuid.UUID  `json:"id"`
	CompanyID      uuid.UUID  `json:"company_id"`
	EmployeeID     uuid.UUID  `json:"employee_id"`
	DocType        string     `json:"doc_type"`
	Title          string     `json:"title"`
	FileKey        *string    `json:"-"`
	FileURL        *string    `json:"file_url"`
	MimeType       string     `json:"mime_type"`
	FileSize       int64      `json:"file_size"`
	UploadedBy     *uuid.UUID `json:"uploaded_by"`
	UploadedByName *string    `json:"uploaded_by_name"`
	CreatedAt      time.Time  `json:"created_at"`
}

type UploadEmployeeDocumentInput struct {
	DocType     string
	Title       string
	FileContent io.Reader
	FileSize    int64
	ContentType string
}

func IsValidEmployeeDocType(docType string) bool {
	return slices.Contains(ValidEmployeeDocTypes, strings.ToUpper(strings.TrimSpace(docType)))
}

type EmployeeDocumentRepository interface {
	ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]EmployeeDocument, error)
	GetByID(ctx context.Context, companyID, employeeID, docID uuid.UUID) (*EmployeeDocument, error)
	Create(ctx context.Context, doc *EmployeeDocument) (*EmployeeDocument, error)
	Delete(ctx context.Context, companyID, employeeID, docID uuid.UUID) (*EmployeeDocument, error)
}

type EmployeeDocumentUsecase interface {
	ListMyDocuments(ctx context.Context) ([]EmployeeDocument, error)
	UploadMyDocument(ctx context.Context, input UploadEmployeeDocumentInput) (*EmployeeDocument, error)
	DeleteMyDocument(ctx context.Context, docID uuid.UUID) error

	ListEmployeeDocuments(ctx context.Context, employeeID uuid.UUID) ([]EmployeeDocument, error)
	UploadEmployeeDocument(ctx context.Context, employeeID uuid.UUID, input UploadEmployeeDocumentInput) (*EmployeeDocument, error)
	DeleteEmployeeDocument(ctx context.Context, employeeID, docID uuid.UUID) error
}
