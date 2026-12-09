package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type LeaveRepository struct {
	pool *pgxpool.Pool
}

var _ domain.LeaveRepository = (*LeaveRepository)(nil)

func NewLeaveRepository(pool *pgxpool.Pool) *LeaveRepository {
	return &LeaveRepository{pool: pool}
}

func (r *LeaveRepository) GetCompanyWorkDaysPerWeek(ctx context.Context, companyID uuid.UUID) (int, error) {
	if companyID == uuid.Nil {
		return 0, domain.ErrTenantContextRequired
	}

	var workDays int
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(work_days_per_week, 5)
		FROM company_settings
		WHERE company_id = $1
	`, companyID).Scan(&workDays)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 5, nil
		}
		return 0, fmt.Errorf("get company work days: %w", err)
	}
	return workDays, nil
}

func (r *LeaveRepository) ListHolidayDatesInRange(
	ctx context.Context,
	companyID uuid.UUID,
	startDate, endDate string,
) ([]time.Time, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, `
		SELECT holiday_date
		FROM holidays
		WHERE company_id = $1
		  AND holiday_date >= $2::date
		  AND holiday_date <= $3::date
		ORDER BY holiday_date
	`, companyID, startDate, endDate)
	if err != nil {
		return nil, fmt.Errorf("list holidays in range: %w", err)
	}
	defer rows.Close()

	items := make([]time.Time, 0)
	for rows.Next() {
		var d time.Time
		if err := rows.Scan(&d); err != nil {
			return nil, fmt.Errorf("scan holiday date: %w", err)
		}
		items = append(items, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate holiday dates: %w", err)
	}
	return items, nil
}

func (r *LeaveRepository) GetOrInitBalances(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	periodYear int,
) ([]domain.LeaveBalance, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	// lazy-init missing leave_type rows for the employee/year without overwriting used quotas
	_, err := r.pool.Exec(ctx, `
		INSERT INTO leave_balances (company_id, employee_id, leave_type_id, period_year, balance, used)
		SELECT $1, $2, lt.id, $3, lt.default_quota, 0
		FROM leave_types lt
		WHERE lt.company_id = $1
		ON CONFLICT (employee_id, leave_type_id, period_year) DO NOTHING
	`, companyID, employeeID, periodYear)
	if err != nil {
		return nil, fmt.Errorf("lazy init leave balances: %w", err)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			lb.id,
			lb.company_id,
			lb.employee_id,
			lb.leave_type_id,
			lt.name,
			lb.period_year,
			lb.balance,
			lb.used,
			lb.created_at
		FROM leave_balances lb
		INNER JOIN leave_types lt ON lt.id = lb.leave_type_id AND lt.company_id = lb.company_id
		WHERE lb.company_id = $1
		  AND lb.employee_id = $2
		  AND lb.period_year = $3
		ORDER BY lt.name
	`, companyID, employeeID, periodYear)
	if err != nil {
		return nil, fmt.Errorf("list leave balances: %w", err)
	}
	defer rows.Close()

	return scanLeaveBalances(rows)
}

