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
	presignedEmployeeDocTTL = 15 * time.Minute
	maxEmployeeDocTitleLen  = 150
)

type EmployeeDocumentUsecase struct {
	repo         domain.EmployeeDocumentRepository
	employeeRepo domain.EmployeeRepository
	storage      domain.StorageService
	audit        domain.AuditService
}

var _ domain.EmployeeDocumentUsecase = (*EmployeeDocumentUsecase)(nil)

func NewEmployeeDocumentUsecase(
	repo domain.EmployeeDocumentRepository,
	employeeRepo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
) *EmployeeDocumentUsecase {
	return &EmployeeDocumentUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		storage:      storage,
		audit:        audit,
	}
}

func (u *EmployeeDocumentUsecase) ListMyDocuments(ctx context.Context) ([]domain.EmployeeDocument, error) {
	companyID, claims, emp, err := u.resolveMyEmployee(ctx)
	if err != nil {
		return nil, err
	}
	return u.listForEmployee(ctx, companyID, emp.ID, claims)
}

func (u *EmployeeDocumentUsecase) UploadMyDocument(ctx context.Context, input domain.UploadEmployeeDocumentInput) (*domain.EmployeeDocument, error) {
	companyID, claims, emp, err := u.resolveMyEmployee(ctx)
	if err != nil {
		return nil, err
	}
	return u.uploadForEmployee(ctx, companyID, claims.UserID, emp.ID, input)
}

func (u *EmployeeDocumentUsecase) DeleteMyDocument(ctx context.Context, docID uuid.UUID) error {
	companyID, _, emp, err := u.resolveMyEmployee(ctx)
	if err != nil {
		return err
	}
	return u.deleteForEmployee(ctx, companyID, emp.ID, docID)
}

func (u *EmployeeDocumentUsecase) ListEmployeeDocuments(ctx context.Context, employeeID uuid.UUID) ([]domain.EmployeeDocument, error) {
	companyID, claims, emp, err := u.resolveAuthorizedEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	return u.listForEmployee(ctx, companyID, emp.ID, claims)
}

func (u *EmployeeDocumentUsecase) UploadEmployeeDocument(ctx context.Context, employeeID uuid.UUID, input domain.UploadEmployeeDocumentInput) (*domain.EmployeeDocument, error) {
	companyID, claims, emp, err := u.resolveAuthorizedEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	return u.uploadForEmployee(ctx, companyID, claims.UserID, emp.ID, input)
}

func (u *EmployeeDocumentUsecase) DeleteEmployeeDocument(ctx context.Context, employeeID, docID uuid.UUID) error {
	companyID, _, emp, err := u.resolveAuthorizedEmployee(ctx, employeeID)
	if err != nil {
		return err
	}
	return u.deleteForEmployee(ctx, companyID, emp.ID, docID)
}

func (u *EmployeeDocumentUsecase) resolveMyEmployee(ctx context.Context) (uuid.UUID, *domain.AuthClaims, *domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, nil, nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims == nil || claims.UserID == uuid.Nil {
		return uuid.Nil, nil, nil, domain.ErrUserNotFound
	}
	emp, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return uuid.Nil, nil, nil, err
	}
	return companyID, claims, emp, nil
}

func (u *EmployeeDocumentUsecase) resolveAuthorizedEmployee(ctx context.Context, employeeID uuid.UUID) (uuid.UUID, *domain.AuthClaims, *domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, nil, nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims == nil || claims.UserID == uuid.Nil {
		return uuid.Nil, nil, nil, domain.ErrUserNotFound
	}
	if employeeID == uuid.Nil {
		return uuid.Nil, nil, nil, domain.ErrEmployeeNotFound
	}

	emp, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false)
	if err != nil {
		return uuid.Nil, nil, nil, err
	}

	// restrict document vault access to hc or the employee who owns the profile
	if claims.Role != domain.RoleHC && emp.UserID != claims.UserID {
		return uuid.Nil, nil, nil, domain.ErrEmployeeDocumentForbidden
	}

	return companyID, claims, emp, nil
}

