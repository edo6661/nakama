package domain

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	FolderFaceMaster       = "face-master"
	FolderAttendanceSelfie = "attendance-selfies"
	FolderLeaveAttachment  = "leave-attachments"
	FolderResume           = "resumes"
	FolderOfferingLetter   = "offering-letters"
	FolderPayslip          = "payslips"
	FolderCompanyLogo      = "company-logos"
	FolderEmployeeDoc      = "employee-docs"
	FolderEmployeeContract = "contracts"
	FolderEmployeeMovement = "movements"
	FolderDisciplinary     = "disciplinary"
)

var (
	ErrFileEmpty           = errors.New("uploaded file cannot be empty")
	ErrFileTooLarge        = errors.New("uploaded file exceeds maximum allowed size")
	ErrUnsupportedFileType = errors.New("unsupported file content type")
	ErrInvalidStorageKey   = errors.New("storage object key is invalid")
)

const (
	MaxCompanyLogoBytes      = 2 * 1024 * 1024
	MaxEmployeeDocBytes      = 5 * 1024 * 1024
	MaxEmployeeContractBytes = 5 * 1024 * 1024
	MaxEmployeeMovementBytes = 5 * 1024 * 1024
	MaxDisciplinaryDocBytes  = 5 * 1024 * 1024
)

var (
	AllowedImageTypes       = []string{"image/jpeg", "image/png", "image/webp"}
	AllowedLogoImageTypes   = []string{"image/jpeg", "image/png"}
	AllowedEmployeeDocTypes = []string{"application/pdf", "image/jpeg", "image/png"}
	AllowedDocumentTypes    = []string{"application/pdf", "image/jpeg", "image/png", "image/webp"}
	AllowedPDFTypes      = []string{"application/pdf"}
	AllowedResumeTypes   = []string{
		"application/pdf",
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	}
)

type StorageService interface {
	Upload(ctx context.Context, key string, body io.Reader, contentType string, size int64) (string, error)
	Download(ctx context.Context, key string) ([]byte, error)
	GetPresignedURL(ctx context.Context, key string, ttl time.Duration) (string, error)
	Delete(ctx context.Context, key string) error
	BuildObjectKey(companyID uuid.UUID, folder, ext string) string
}

// isolate tenant assets per company prefix in object storage
func BuildTenantObjectKey(companyID uuid.UUID, folder, ext string) string {
	tenantSegment := "global"
	if companyID != uuid.Nil {
		tenantSegment = companyID.String()
	}

	cleanFolder := strings.Trim(strings.TrimSpace(folder), "/")
	if cleanFolder == "" {
		cleanFolder = "misc"
	}

	cleanExt := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(ext, ".")))
	filename := uuid.NewString()
	if cleanExt != "" {
		filename = filename + "." + cleanExt
	}

	return fmt.Sprintf("companies/%s/%s/%s", tenantSegment, cleanFolder, filename)
}

func ValidateFileUpload(contentType string, size int64, allowedTypes []string, maxBytes int64) error {
	if size <= 0 {
		return ErrFileEmpty
	}
	if maxBytes > 0 && size > maxBytes {
		return fmt.Errorf("%w: max %d bytes", ErrFileTooLarge, maxBytes)
	}

	normalizedType := normalizeMimeType(contentType)
	if len(allowedTypes) == 0 {
		return nil
	}
	if normalizedType == "" {
		return ErrUnsupportedFileType
	}

	for _, allowed := range allowedTypes {
		if normalizedType == normalizeMimeType(allowed) {
			return nil
		}
	}

	return fmt.Errorf("%w: %s", ErrUnsupportedFileType, normalizedType)
}

func normalizeMimeType(raw string) string {
	base := strings.Split(raw, ";")[0]
	return strings.ToLower(strings.TrimSpace(base))
}