func (r *LeaveRepository) AllocateBalancesForCompany(
	ctx context.Context,
	companyID uuid.UUID,
	periodYear int,
) (int, int, error) {
	if companyID == uuid.Nil {
		return 0, 0, domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `
		INSERT INTO leave_balances (company_id, employee_id, leave_type_id, period_year, balance, used)
		SELECT e.company_id, e.id, lt.id, $2, lt.default_quota, 0
		FROM employees e
		CROSS JOIN leave_types lt
		WHERE e.company_id = $1
		  AND lt.company_id = $1
		  AND e.status = 'ACTIVE'
		ON CONFLICT (employee_id, leave_type_id, period_year) DO NOTHING
	`, companyID, periodYear)
	if err != nil {
		return 0, 0, fmt.Errorf("allocate leave balances: %w", err)
	}

	var employeeCount int
	if err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM employees
		WHERE company_id = $1 AND status = 'ACTIVE'
	`, companyID).Scan(&employeeCount); err != nil {
		return 0, 0, fmt.Errorf("count active employees: %w", err)
	}

	return int(tag.RowsAffected()), employeeCount, nil
}

func (r *LeaveRepository) GetLeaveBalance(
	ctx context.Context,
	companyID, employeeID, leaveTypeID uuid.UUID,
	periodYear int,
) (*domain.LeaveBalance, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var bal domain.LeaveBalance
	err := r.pool.QueryRow(ctx, `
		SELECT
			lb.id,
			lb.company_id,
			lb.employee_id,
			lb.leave_type_id,
			lt.name,
			lb.period_year,
			lb.balance,
			lb.used,
			lb.created_at
		FROM leave_balances lb
		INNER JOIN leave_types lt ON lt.id = lb.leave_type_id AND lt.company_id = lb.company_id
		WHERE lb.company_id = $1
		  AND lb.employee_id = $2
		  AND lb.leave_type_id = $3
		  AND lb.period_year = $4
	`, companyID, employeeID, leaveTypeID, periodYear).Scan(
		&bal.ID,
		&bal.CompanyID,
		&bal.EmployeeID,
		&bal.LeaveTypeID,
		&bal.LeaveTypeName,
		&bal.PeriodYear,
		&bal.Balance,
		&bal.Used,
		&bal.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrLeaveBalanceNotFound
		}
		return nil, fmt.Errorf("get leave balance: %w", err)
	}
	bal.Remaining = domain.RemainingBalance(bal.Balance, bal.Used)
	return &bal, nil
}

func (r *LeaveRepository) SumPendingDays(
	ctx context.Context,
	companyID, employeeID, leaveTypeID uuid.UUID,
	periodYear int,
) (int, error) {
	if companyID == uuid.Nil {
		return 0, domain.ErrTenantContextRequired
	}

	var total int
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(SUM(total_days), 0)
		FROM leave_requests
		WHERE company_id = $1
		  AND employee_id = $2
		  AND leave_type_id = $3
		  AND status = 'PENDING'
		  AND EXTRACT(YEAR FROM start_date) = $4
	`, companyID, employeeID, leaveTypeID, periodYear).Scan(&total)
	if err != nil {
		return 0, fmt.Errorf("sum pending leave days: %w", err)
	}
	return total, nil
}

func (r *LeaveRepository) HasOverlappingLeave(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	startDate, endDate string,
) (bool, error) {
	if companyID == uuid.Nil {
		return false, domain.ErrTenantContextRequired
	}

	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM leave_requests
			WHERE company_id = $1
			  AND employee_id = $2
			  AND status IN ('PENDING', 'APPROVED')
			  AND start_date <= $4::date
			  AND end_date >= $3::date
		)
	`, companyID, employeeID, startDate, endDate).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("check overlapping leave: %w", err)
	}
	return exists, nil
}

func (r *LeaveRepository) CreateLeaveRequest(ctx context.Context, req *domain.LeaveRequest) (*domain.LeaveRequest, error) {
	if req == nil {
		return nil, fmt.Errorf("leave request payload is required")
	}
	if req.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin create leave request tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// serialize concurrent leave submissions by locking the employee's balance row
	startParsed, err := domain.ParseLeaveDate(req.StartDate)
	if err != nil {
		return nil, err
	}
	periodYear := startParsed.Year()

	var balance, used int
	if err := tx.QueryRow(ctx, `
		SELECT balance, used
		FROM leave_balances
		WHERE company_id = $1
		  AND employee_id = $2
		  AND leave_type_id = $3
		  AND period_year = $4
		FOR UPDATE
	`, req.CompanyID, req.EmployeeID, req.LeaveTypeID, periodYear).Scan(&balance, &used); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrLeaveBalanceNotFound
		}
		return nil, fmt.Errorf("lock leave balance for submit: %w", err)
	}

	var pendingDays int
	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(SUM(total_days), 0)
		FROM leave_requests
		WHERE company_id = $1
		  AND employee_id = $2
		  AND leave_type_id = $3
		  AND status = 'PENDING'
		  AND EXTRACT(YEAR FROM start_date) = $4
	`, req.CompanyID, req.EmployeeID, req.LeaveTypeID, periodYear).Scan(&pendingDays); err != nil {
		return nil, fmt.Errorf("sum pending leave days in tx: %w", err)
	}
	if used+pendingDays+req.TotalDays > balance {
		return nil, domain.ErrLeaveInsufficientBalance
	}

	var overlap bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM leave_requests
			WHERE company_id = $1
			  AND employee_id = $2
			  AND status IN ('PENDING', 'APPROVED')
			  AND start_date <= $4::date
			  AND end_date >= $3::date
		)
	`, req.CompanyID, req.EmployeeID, req.StartDate, req.EndDate).Scan(&overlap); err != nil {
		return nil, fmt.Errorf("check overlapping leave in tx: %w", err)
	}
	if overlap {
		return nil, domain.ErrLeaveDateOverlap
	}

	var id uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO leave_requests (
			company_id,
			employee_id,
			leave_type_id,
			start_date,
			end_date,
			total_days,
			reason,
			attachment_url,
			status
		)
		VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9)
		RETURNING id
	`,
		req.CompanyID,
		req.EmployeeID,
		req.LeaveTypeID,
		req.StartDate,
		req.EndDate,
		req.TotalDays,
		req.Reason,
		req.AttachmentURL,
		req.Status,
	).Scan(&id)
	if err != nil {
		return nil, fmt.Errorf("create leave request: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit create leave request tx: %w", err)
	}

	return r.GetLeaveRequestByID(ctx, req.CompanyID, id)
}

