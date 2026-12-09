package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

func TestCalculateEffectiveWorkingDays(t *testing.T) {
	loc := time.FixedZone("WIB", 7*3600)
	date := func(y int, m time.Month, d int) time.Time {
		return time.Date(y, m, d, 12, 0, 0, 0, loc)
	}

	t.Run("five day week skips weekend", func(t *testing.T) {
		// mon 2026-03-02 .. fri 2026-03-06 => 5 working days
		got, err := domain.CalculateEffectiveWorkingDays(
			date(2026, 3, 2),
			date(2026, 3, 6),
			5,
			nil,
		)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got != 5 {
			t.Fatalf("expected 5 working days, got %d", got)
		}
	})

	t.Run("six day week counts saturday", func(t *testing.T) {
		// mon 2026-03-02 .. sat 2026-03-07 => 6 working days (sun excluded)
		got, err := domain.CalculateEffectiveWorkingDays(
			date(2026, 3, 2),
			date(2026, 3, 7),
			6,
			nil,
		)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got != 6 {
			t.Fatalf("expected 6 working days, got %d", got)
		}

		fiveDay, err := domain.CalculateEffectiveWorkingDays(
			date(2026, 3, 2),
			date(2026, 3, 7),
			5,
			nil,
		)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if fiveDay != 5 {
			t.Fatalf("expected 5 working days for 5-day week, got %d", fiveDay)
		}
	})

	t.Run("midweek holiday reduces count without double counting weekend holiday", func(t *testing.T) {
		// wed holiday removes one weekday; saturday holiday is already non-working for 5-day week
		got, err := domain.CalculateEffectiveWorkingDays(
			date(2026, 3, 2),
			date(2026, 3, 6),
			5,
			[]time.Time{date(2026, 3, 4), date(2026, 3, 7)},
		)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got != 4 {
			t.Fatalf("expected 4 working days after midweek holiday, got %d", got)
		}
	})

	t.Run("reject zero working days", func(t *testing.T) {
		_, err := domain.CalculateEffectiveWorkingDays(
			date(2026, 3, 7),
			date(2026, 3, 8),
			5,
			nil,
		)
		if !errors.Is(err, domain.ErrLeaveZeroWorkingDays) {
			t.Fatalf("expected ErrLeaveZeroWorkingDays, got %v", err)
		}
	})

	t.Run("reject inverted range", func(t *testing.T) {
		_, err := domain.CalculateEffectiveWorkingDays(
			date(2026, 3, 10),
			date(2026, 3, 2),
			5,
			nil,
		)
		if !errors.Is(err, domain.ErrLeaveInvalidDateRange) {
			t.Fatalf("expected ErrLeaveInvalidDateRange, got %v", err)
		}
	})
}

func TestSubmitLeave_RejectsInsufficientBalanceAndOverlap(t *testing.T) {
	companyID := uuid.New()
	userID := uuid.New()
	employeeID := uuid.New()
	leaveTypeID := uuid.New()

	repo := newMemoryLeaveRepo(companyID, 5)
	repo.balances[balanceKey{employeeID, leaveTypeID, 2026}] = domain.LeaveBalance{
		ID:            uuid.New(),
		CompanyID:     companyID,
		EmployeeID:    employeeID,
		LeaveTypeID:   leaveTypeID,
		LeaveTypeName: "Annual Leave",
		PeriodYear:    2026,
		Balance:       2,
		Used:          0,
	}

	managerID := uuid.New()
	empRepo := &memoryEmployeeRepo{
		byUser: map[uuid.UUID]*domain.EmployeeDetail{
			userID: {
				ID:          employeeID,
				CompanyID:   companyID,
				UserID:      userID,
				Status:      domain.EmployeeStatusActive,
				ReportsToID: &managerID,
			},
		},
	}

	uc := NewLeaveUsecase(repo, empRepo, nil, nil, nil)
	ctx := domain.WithAuthContext(context.Background(), &domain.AuthClaims{
		UserID:    userID,
		CompanyID: &companyID,
		Role:      domain.RoleEmployee,
	})

	_, err := uc.SubmitLeave(ctx, domain.SubmitLeaveInput{
		LeaveTypeID: leaveTypeID,
		StartDate:   "2026-03-02",
		EndDate:     "2026-03-06", // 5 working days > balance 2
		Reason:      "family event",
	})
	if !errors.Is(err, domain.ErrLeaveInsufficientBalance) {
		t.Fatalf("expected insufficient balance error, got %v", err)
	}

	repo.balances[balanceKey{employeeID, leaveTypeID, 2026}] = domain.LeaveBalance{
		ID:            uuid.New(),
		CompanyID:     companyID,
		EmployeeID:    employeeID,
		LeaveTypeID:   leaveTypeID,
		LeaveTypeName: "Annual Leave",
		PeriodYear:    2026,
		Balance:       12,
		Used:          0,
	}
	repo.requests = []domain.LeaveRequest{{
		ID:          uuid.New(),
		CompanyID:   companyID,
		EmployeeID:  employeeID,
		LeaveTypeID: leaveTypeID,
		StartDate:   "2026-03-04",
		EndDate:     "2026-03-05",
		TotalDays:   2,
		Status:      domain.LeaveStatusPending,
	}}

	_, err = uc.SubmitLeave(ctx, domain.SubmitLeaveInput{
		LeaveTypeID: leaveTypeID,
		StartDate:   "2026-03-02",
		EndDate:     "2026-03-06",
		Reason:      "family event",
	})
	if !errors.Is(err, domain.ErrLeaveDateOverlap) {
		t.Fatalf("expected overlap error, got %v", err)
	}
}

