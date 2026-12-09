package usecase

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

type stubEmployeeContractRepo struct {
	contracts map[uuid.UUID]domain.EmployeeContract
}

func newStubEmployeeContractRepo() *stubEmployeeContractRepo {
	return &stubEmployeeContractRepo{
		contracts: make(map[uuid.UUID]domain.EmployeeContract),
	}
}

func (r *stubEmployeeContractRepo) ListByEmployee(_ context.Context, companyID, employeeID uuid.UUID) ([]domain.EmployeeContract, error) {
	var out []domain.EmployeeContract
	for _, c := range r.contracts {
		if c.CompanyID == companyID && c.EmployeeID == employeeID {
			out = append(out, c)
		}
	}
	return out, nil
}

func (r *stubEmployeeContractRepo) ListExpiring(_ context.Context, companyID uuid.UUID, maxEndDate time.Time) ([]domain.EmployeeContract, error) {
	maxStr := maxEndDate.Format("2006-01-02")
	var out []domain.EmployeeContract
	for _, c := range r.contracts {
		if c.CompanyID == companyID && c.Status == domain.ContractStatusActive && c.EndDate != nil && *c.EndDate <= maxStr {
			out = append(out, c)
		}
	}
	return out, nil
}

func (r *stubEmployeeContractRepo) GetByID(_ context.Context, companyID, employeeID, contractID uuid.UUID) (*domain.EmployeeContract, error) {
	c, ok := r.contracts[contractID]
	if !ok || c.CompanyID != companyID || c.EmployeeID != employeeID {
		return nil, domain.ErrEmployeeContractNotFound
	}
	copyC := c
	return &copyC, nil
}

func (r *stubEmployeeContractRepo) Create(_ context.Context, contract *domain.EmployeeContract) (*domain.EmployeeContract, error) {
	created := *contract
	if created.ID == uuid.Nil {
		created.ID = uuid.New()
	}
	now := time.Now().UTC()
	created.CreatedAt = now
	created.UpdatedAt = now
	r.contracts[created.ID] = created
	return &created, nil
}

func (r *stubEmployeeContractRepo) Update(_ context.Context, contract *domain.EmployeeContract) (*domain.EmployeeContract, error) {
	existing, ok := r.contracts[contract.ID]
	if !ok || existing.CompanyID != contract.CompanyID || existing.EmployeeID != contract.EmployeeID {
		return nil, domain.ErrEmployeeContractNotFound
	}
	updated := *contract
	updated.CreatedBy = existing.CreatedBy
	updated.CreatedAt = existing.CreatedAt
	updated.UpdatedAt = time.Now().UTC()
	r.contracts[updated.ID] = updated
	return &updated, nil
}

func (r *stubEmployeeContractRepo) UpdateDocumentKey(_ context.Context, companyID, employeeID, contractID uuid.UUID, documentKey *string) (*domain.EmployeeContract, error) {
	existing, ok := r.contracts[contractID]
	if !ok || existing.CompanyID != companyID || existing.EmployeeID != employeeID {
		return nil, domain.ErrEmployeeContractNotFound
	}
	existing.DocumentKey = documentKey
	existing.UpdatedAt = time.Now().UTC()
	r.contracts[contractID] = existing
	copyC := existing
	return &copyC, nil
}

func (r *stubEmployeeContractRepo) Delete(_ context.Context, companyID, employeeID, contractID uuid.UUID) (*domain.EmployeeContract, error) {
	existing, ok := r.contracts[contractID]
	if !ok || existing.CompanyID != companyID || existing.EmployeeID != employeeID {
		return nil, domain.ErrEmployeeContractNotFound
	}
	delete(r.contracts, contractID)
	copyC := existing
	return &copyC, nil
}