func (r *LeaveRepository) GetLeaveRequestByID(
	ctx context.Context,
	companyID, requestID uuid.UUID,
) (*domain.LeaveRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			lr.id,
			lr.company_id,
			lr.employee_id,
			e.nik,
			e.full_name,
			e.reports_to_id,
			lr.leave_type_id,
			lt.name,
			TO_CHAR(lr.start_date, 'YYYY-MM-DD'),
			TO_CHAR(lr.end_date, 'YYYY-MM-DD'),
			lr.total_days,
			lr.reason,
			lr.attachment_url,
			lr.status,
			lr.approved_by,
			approver.full_name,
			lr.action_at,
			lr.review_note,
			lr.created_at
		FROM leave_requests lr
		INNER JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
		INNER JOIN leave_types lt ON lt.id = lr.leave_type_id AND lt.company_id = lr.company_id
		LEFT JOIN employees approver ON approver.id = lr.approved_by AND approver.company_id = lr.company_id
		WHERE lr.company_id = $1 AND lr.id = $2
	`

	row := r.pool.QueryRow(ctx, query, companyID, requestID)
	req, err := scanLeaveRequest(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrLeaveRequestNotFound
		}
		return nil, err
	}
	return req, nil
}

func (r *LeaveRepository) ListMyLeaves(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	year *int,
) ([]domain.LeaveRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	args := []any{companyID, employeeID}
	query := `
		SELECT
			lr.id,
			lr.company_id,
			lr.employee_id,
			e.nik,
			e.full_name,
			e.reports_to_id,
			lr.leave_type_id,
			lt.name,
			TO_CHAR(lr.start_date, 'YYYY-MM-DD'),
			TO_CHAR(lr.end_date, 'YYYY-MM-DD'),
			lr.total_days,
			lr.reason,
			lr.attachment_url,
			lr.status,
			lr.approved_by,
			approver.full_name,
			lr.action_at,
			lr.review_note,
			lr.created_at
		FROM leave_requests lr
		INNER JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
		INNER JOIN leave_types lt ON lt.id = lr.leave_type_id AND lt.company_id = lr.company_id
		LEFT JOIN employees approver ON approver.id = lr.approved_by AND approver.company_id = lr.company_id
		WHERE lr.company_id = $1
		  AND lr.employee_id = $2
	`
	if year != nil {
		args = append(args, *year)
		query += fmt.Sprintf(" AND EXTRACT(YEAR FROM lr.start_date) = $%d", len(args))
	}
	query += " ORDER BY lr.start_date DESC, lr.created_at DESC"

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list my leaves: %w", err)
	}
	defer rows.Close()

	return scanLeaveRequests(rows)
}

func (r *LeaveRepository) ListApprovalQueue(
	ctx context.Context,
	companyID, reviewerEmployeeID uuid.UUID,
	isHC bool,
	filter domain.LeaveApprovalFilter,
) ([]domain.LeaveRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	args := []any{companyID}
	query := `
		SELECT
			lr.id,
			lr.company_id,
			lr.employee_id,
			e.nik,
			e.full_name,
			e.reports_to_id,
			lr.leave_type_id,
			lt.name,
			TO_CHAR(lr.start_date, 'YYYY-MM-DD'),
			TO_CHAR(lr.end_date, 'YYYY-MM-DD'),
			lr.total_days,
			lr.reason,
			lr.attachment_url,
			lr.status,
			lr.approved_by,
			approver.full_name,
			lr.action_at,
			lr.review_note,
			lr.created_at
		FROM leave_requests lr
		INNER JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
		INNER JOIN leave_types lt ON lt.id = lr.leave_type_id AND lt.company_id = lr.company_id
		LEFT JOIN employees approver ON approver.id = lr.approved_by AND approver.company_id = lr.company_id
		WHERE lr.company_id = $1
	`

	// preserve default pending-only queue when status query param is omitted
	status := strings.ToUpper(strings.TrimSpace(filter.Status))
	if status == "" {
		status = domain.LeaveStatusPending
	}
	if status != "ALL" {
		args = append(args, status)
		query += fmt.Sprintf(" AND lr.status = $%d", len(args))
	}

	if month := strings.TrimSpace(filter.Month); month != "" {
		monthStart, err := time.Parse("2006-01", month)
		if err != nil {
			return nil, fmt.Errorf("parse leave approval month filter: %w", err)
		}
		monthEnd := monthStart.AddDate(0, 1, -1)
		args = append(args, monthStart.Format("2006-01-02"), monthEnd.Format("2006-01-02"))
		query += fmt.Sprintf(" AND lr.start_date <= $%d AND lr.end_date >= $%d", len(args)-1, len(args))
	}

	if isHC {
		// hc can review company-wide queue including employees without a direct manager
		query += ""
	} else {
		args = append(args, reviewerEmployeeID)
		query += fmt.Sprintf(" AND e.reports_to_id = $%d", len(args))
	}
	query += " ORDER BY lr.created_at ASC"

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list leave approval queue: %w", err)
	}
	defer rows.Close()

	return scanLeaveRequests(rows)
}

func (r *LeaveRepository) ApproveLeaveTx(
	ctx context.Context,
	companyID, requestID, approverEmployeeID uuid.UUID,
) (*domain.LeaveRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin leave approval tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		employeeID  uuid.UUID
		leaveTypeID uuid.UUID
		startDate   time.Time
		endDate     time.Time
		totalDays   int
		status      string
	)

	err = tx.QueryRow(ctx, `
		SELECT employee_id, leave_type_id, start_date, end_date, total_days, status
		FROM leave_requests
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, requestID).Scan(&employeeID, &leaveTypeID, &startDate, &endDate, &totalDays, &status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrLeaveRequestNotFound
		}
		return nil, fmt.Errorf("lock leave request: %w", err)
	}
	if status != domain.LeaveStatusPending {
		return nil, domain.ErrLeaveAlreadyReviewed
	}

	periodYear := startDate.Year()

	var balance, used int
	err = tx.QueryRow(ctx, `
		SELECT balance, used
		FROM leave_balances
		WHERE company_id = $1
		  AND employee_id = $2
		  AND leave_type_id = $3
		  AND period_year = $4
		FOR UPDATE
	`, companyID, employeeID, leaveTypeID, periodYear).Scan(&balance, &used)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrLeaveBalanceNotFound
		}
		return nil, fmt.Errorf("lock leave balance: %w", err)
	}

	// re-verify no overlapping approved leave was concurrently approved for the same dates
	var approvedOverlap bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM leave_requests
			WHERE company_id = $1
			  AND employee_id = $2
			  AND id <> $3
			  AND status = 'APPROVED'
			  AND start_date <= $5
			  AND end_date >= $4
		)
	`, companyID, employeeID, requestID, startDate, endDate).Scan(&approvedOverlap); err != nil {
		return nil, fmt.Errorf("check approved overlap in tx: %w", err)
	}
	if approvedOverlap {
		return nil, domain.ErrLeaveDateOverlap
	}

	if (balance - used) < totalDays {
		return nil, domain.ErrLeaveInsufficientBalance
	}

	if _, err := tx.Exec(ctx, `
		UPDATE leave_balances
		SET used = used + $5
		WHERE company_id = $1
		  AND employee_id = $2
		  AND leave_type_id = $3
		  AND period_year = $4
	`, companyID, employeeID, leaveTypeID, periodYear, totalDays); err != nil {
		return nil, fmt.Errorf("increment leave used: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE leave_requests
		SET status = 'APPROVED', approved_by = $3, action_at = NOW(), review_note = NULL
		WHERE company_id = $1 AND id = $2
	`, companyID, requestID, approverEmployeeID); err != nil {
		return nil, fmt.Errorf("approve leave request: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit leave approval tx: %w", err)
	}

	return r.GetLeaveRequestByID(ctx, companyID, requestID)
}