func TestSubmitLeave_RejectsWhenPendingReservesExceedBalance(t *testing.T) {
	companyID := uuid.New()
	userID := uuid.New()
	employeeID := uuid.New()
	leaveTypeID := uuid.New()

	repo := newMemoryLeaveRepo(companyID, 5)
	repo.balances[balanceKey{employeeID, leaveTypeID, 2026}] = domain.LeaveBalance{
		ID: uuid.New(), CompanyID: companyID, EmployeeID: employeeID, LeaveTypeID: leaveTypeID,
		LeaveTypeName: "Annual Leave", PeriodYear: 2026, Balance: 3, Used: 0,
	}
	repo.requests = []domain.LeaveRequest{{
		ID: uuid.New(), CompanyID: companyID, EmployeeID: employeeID, LeaveTypeID: leaveTypeID,
		StartDate: "2026-03-02", EndDate: "2026-03-03", TotalDays: 2, Status: domain.LeaveStatusPending,
	}}

	managerID := uuid.New()
	empRepo := &memoryEmployeeRepo{
		byUser: map[uuid.UUID]*domain.EmployeeDetail{
			userID: {ID: employeeID, CompanyID: companyID, UserID: userID, Status: domain.EmployeeStatusActive, ReportsToID: &managerID},
		},
	}
	uc := NewLeaveUsecase(repo, empRepo, nil, nil, nil)
	ctx := domain.WithAuthContext(context.Background(), &domain.AuthClaims{
		UserID: userID, CompanyID: &companyID, Role: domain.RoleEmployee,
	})

	// 2 pending + 2 requested = 4 > balance 3
	_, err := uc.SubmitLeave(ctx, domain.SubmitLeaveInput{
		LeaveTypeID: leaveTypeID,
		StartDate:   "2026-03-09",
		EndDate:     "2026-03-10",
		Reason:      "extra leave",
	})
	if !errors.Is(err, domain.ErrLeaveInsufficientBalance) {
		t.Fatalf("expected insufficient balance due to pending reserve, got %v", err)
	}
}

