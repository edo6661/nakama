package usecase

import (
	"bytes"
	"context"
	"errors"
	"io"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

type stubEmployeeDocRepo struct {
	docs        map[uuid.UUID]domain.EmployeeDocument
	listErr     error
	createErr   error
	deleteErr   error
	lastCreated *domain.EmployeeDocument
}

func newStubEmployeeDocRepo() *stubEmployeeDocRepo {
	return &stubEmployeeDocRepo{docs: make(map[uuid.UUID]domain.EmployeeDocument)}
}

func (r *stubEmployeeDocRepo) ListByEmployee(_ context.Context, companyID, employeeID uuid.UUID) ([]domain.EmployeeDocument, error) {
	if r.listErr != nil {
		return nil, r.listErr
	}
	var out []domain.EmployeeDocument
	for _, doc := range r.docs {
		if doc.CompanyID == companyID && doc.EmployeeID == employeeID {
			out = append(out, doc)
		}
	}
	return out, nil
}

func (r *stubEmployeeDocRepo) GetByID(_ context.Context, companyID, employeeID, docID uuid.UUID) (*domain.EmployeeDocument, error) {
	doc, ok := r.docs[docID]
	if !ok || doc.CompanyID != companyID || doc.EmployeeID != employeeID {
		return nil, domain.ErrEmployeeDocumentNotFound
	}
	copyDoc := doc
	return &copyDoc, nil
}

func (r *stubEmployeeDocRepo) Create(_ context.Context, doc *domain.EmployeeDocument) (*domain.EmployeeDocument, error) {
	if r.createErr != nil {
		return nil, r.createErr
	}
	created := *doc
	if created.ID == uuid.Nil {
		created.ID = uuid.New()
	}
	created.CreatedAt = time.Now().UTC()
	r.docs[created.ID] = created
	r.lastCreated = &created
	return &created, nil
}

func (r *stubEmployeeDocRepo) Delete(_ context.Context, companyID, employeeID, docID uuid.UUID) (*domain.EmployeeDocument, error) {
	if r.deleteErr != nil {
		return nil, r.deleteErr
	}
	doc, ok := r.docs[docID]
	if !ok || doc.CompanyID != companyID || doc.EmployeeID != employeeID {
		return nil, domain.ErrEmployeeDocumentNotFound
	}
	delete(r.docs, docID)
	copyDoc := doc
	return &copyDoc, nil
}

type stubDocEmployeeRepo struct {
	domain.EmployeeRepository
	byID     map[uuid.UUID]*domain.EmployeeDetail
	byUserID map[uuid.UUID]*domain.EmployeeDetail
}

func (r *stubDocEmployeeRepo) GetEmployeeByID(_ context.Context, companyID, employeeID uuid.UUID, _ bool) (*domain.EmployeeDetail, error) {
	emp, ok := r.byID[employeeID]
	if !ok || emp.CompanyID != companyID {
		return nil, domain.ErrEmployeeNotFound
	}
	return emp, nil
}

func (r *stubDocEmployeeRepo) GetEmployeeByUserID(_ context.Context, companyID, userID uuid.UUID) (*domain.EmployeeDetail, error) {
	emp, ok := r.byUserID[userID]
	if !ok || emp.CompanyID != companyID {
		return nil, domain.ErrEmployeeNotFound
	}
	return emp, nil
}

type stubDocStorage struct {
	uploadedKeys []string
	deletedKeys  []string
	uploadErr    error
}

func (s *stubDocStorage) Upload(_ context.Context, key string, _ io.Reader, _ string, _ int64) (string, error) {
	if s.uploadErr != nil {
		return "", s.uploadErr
	}
	s.uploadedKeys = append(s.uploadedKeys, key)
	return key, nil
}

func (s *stubDocStorage) Download(_ context.Context, _ string) ([]byte, error) {
	return nil, nil
}

func (s *stubDocStorage) GetPresignedURL(_ context.Context, key string, _ time.Duration) (string, error) {
	return "https://r2.example.com/" + key + "?sig=test", nil
}

func (s *stubDocStorage) Delete(_ context.Context, key string) error {
	s.deletedKeys = append(s.deletedKeys, key)
	return nil
}

func (s *stubDocStorage) BuildObjectKey(companyID uuid.UUID, folder, ext string) string {
	return domain.BuildTenantObjectKey(companyID, folder, ext)
}

type stubDocAudit struct {
	actions []string
}

func (a *stubDocAudit) Record(_ context.Context, action, _ string, _ uuid.UUID, _ map[string]any) error {
	a.actions = append(a.actions, action)
	return nil
}

func (a *stubDocAudit) RecordWithCompany(_ context.Context, _ *uuid.UUID, action, _ string, _ uuid.UUID, _ map[string]any) error {
	a.actions = append(a.actions, action)
	return nil
}

func ctxWithAuth(companyID, userID uuid.UUID, role string) context.Context {
	return domain.WithAuthContext(context.Background(), &domain.AuthClaims{
		UserID:    userID,
		Role:      role,
		CompanyID: &companyID,
	})
}

func TestEmployeeDocumentOwnershipAndRBAC(t *testing.T) {
	companyID := uuid.New()
	otherCompanyID := uuid.New()
	ownerUserID := uuid.New()
	ownerEmpID := uuid.New()
	otherUserID := uuid.New()
	otherEmpID := uuid.New()
	hcUserID := uuid.New()

	ownerEmp := &domain.EmployeeDetail{ID: ownerEmpID, CompanyID: companyID, UserID: ownerUserID}
	otherEmp := &domain.EmployeeDetail{ID: otherEmpID, CompanyID: companyID, UserID: otherUserID}

	empRepo := &stubDocEmployeeRepo{
		byID: map[uuid.UUID]*domain.EmployeeDetail{
			ownerEmpID: ownerEmp,
			otherEmpID: otherEmp,
		},
		byUserID: map[uuid.UUID]*domain.EmployeeDetail{
			ownerUserID: ownerEmp,
			otherUserID: otherEmp,
		},
	}
	docRepo := newStubEmployeeDocRepo()
	storage := &stubDocStorage{}
	audit := &stubDocAudit{}
	uc := NewEmployeeDocumentUsecase(docRepo, empRepo, storage, audit)

	// another employee cannot access owner's documents
	otherCtx := ctxWithAuth(companyID, otherUserID, domain.RoleEmployee)
	if _, err := uc.ListEmployeeDocuments(otherCtx, ownerEmpID); !errors.Is(err, domain.ErrEmployeeDocumentForbidden) {
		t.Fatalf("expected ErrEmployeeDocumentForbidden for non-owner employee, got %v", err)
	}

	// company admin (non-HC) cannot access another employee's documents
	adminCtx := ctxWithAuth(companyID, otherUserID, domain.RoleAdmin)
	if _, err := uc.ListEmployeeDocuments(adminCtx, ownerEmpID); !errors.Is(err, domain.ErrEmployeeDocumentForbidden) {
		t.Fatalf("expected ErrEmployeeDocumentForbidden for non-HC admin, got %v", err)
	}

	// cross-tenant HC cannot access owner's documents
	crossTenantHCCtx := ctxWithAuth(otherCompanyID, hcUserID, domain.RoleHC)
	if _, err := uc.ListEmployeeDocuments(crossTenantHCCtx, ownerEmpID); !errors.Is(err, domain.ErrEmployeeNotFound) {
		t.Fatalf("expected ErrEmployeeNotFound for cross-tenant HC, got %v", err)
	}

	// owner can upload via UploadMyDocument
	ownerCtx := ctxWithAuth(companyID, ownerUserID, domain.RoleEmployee)
	created, err := uc.UploadMyDocument(ownerCtx, domain.UploadEmployeeDocumentInput{
		DocType:     "ktp",
		Title:       "KTP Pribadi",
		FileContent: bytes.NewReader([]byte("%PDF-1.4 sample")),
		FileSize:    15,
		ContentType: "application/pdf",
	})
	if err != nil {
		t.Fatalf("expected owner upload to succeed, got %v", err)
	}
	if created.DocType != domain.EmployeeDocTypeKTP {
		t.Fatalf("expected normalized doc_type KTP, got %s", created.DocType)
	}
	if created.FileURL == nil || *created.FileURL == "" {
		t.Fatalf("expected presigned file_url on upload response")
	}

	// HC in same company can list and delete owner's document
	hcCtx := ctxWithAuth(companyID, hcUserID, domain.RoleHC)
	docs, err := uc.ListEmployeeDocuments(hcCtx, ownerEmpID)
	if err != nil || len(docs) != 1 {
		t.Fatalf("expected HC to list 1 doc, got len=%d err=%v", len(docs), err)
	}
	if err := uc.DeleteEmployeeDocument(hcCtx, ownerEmpID, created.ID); err != nil {
		t.Fatalf("expected HC delete to succeed, got %v", err)
	}
	if len(storage.deletedKeys) != 1 {
		t.Fatalf("expected 1 R2 delete call, got %d", len(storage.deletedKeys))
	}
	if len(audit.actions) != 2 || audit.actions[0] != "UPLOAD_EMPLOYEE_DOCUMENT" || audit.actions[1] != "DELETE_EMPLOYEE_DOCUMENT" {
		t.Fatalf("unexpected audit actions: %+v", audit.actions)
	}
}

func TestEmployeeDocumentUploadValidation(t *testing.T) {
	companyID := uuid.New()
	userID := uuid.New()
	empID := uuid.New()

	emp := &domain.EmployeeDetail{ID: empID, CompanyID: companyID, UserID: userID}
	empRepo := &stubDocEmployeeRepo{
		byID:     map[uuid.UUID]*domain.EmployeeDetail{empID: emp},
		byUserID: map[uuid.UUID]*domain.EmployeeDetail{userID: emp},
	}
	uc := NewEmployeeDocumentUsecase(newStubEmployeeDocRepo(), empRepo, &stubDocStorage{}, &stubDocAudit{})
	ctx := ctxWithAuth(companyID, userID, domain.RoleEmployee)

	_, err := uc.UploadMyDocument(ctx, domain.UploadEmployeeDocumentInput{
		DocType:     "INVALID_TYPE",
		Title:       "",
		FileContent: bytes.NewReader([]byte("x")),
		FileSize:    1,
		ContentType: "application/pdf",
	})
	var valErr *domain.ValidationError
	if !errors.As(err, &valErr) || valErr.Fields["doc_type"] == "" || valErr.Fields["title"] == "" {
		t.Fatalf("expected ValidationError for doc_type and title, got %v", err)
	}

	_, err = uc.UploadMyDocument(ctx, domain.UploadEmployeeDocumentInput{
		DocType:     "NPWP",
		Title:       "NPWP",
		FileContent: bytes.NewReader([]byte("x")),
		FileSize:    domain.MaxEmployeeDocBytes + 1,
		ContentType: "application/pdf",
	})
	if !errors.Is(err, domain.ErrFileTooLarge) {
		t.Fatalf("expected ErrFileTooLarge, got %v", err)
	}

	_, err = uc.UploadMyDocument(ctx, domain.UploadEmployeeDocumentInput{
		DocType:     "NPWP",
		Title:       "NPWP",
		FileContent: bytes.NewReader([]byte("x")),
		FileSize:    1,
		ContentType: "text/plain",
	})
	if !errors.Is(err, domain.ErrUnsupportedFileType) {
		t.Fatalf("expected ErrUnsupportedFileType, got %v", err)
	}
}