func (u *EmployeeDocumentUsecase) listForEmployee(ctx context.Context, companyID, employeeID uuid.UUID, _ *domain.AuthClaims) ([]domain.EmployeeDocument, error) {
	items, err := u.repo.ListByEmployee(ctx, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	for i := range items {
		u.presignDocumentURL(ctx, &items[i])
	}
	return items, nil
}

func (u *EmployeeDocumentUsecase) uploadForEmployee(
	ctx context.Context,
	companyID, actorUserID, employeeID uuid.UUID,
	input domain.UploadEmployeeDocumentInput,
) (*domain.EmployeeDocument, error) {
	fields := make(map[string]string)

	docType := strings.ToUpper(strings.TrimSpace(input.DocType))
	if docType == "" {
		fields["doc_type"] = "required"
	} else if !domain.IsValidEmployeeDocType(docType) {
		fields["doc_type"] = "must be one of KTP, NPWP, BPJS, IJAZAH, CERTIFICATE, CONTRACT, OTHER"
	}

	title := strings.TrimSpace(input.Title)
	if title == "" {
		fields["title"] = "required"
	} else if utf8.RuneCountInString(title) > maxEmployeeDocTitleLen {
		fields["title"] = fmt.Sprintf("must be at most %d characters", maxEmployeeDocTitleLen)
	}

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	if input.FileContent == nil {
		return nil, domain.ErrFileEmpty
	}
	if err := domain.ValidateFileUpload(input.ContentType, input.FileSize, domain.AllowedEmployeeDocTypes, domain.MaxEmployeeDocBytes); err != nil {
		return nil, err
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	ext := employeeDocExtForMime(input.ContentType)
	folder := fmt.Sprintf("%s/%s", domain.FolderEmployeeDoc, employeeID.String())
	key := u.storage.BuildObjectKey(companyID, folder, ext)

	uploadedKey, err := u.storage.Upload(ctx, key, input.FileContent, input.ContentType, input.FileSize)
	if err != nil {
		return nil, fmt.Errorf("upload employee document: %w", err)
	}

	created, err := u.repo.Create(ctx, &domain.EmployeeDocument{
		CompanyID:  companyID,
		EmployeeID: employeeID,
		DocType:    docType,
		Title:      title,
		FileKey:    &uploadedKey,
		MimeType:   strings.ToLower(strings.TrimSpace(strings.Split(input.ContentType, ";")[0])),
		FileSize:   input.FileSize,
		UploadedBy: &actorUserID,
	})
	if err != nil {
		_ = u.storage.Delete(ctx, uploadedKey)
		return nil, err
	}

	u.presignDocumentURL(ctx, created)

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPLOAD_EMPLOYEE_DOCUMENT", "employee_documents", created.ID, map[string]any{
			"employee_id": employeeID,
			"doc_type":    created.DocType,
			"title":       created.Title,
			"mime_type":   created.MimeType,
			"file_size":   created.FileSize,
		})
	}

	return created, nil
}

func (u *EmployeeDocumentUsecase) deleteForEmployee(ctx context.Context, companyID, employeeID, docID uuid.UUID) error {
	if docID == uuid.Nil {
		return domain.ErrEmployeeDocumentNotFound
	}

	deleted, err := u.repo.Delete(ctx, companyID, employeeID, docID)
	if err != nil {
		return err
	}

	if deleted.FileKey != nil && strings.TrimSpace(*deleted.FileKey) != "" && u.storage != nil {
		_ = u.storage.Delete(ctx, *deleted.FileKey)
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_EMPLOYEE_DOCUMENT", "employee_documents", deleted.ID, map[string]any{
			"employee_id": employeeID,
			"doc_type":    deleted.DocType,
			"title":       deleted.Title,
		})
	}

	return nil
}

func (u *EmployeeDocumentUsecase) presignDocumentURL(ctx context.Context, doc *domain.EmployeeDocument) {
	if doc == nil || doc.FileKey == nil || u.storage == nil {
		return
	}
	key := strings.TrimSpace(*doc.FileKey)
	if key == "" {
		return
	}
	if presigned, err := u.storage.GetPresignedURL(ctx, key, presignedEmployeeDocTTL); err == nil && presigned != "" {
		doc.FileURL = &presigned
	}
}

func employeeDocExtForMime(mimeType string) string {
	normalized := strings.ToLower(strings.TrimSpace(strings.Split(mimeType, ";")[0]))
	switch normalized {
	case "application/pdf":
		return "pdf"
	case "image/png":
		return "png"
	default:
		return "jpg"
	}
}