func TestSubmitLeave_RequiresReportsTo(t *testing.T) {
	companyID := uuid.New()
	leaveTypeID := uuid.New()
	zeroID := uuid.Nil

	cases := []struct {
		name      string
		reportsTo *uuid.UUID
	}{
		{name: "nil reports_to", reportsTo: nil},
		{name: "zero uuid reports_to", reportsTo: &zeroID},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			userID := uuid.New()
			employeeID := uuid.New()
			repo := newMemoryLeaveRepo(companyID, 5)
			repo.balances[balanceKey{employeeID, leaveTypeID, 2026}] = domain.LeaveBalance{
				ID: uuid.New(), CompanyID: companyID, EmployeeID: employeeID, LeaveTypeID: leaveTypeID,
				PeriodYear: 2026, Balance: 12, Used: 0,
			}
			empRepo := &memoryEmployeeRepo{
				byUser: map[uuid.UUID]*domain.EmployeeDetail{
					userID: {ID: employeeID, CompanyID: companyID, UserID: userID, Status: domain.EmployeeStatusActive, ReportsToID: tc.reportsTo},
				},
			}
			uc := NewLeaveUsecase(repo, empRepo, nil, nil, nil)
			ctx := domain.WithAuthContext(context.Background(), &domain.AuthClaims{
				UserID: userID, CompanyID: &companyID, Role: domain.RoleHC,
			})

			_, err := uc.SubmitLeave(ctx, domain.SubmitLeaveInput{
				LeaveTypeID: leaveTypeID,
				StartDate:   "2026-03-02",
				EndDate:     "2026-03-03",
				Reason:      "family event",
			})
			if !errors.Is(err, domain.ErrReportsToRequired) {
				t.Fatalf("expected ErrReportsToRequired, got %v", err)
			}
			if len(repo.requests) != 0 {
				t.Fatalf("expected no leave request written, got %d", len(repo.requests))
			}
		})
	}
}