func (r *LeaveRepository) RejectOrCancelLeave(
	ctx context.Context,
	companyID, requestID uuid.UUID,
	newStatus string,
	actorEmployeeID *uuid.UUID,
	reviewNote *string,
) (*domain.LeaveRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin leave status tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var currentStatus string
	err = tx.QueryRow(ctx, `
		SELECT status
		FROM leave_requests
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, requestID).Scan(&currentStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrLeaveRequestNotFound
		}
		return nil, fmt.Errorf("lock leave request for status update: %w", err)
	}
	if currentStatus != domain.LeaveStatusPending {
		if newStatus == domain.LeaveStatusCancelled {
			return nil, domain.ErrLeaveNotPending
		}
		return nil, domain.ErrLeaveAlreadyReviewed
	}

	// cancel clears approved_by; reject records the reviewer employee id
	var approvedBy *uuid.UUID
	var note *string
	if newStatus == domain.LeaveStatusRejected {
		approvedBy = actorEmployeeID
		note = reviewNote
	}

	tag, err := tx.Exec(ctx, `
		UPDATE leave_requests
		SET status = $3, approved_by = $4, review_note = $5, action_at = NOW()
		WHERE company_id = $1 AND id = $2 AND status = 'PENDING'
	`, companyID, requestID, newStatus, approvedBy, note)
	if err != nil {
		return nil, fmt.Errorf("update leave request status: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrLeaveRequestNotFound
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit leave status tx: %w", err)
	}

	return r.GetLeaveRequestByID(ctx, companyID, requestID)
}

func scanLeaveBalances(rows pgx.Rows) ([]domain.LeaveBalance, error) {
	items := make([]domain.LeaveBalance, 0)
	for rows.Next() {
		var bal domain.LeaveBalance
		if err := rows.Scan(
			&bal.ID,
			&bal.CompanyID,
			&bal.EmployeeID,
			&bal.LeaveTypeID,
			&bal.LeaveTypeName,
			&bal.PeriodYear,
			&bal.Balance,
			&bal.Used,
			&bal.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan leave balance: %w", err)
		}
		bal.Remaining = domain.RemainingBalance(bal.Balance, bal.Used)
		items = append(items, bal)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate leave balances: %w", err)
	}
	return items, nil
}

type scannable interface {
	Scan(dest ...any) error
}

func scanLeaveRequest(row scannable) (*domain.LeaveRequest, error) {
	var (
		req            domain.LeaveRequest
		reportsToID    *uuid.UUID
		attachmentURL  *string
		approvedBy     *uuid.UUID
		approvedByName *string
		actionAt       *time.Time
		reviewNote     *string
	)
	if err := row.Scan(
		&req.ID,
		&req.CompanyID,
		&req.EmployeeID,
		&req.EmployeeNIK,
		&req.EmployeeName,
		&reportsToID,
		&req.LeaveTypeID,
		&req.LeaveTypeName,
		&req.StartDate,
		&req.EndDate,
		&req.TotalDays,
		&req.Reason,
		&attachmentURL,
		&req.Status,
		&approvedBy,
		&approvedByName,
		&actionAt,
		&reviewNote,
		&req.CreatedAt,
	); err != nil {
		return nil, err
	}
	req.EmployeeReportsToID = reportsToID
	req.AttachmentURL = attachmentURL
	req.ApprovedBy = approvedBy
	req.ApprovedByName = approvedByName
	req.ActionAt = actionAt
	req.ReviewNote = reviewNote
	return &req, nil
}

func scanLeaveRequests(rows pgx.Rows) ([]domain.LeaveRequest, error) {
	items := make([]domain.LeaveRequest, 0)
	for rows.Next() {
		req, err := scanLeaveRequest(rows)
		if err != nil {
			return nil, fmt.Errorf("scan leave request: %w", err)
		}
		items = append(items, *req)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate leave requests: %w", err)
	}
	return items, nil
}