func TestEmployeeContractRBACAndTenantIsolation(t *testing.T) {
	companyID := uuid.New()
	otherCompanyID := uuid.New()
	hcUserID := uuid.New()
	empUserID := uuid.New()
	empID := uuid.New()

	emp := &domain.EmployeeDetail{ID: empID, CompanyID: companyID, UserID: empUserID}
	empRepo := &stubDocEmployeeRepo{
		byID:     map[uuid.UUID]*domain.EmployeeDetail{empID: emp},
		byUserID: map[uuid.UUID]*domain.EmployeeDetail{empUserID: emp},
	}
	contractRepo := newStubEmployeeContractRepo()
	storage := &stubDocStorage{}
	audit := &stubDocAudit{}
	uc := NewEmployeeContractUsecase(contractRepo, empRepo, storage, audit)

	// employee and admin cannot manage or list another employee's contracts or expiring list
	empCtx := ctxWithAuth(companyID, empUserID, domain.RoleEmployee)
	if _, err := uc.ListEmployeeContracts(empCtx, empID); !errors.Is(err, domain.ErrEmployeeContractForbidden) {
		t.Fatalf("expected ErrEmployeeContractForbidden for employee, got %v", err)
	}
	if _, err := uc.ListExpiringContracts(empCtx, 30); !errors.Is(err, domain.ErrEmployeeContractForbidden) {
		t.Fatalf("expected ErrEmployeeContractForbidden for employee on expiring, got %v", err)
	}
	adminCtx := ctxWithAuth(companyID, uuid.New(), domain.RoleAdmin)
	if _, err := uc.CreateEmployeeContract(adminCtx, empID, domain.UpsertEmployeeContractInput{
		ContractType:   domain.ContractTypePKWTT,
		ContractNumber: "CTR-001",
		StartDate:      "2026-01-01",
	}); !errors.Is(err, domain.ErrEmployeeContractForbidden) {
		t.Fatalf("expected ErrEmployeeContractForbidden for admin create, got %v", err)
	}

	// cross-tenant HC cannot access employee
	crossHCCtx := ctxWithAuth(otherCompanyID, hcUserID, domain.RoleHC)
	if _, err := uc.ListEmployeeContracts(crossHCCtx, empID); !errors.Is(err, domain.ErrEmployeeNotFound) {
		t.Fatalf("expected ErrEmployeeNotFound for cross-tenant HC, got %v", err)
	}

	// same-tenant HC can create contract with PDF and employee can read-own
	hcCtx := ctxWithAuth(companyID, hcUserID, domain.RoleHC)
	endSoon := uc.todayWIB().AddDate(0, 0, 14).Format("2006-01-02")
	created, err := uc.CreateEmployeeContract(hcCtx, empID, domain.UpsertEmployeeContractInput{
		ContractType:   "pkwt",
		ContractNumber: "PKWT/2026/001",
		StartDate:      "2026-01-01",
		EndDate:        &endSoon,
		FileContent:    bytes.NewReader([]byte("%PDF-1.4 contract")),
		FileSize:       17,
		ContentType:    "application/pdf",
	})
	if err != nil {
		t.Fatalf("expected HC create to succeed, got %v", err)
	}
	if created.ContractType != domain.ContractTypePKWT || created.DocumentURL == nil || *created.DocumentURL == "" {
		t.Fatalf("expected normalized PKWT and presigned document_url, got %+v", created)
	}

	myContracts, err := uc.ListMyContracts(empCtx)
	if err != nil || len(myContracts) != 1 {
		t.Fatalf("expected employee to read 1 own contract, got len=%d err=%v", len(myContracts), err)
	}

	expiring, err := uc.ListExpiringContracts(hcCtx, 30)
	if err != nil || len(expiring) != 1 {
		t.Fatalf("expected 1 expiring contract within 30 days, got len=%d err=%v", len(expiring), err)
	}

	if err := uc.DeleteEmployeeContract(hcCtx, empID, created.ID); err != nil {
		t.Fatalf("expected HC delete to succeed, got %v", err)
	}
	if len(storage.deletedKeys) != 1 {
		t.Fatalf("expected 1 R2 delete call, got %d", len(storage.deletedKeys))
	}
	if len(audit.actions) != 2 || audit.actions[0] != "CREATE_EMPLOYEE_CONTRACT" || audit.actions[1] != "DELETE_EMPLOYEE_CONTRACT" {
		t.Fatalf("unexpected audit actions: %+v", audit.actions)
	}
}

func TestEmployeeContractValidation(t *testing.T) {
	companyID := uuid.New()
	hcUserID := uuid.New()
	empID := uuid.New()
	emp := &domain.EmployeeDetail{ID: empID, CompanyID: companyID, UserID: uuid.New()}
	empRepo := &stubDocEmployeeRepo{
		byID: map[uuid.UUID]*domain.EmployeeDetail{empID: emp},
	}
	uc := NewEmployeeContractUsecase(newStubEmployeeContractRepo(), empRepo, &stubDocStorage{}, &stubDocAudit{})
	hcCtx := ctxWithAuth(companyID, hcUserID, domain.RoleHC)

	// PKWT without end_date fails validation
	_, err := uc.CreateEmployeeContract(hcCtx, empID, domain.UpsertEmployeeContractInput{
		ContractType:   domain.ContractTypePKWT,
		ContractNumber: "PKWT-001",
		StartDate:      "2026-01-01",
	})
	var valErr *domain.ValidationError
	if !errors.As(err, &valErr) || valErr.Fields["end_date"] == "" {
		t.Fatalf("expected end_date validation error for PKWT, got %v", err)
	}

	// PKWTT without end_date succeeds
	created, err := uc.CreateEmployeeContract(hcCtx, empID, domain.UpsertEmployeeContractInput{
		ContractType:   domain.ContractTypePKWTT,
		ContractNumber: "PKWTT-001",
		StartDate:      "2026-01-01",
	})
	if err != nil {
		t.Fatalf("expected PKWTT without end_date to succeed, got %v", err)
	}
	if created.EndDate != nil {
		t.Fatalf("expected nil end_date for PKWTT, got %v", *created.EndDate)
	}
}