func TestReviewLeave_ManagerHCAndForbidden(t *testing.T) {
	companyID := uuid.New()
	managerUserID := uuid.New()
	managerEmpID := uuid.New()
	employeeUserID := uuid.New()
	employeeID := uuid.New()
	strangerUserID := uuid.New()
	strangerEmpID := uuid.New()
	hcUserID := uuid.New()
	hcEmpID := uuid.New()
	leaveTypeID := uuid.New()

	repo := newMemoryLeaveRepo(companyID, 5)
	repo.balances[balanceKey{employeeID, leaveTypeID, 2026}] = domain.LeaveBalance{
		ID:            uuid.New(),
		CompanyID:     companyID,
		EmployeeID:    employeeID,
		LeaveTypeID:   leaveTypeID,
		LeaveTypeName: "Annual Leave",
		PeriodYear:    2026,
		Balance:       12,
		Used:          1,
	}

	requestID := uuid.New()
	reportsTo := managerEmpID
	repo.requests = []domain.LeaveRequest{{
		ID:                  requestID,
		CompanyID:           companyID,
		EmployeeID:          employeeID,
		EmployeeReportsToID: &reportsTo,
		LeaveTypeID:         leaveTypeID,
		StartDate:           "2026-03-02",
		EndDate:             "2026-03-03",
		TotalDays:           2,
		Reason:              "personal",
		Status:              domain.LeaveStatusPending,
	}}

	empRepo := &memoryEmployeeRepo{
		byUser: map[uuid.UUID]*domain.EmployeeDetail{
			managerUserID: {
				ID: managerEmpID, CompanyID: companyID, UserID: managerUserID, Status: domain.EmployeeStatusActive,
			},
			employeeUserID: {
				ID: employeeID, CompanyID: companyID, UserID: employeeUserID, Status: domain.EmployeeStatusActive, ReportsToID: &reportsTo,
			},
			strangerUserID: {
				ID: strangerEmpID, CompanyID: companyID, UserID: strangerUserID, Status: domain.EmployeeStatusActive,
			},
			hcUserID: {
				ID: hcEmpID, CompanyID: companyID, UserID: hcUserID, Status: domain.EmployeeStatusActive,
			},
		},
	}
	uc := NewLeaveUsecase(repo, empRepo, nil, nil, nil)

	t.Run("direct manager can approve and deducts balance", func(t *testing.T) {
		ctx := domain.WithAuthContext(context.Background(), &domain.AuthClaims{
			UserID: managerUserID, CompanyID: &companyID, Role: domain.RoleEmployee,
		})
		reviewed, err := uc.ReviewLeave(ctx, requestID, domain.ReviewLeaveInput{Decision: domain.LeaveStatusApproved})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if reviewed.Status != domain.LeaveStatusApproved {
			t.Fatalf("expected APPROVED, got %s", reviewed.Status)
		}
		bal := repo.balances[balanceKey{employeeID, leaveTypeID, 2026}]
		if bal.Used != 3 {
			t.Fatalf("expected used=3 after approval, got %d", bal.Used)
		}
	})

	t.Run("non manager non hc is forbidden", func(t *testing.T) {
		reqID := uuid.New()
		repo.requests = append(repo.requests, domain.LeaveRequest{
			ID:                  reqID,
			CompanyID:           companyID,
			EmployeeID:          employeeID,
			EmployeeReportsToID: &reportsTo,
			LeaveTypeID:         leaveTypeID,
			StartDate:           "2026-04-01",
			EndDate:             "2026-04-01",
			TotalDays:           1,
			Status:              domain.LeaveStatusPending,
		})

		ctx := domain.WithAuthContext(context.Background(), &domain.AuthClaims{
			UserID: strangerUserID, CompanyID: &companyID, Role: domain.RoleEmployee,
		})
		_, err := uc.ReviewLeave(ctx, reqID, domain.ReviewLeaveInput{Decision: domain.LeaveStatusApproved})
		if !errors.Is(err, domain.ErrLeaveNotAllowed) {
			t.Fatalf("expected ErrLeaveNotAllowed, got %v", err)
		}
	})

	t.Run("self review is forbidden", func(t *testing.T) {
		selfReqID := uuid.New()
		repo.requests = append(repo.requests, domain.LeaveRequest{
			ID:                  selfReqID,
			CompanyID:           companyID,
			EmployeeID:          employeeID,
			EmployeeReportsToID: &reportsTo,
			LeaveTypeID:         leaveTypeID,
			StartDate:           "2026-06-01",
			EndDate:             "2026-06-01",
			TotalDays:           1,
			Status:              domain.LeaveStatusPending,
		})

		ctx := domain.WithAuthContext(context.Background(), &domain.AuthClaims{
			UserID: employeeUserID, CompanyID: &companyID, Role: domain.RoleEmployee,
		})
		_, err := uc.ReviewLeave(ctx, selfReqID, domain.ReviewLeaveInput{Decision: domain.LeaveStatusApproved})
		if !errors.Is(err, domain.ErrLeaveSelfReview) {
			t.Fatalf("expected ErrLeaveSelfReview, got %v", err)
		}
	})

	t.Run("hc approves when reports_to is nil and deducts balance", func(t *testing.T) {
		orphanEmpID := uuid.New()
		orphanReqID := uuid.New()
		repo.balances[balanceKey{orphanEmpID, leaveTypeID, 2026}] = domain.LeaveBalance{
			ID: uuid.New(), CompanyID: companyID, EmployeeID: orphanEmpID, LeaveTypeID: leaveTypeID,
			PeriodYear: 2026, Balance: 10, Used: 0,
		}
		repo.requests = append(repo.requests, domain.LeaveRequest{
			ID:                  orphanReqID,
			CompanyID:           companyID,
			EmployeeID:          orphanEmpID,
			EmployeeReportsToID: nil,
			LeaveTypeID:         leaveTypeID,
			StartDate:           "2026-05-04",
			EndDate:             "2026-05-05",
			TotalDays:           2,
			Status:              domain.LeaveStatusPending,
		})

		ctx := domain.WithAuthContext(context.Background(), &domain.AuthClaims{
			UserID: hcUserID, CompanyID: &companyID, Role: domain.RoleHC,
		})
		reviewed, err := uc.ReviewLeave(ctx, orphanReqID, domain.ReviewLeaveInput{Decision: domain.LeaveStatusApproved})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if reviewed.Status != domain.LeaveStatusApproved {
			t.Fatalf("expected APPROVED, got %s", reviewed.Status)
		}
		bal := repo.balances[balanceKey{orphanEmpID, leaveTypeID, 2026}]
		if bal.Used != 2 {
			t.Fatalf("expected used=2 after hc approval, got %d", bal.Used)
		}
	})
}

type balanceKey struct {
	employeeID  uuid.UUID
	leaveTypeID uuid.UUID
	periodYear  int
}

type memoryLeaveRepo struct {
	companyID uuid.UUID
	workDays  int
	holidays  []time.Time
	balances  map[balanceKey]domain.LeaveBalance
	requests  []domain.LeaveRequest
}

func newMemoryLeaveRepo(companyID uuid.UUID, workDays int) *memoryLeaveRepo {
	return &memoryLeaveRepo{
		companyID: companyID,
		workDays:  workDays,
		balances:  make(map[balanceKey]domain.LeaveBalance),
		requests:  make([]domain.LeaveRequest, 0),
	}
}

func (m *memoryLeaveRepo) GetCompanyWorkDaysPerWeek(ctx context.Context, companyID uuid.UUID) (int, error) {
	return m.workDays, nil
}

func (m *memoryLeaveRepo) ListHolidayDatesInRange(ctx context.Context, companyID uuid.UUID, startDate, endDate string) ([]time.Time, error) {
	return append([]time.Time(nil), m.holidays...), nil
}

func (m *memoryLeaveRepo) GetOrInitBalances(ctx context.Context, companyID, employeeID uuid.UUID, periodYear int) ([]domain.LeaveBalance, error) {
	items := make([]domain.LeaveBalance, 0)
	for key, bal := range m.balances {
		if key.employeeID == employeeID && key.periodYear == periodYear {
			bal.Remaining = domain.RemainingBalance(bal.Balance, bal.Used)
			items = append(items, bal)
		}
	}
	return items, nil
}

func (m *memoryLeaveRepo) AllocateBalancesForCompany(ctx context.Context, companyID uuid.UUID, periodYear int) (int, int, error) {
	return 0, 0, nil
}

func (m *memoryLeaveRepo) GetLeaveBalance(ctx context.Context, companyID, employeeID, leaveTypeID uuid.UUID, periodYear int) (*domain.LeaveBalance, error) {
	bal, ok := m.balances[balanceKey{employeeID, leaveTypeID, periodYear}]
	if !ok {
		return nil, domain.ErrLeaveBalanceNotFound
	}
	bal.Remaining = domain.RemainingBalance(bal.Balance, bal.Used)
	return &bal, nil
}

func (m *memoryLeaveRepo) SumPendingDays(ctx context.Context, companyID, employeeID, leaveTypeID uuid.UUID, periodYear int) (int, error) {
	total := 0
	for _, req := range m.requests {
		if req.EmployeeID != employeeID || req.LeaveTypeID != leaveTypeID || req.Status != domain.LeaveStatusPending {
			continue
		}
		start, err := domain.ParseLeaveDate(req.StartDate)
		if err != nil {
			continue
		}
		if start.Year() == periodYear {
			total += req.TotalDays
		}
	}
	return total, nil
}

func (m *memoryLeaveRepo) HasOverlappingLeave(ctx context.Context, companyID, employeeID uuid.UUID, startDate, endDate string) (bool, error) {
	for _, req := range m.requests {
		if req.EmployeeID != employeeID {
			continue
		}
		if req.Status != domain.LeaveStatusPending && req.Status != domain.LeaveStatusApproved {
			continue
		}
		if req.StartDate <= endDate && req.EndDate >= startDate {
			return true, nil
		}
	}
	return false, nil
}

func (m *memoryLeaveRepo) CreateLeaveRequest(ctx context.Context, req *domain.LeaveRequest) (*domain.LeaveRequest, error) {
	created := *req
	created.ID = uuid.New()
	created.CreatedAt = time.Now()
	m.requests = append(m.requests, created)
	return &created, nil
}

func (m *memoryLeaveRepo) GetLeaveRequestByID(ctx context.Context, companyID, requestID uuid.UUID) (*domain.LeaveRequest, error) {
	for i := range m.requests {
		if m.requests[i].ID == requestID && m.requests[i].CompanyID == companyID {
			cp := m.requests[i]
			return &cp, nil
		}
	}
	return nil, domain.ErrLeaveRequestNotFound
}

func (m *memoryLeaveRepo) ListMyLeaves(ctx context.Context, companyID, employeeID uuid.UUID, year *int) ([]domain.LeaveRequest, error) {
	return nil, nil
}

func (m *memoryLeaveRepo) ListApprovalQueue(ctx context.Context, companyID, reviewerEmployeeID uuid.UUID, isHC bool, filter domain.LeaveApprovalFilter) ([]domain.LeaveRequest, error) {
	return nil, nil
}

func (m *memoryLeaveRepo) ApproveLeaveTx(ctx context.Context, companyID, requestID, approverEmployeeID uuid.UUID) (*domain.LeaveRequest, error) {
	for i := range m.requests {
		req := &m.requests[i]
		if req.ID != requestID || req.CompanyID != companyID {
			continue
		}
		if req.Status != domain.LeaveStatusPending {
			return nil, domain.ErrLeaveAlreadyReviewed
		}
		start, err := domain.ParseLeaveDate(req.StartDate)
		if err != nil {
			return nil, err
		}
		key := balanceKey{req.EmployeeID, req.LeaveTypeID, start.Year()}
		bal, ok := m.balances[key]
		if !ok {
			return nil, domain.ErrLeaveBalanceNotFound
		}
		if bal.Balance-bal.Used < req.TotalDays {
			return nil, domain.ErrLeaveInsufficientBalance
		}
		bal.Used += req.TotalDays
		m.balances[key] = bal
		now := time.Now()
		req.Status = domain.LeaveStatusApproved
		req.ApprovedBy = &approverEmployeeID
		req.ActionAt = &now
		cp := *req
		return &cp, nil
	}
	return nil, domain.ErrLeaveRequestNotFound
}

func (m *memoryLeaveRepo) RejectOrCancelLeave(ctx context.Context, companyID, requestID uuid.UUID, newStatus string, actorEmployeeID *uuid.UUID, reviewNote *string) (*domain.LeaveRequest, error) {
	for i := range m.requests {
		req := &m.requests[i]
		if req.ID != requestID || req.CompanyID != companyID {
			continue
		}
		if req.Status != domain.LeaveStatusPending {
			return nil, domain.ErrLeaveAlreadyReviewed
		}
		now := time.Now()
		req.Status = newStatus
		if newStatus == domain.LeaveStatusRejected {
			req.ApprovedBy = actorEmployeeID
			req.ReviewNote = reviewNote
		} else {
			req.ApprovedBy = nil
		}
		req.ActionAt = &now
		cp := *req
		return &cp, nil
	}
	return nil, domain.ErrLeaveRequestNotFound
}

type memoryEmployeeRepo struct {
	byUser map[uuid.UUID]*domain.EmployeeDetail
}

func (m *memoryEmployeeRepo) ListEmployees(ctx context.Context, companyID uuid.UUID, filter domain.EmployeeListFilter) ([]domain.EmployeeListItem, int64, error) {
	return nil, 0, nil
}
func (m *memoryEmployeeRepo) ListDirectReports(ctx context.Context, companyID, managerEmployeeID uuid.UUID) ([]domain.EmployeeListItem, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) GetEmployeeByID(ctx context.Context, companyID, employeeID uuid.UUID, includeSalary bool) (*domain.EmployeeDetail, error) {
	return nil, domain.ErrEmployeeNotFound
}
func (m *memoryEmployeeRepo) GetEmployeeByUserID(ctx context.Context, companyID, userID uuid.UUID) (*domain.EmployeeDetail, error) {
	if emp, ok := m.byUser[userID]; ok {
		cp := *emp
		return &cp, nil
	}
	return nil, domain.ErrEmployeeNotFound
}
func (m *memoryEmployeeRepo) GetFacePhotoURL(ctx context.Context, companyID, employeeID uuid.UUID) (*string, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) ValidateRelations(ctx context.Context, companyID, branchID, departmentID, positionID, shiftID uuid.UUID, reportsToID *uuid.UUID) (map[string]string, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) CreateEmployeeWithAccount(ctx context.Context, companyID uuid.UUID, input domain.CreateEmployeeInput, passwordHash string) (*domain.EmployeeDetail, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) UpdateEmployee(ctx context.Context, companyID, employeeID uuid.UUID, input domain.UpdateEmployeeInput) (*domain.EmployeeDetail, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) DeleteEmployee(ctx context.Context, companyID, employeeID uuid.UUID) (*string, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) UpsertBankTax(ctx context.Context, companyID, employeeID uuid.UUID, input domain.UpsertBankTaxInput) (*domain.EmployeeBankTax, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) GetSalary(ctx context.Context, companyID, employeeID uuid.UUID) (*domain.EmployeeSalary, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) UpsertSalary(ctx context.Context, companyID, employeeID uuid.UUID, input domain.UpsertSalaryInput) (*domain.EmployeeSalary, error) {
	return nil, nil
}
func (m *memoryEmployeeRepo) UpdateFaceBiometric(ctx context.Context, companyID, employeeID uuid.UUID, embeddingJSON []byte, photoURL string) error {
	return nil
}
func (m *memoryEmployeeRepo) ClearFaceBiometric(ctx context.Context, companyID, employeeID uuid.UUID) (*string, bool, error) {
	return nil, false, nil
}
