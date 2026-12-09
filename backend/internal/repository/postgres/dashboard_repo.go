package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type DashboardRepository struct {
	pool *pgxpool.Pool
}

var _ domain.DashboardRepository = (*DashboardRepository)(nil)

func NewDashboardRepository(pool *pgxpool.Pool) *DashboardRepository {
	return &DashboardRepository{pool: pool}
}

func (r *DashboardRepository) GetPersonalStats(
	ctx context.Context,
	companyID, userID uuid.UUID,
	todayDate string,
	month, year int,
) (*domain.PersonalDashboardStats, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var stats domain.PersonalDashboardStats
	err := r.pool.QueryRow(ctx, `
		SELECT
			e.id,
			e.full_name,
			EXISTS(
				SELECT 1 FROM employees sub
				WHERE sub.company_id = $1 AND sub.reports_to_id = e.id
			) AS is_manager,
			(
				SELECT COUNT(*)::int FROM employees sub
				WHERE sub.company_id = $1 AND sub.reports_to_id = e.id AND sub.status = 'ACTIVE'
			) AS direct_reports_count
		FROM employees e
		WHERE e.company_id = $1 AND e.user_id = $2
	`, companyID, userID).Scan(
		&stats.EmployeeID,
		&stats.EmployeeName,
		&stats.IsManager,
		&stats.DirectReportsCount,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// company admins without an employee profile still load org dashboard cleanly
			return nil, nil
		}
		return nil, fmt.Errorf("get personal dashboard employee: %w", err)
	}

	var todayStatus string
	var clockIn, clockOut *time.Time
	err = r.pool.QueryRow(ctx, `
		SELECT status, clock_in, clock_out
		FROM attendances
		WHERE company_id = $1 AND employee_id = $2 AND attendance_date = $3::date
	`, companyID, stats.EmployeeID, todayDate).Scan(&todayStatus, &clockIn, &clockOut)
	if err == nil {
		stats.TodayStatus = &todayStatus
		stats.TodayClockIn = clockIn
		stats.TodayClockOut = clockOut
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("get today personal attendance: %w", err)
	}

	if err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE status = 'PRESENT')::int,
			COUNT(*) FILTER (WHERE status = 'LATE')::int,
			COUNT(*) FILTER (WHERE status = 'ALPHA')::int
		FROM attendances
		WHERE company_id = $1
		  AND employee_id = $2
		  AND EXTRACT(MONTH FROM attendance_date)::int = $3
		  AND EXTRACT(YEAR FROM attendance_date)::int = $4
	`, companyID, stats.EmployeeID, month, year).Scan(
		&stats.PresentThisMonth,
		&stats.LateThisMonth,
		&stats.AlphaThisMonth,
	); err != nil {
		return nil, fmt.Errorf("get monthly personal attendance: %w", err)
	}

	if err := r.pool.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(GREATEST(balance - used, 0)), 0)::int,
			COALESCE(SUM(used), 0)::int
		FROM leave_balances
		WHERE company_id = $1 AND employee_id = $2 AND period_year = $3
	`, companyID, stats.EmployeeID, year).Scan(
		&stats.RemainingLeaveDays,
		&stats.UsedLeaveDays,
	); err != nil {
		return nil, fmt.Errorf("get personal leave balances: %w", err)
	}

	var kpiYear, kpiQuarter, totalWeight int
	var weightedScore float64
	err = r.pool.QueryRow(ctx, `
		SELECT
			year,
			quarter,
			COALESCE(SUM(weight_percentage), 0)::int,
			ROUND(COALESCE(SUM(score * weight_percentage::numeric / 100.0), 0), 2)::float8
		FROM kpis
		WHERE company_id = $1 AND employee_id = $2
		GROUP BY year, quarter
		ORDER BY year DESC, quarter DESC
		LIMIT 1
	`, companyID, stats.EmployeeID).Scan(&kpiYear, &kpiQuarter, &totalWeight, &weightedScore)
	if err == nil {
		category := domain.ClassifyKPIPerformance(weightedScore, totalWeight)
		stats.LatestKPIYear = &kpiYear
		stats.LatestKPIQuarter = &kpiQuarter
		stats.LatestKPIScore = &weightedScore
		stats.LatestKPICategory = &category
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("get latest personal kpi score: %w", err)
	}

	if stats.IsManager {
		if err := r.pool.QueryRow(ctx, `
			SELECT COUNT(*)::int
			FROM leave_requests lr
			JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
			WHERE lr.company_id = $1 AND lr.status = 'PENDING' AND e.reports_to_id = $2
		`, companyID, stats.EmployeeID).Scan(&stats.PendingTeamLeaves); err != nil {
			return nil, fmt.Errorf("get pending team leaves: %w", err)
		}

		if err := r.pool.QueryRow(ctx, `
			SELECT COUNT(*)::int
			FROM attendance_corrections ac
			JOIN employees e ON e.id = ac.employee_id AND e.company_id = ac.company_id
			WHERE ac.company_id = $1 AND ac.status = 'PENDING' AND e.reports_to_id = $2
		`, companyID, stats.EmployeeID).Scan(&stats.PendingTeamCorrections); err != nil {
			return nil, fmt.Errorf("get pending team corrections: %w", err)
		}
	}

	return &stats, nil
}

func (r *DashboardRepository) GetSidebarCounts(
	ctx context.Context,
	companyID, userID uuid.UUID,
	role string,
	quarter, year int,
) (*domain.SidebarCounts, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var empID uuid.UUID
	var isManager bool
	hasEmployee := true
	err := r.pool.QueryRow(ctx, `
		SELECT
			e.id,
			EXISTS(
				SELECT 1 FROM employees sub
				WHERE sub.company_id = $1 AND sub.reports_to_id = e.id
			) AS is_manager
		FROM employees e
		WHERE e.company_id = $1 AND e.user_id = $2
	`, companyID, userID).Scan(&empID, &isManager)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			hasEmployee = false
		} else {
			return nil, fmt.Errorf("get sidebar counts employee: %w", err)
		}
	}

	counts := &domain.SidebarCounts{}
	isHC := role == domain.RoleHC
	if !isHC && !hasEmployee {
		return counts, nil
	}

	if hasEmployee {
		if err := r.pool.QueryRow(ctx, `
			SELECT COUNT(*)::int
			FROM kpis
			WHERE company_id = $1
			  AND employee_id = $2
			  AND quarter = $3
			  AND year = $4
			  AND (actual_metric IS NULL OR BTRIM(actual_metric) = '')
		`, companyID, empID, quarter, year).Scan(&counts.PendingMyKPIActuals); err != nil {
			return nil, fmt.Errorf("get sidebar pending my kpi actuals: %w", err)
		}
	}

	if isHC {
		var excludeEmpID *uuid.UUID
		if hasEmployee {
			excludeEmpID = &empID
		}
		if err := r.pool.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*)::int FROM attendance_corrections WHERE company_id = $1 AND status = 'PENDING'),
				(SELECT COUNT(*)::int FROM leave_requests WHERE company_id = $1 AND status = 'PENDING'),
				(SELECT COUNT(*)::int FROM manpower_requests WHERE company_id = $1 AND status = 'PENDING' AND ($2::uuid IS NULL OR requested_by <> $2)),
				(SELECT COUNT(*)::int FROM kpis WHERE company_id = $1 AND actual_metric IS NOT NULL AND BTRIM(actual_metric) <> '' AND score = 0 AND ($2::uuid IS NULL OR employee_id <> $2)),
				(SELECT COUNT(*)::int FROM applicants WHERE company_id = $1 AND stage = 'APPLIED'),
				(SELECT COUNT(*)::int FROM offboarding_requests WHERE company_id = $1 AND status = 'PENDING' AND ($2::uuid IS NULL OR employee_id <> $2))
		`, companyID, excludeEmpID).Scan(
			&counts.PendingCorrections,
			&counts.PendingLeaveApprovals,
			&counts.PendingManpowerRequests,
			&counts.PendingTeamKPIReviews,
			&counts.AppliedApplicants,
			&counts.PendingOffboardingRequests,
		); err != nil {
			return nil, fmt.Errorf("get sidebar hc counts: %w", err)
		}
		return counts, nil
	}

	if isManager {
		if err := r.pool.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*)::int
				 FROM attendance_corrections ac
				 INNER JOIN employees e ON e.id = ac.employee_id AND e.company_id = ac.company_id
				 WHERE ac.company_id = $1 AND ac.status = 'PENDING' AND e.reports_to_id = $2),
				(SELECT COUNT(*)::int
				 FROM leave_requests lr
				 INNER JOIN employees e ON e.id = lr.employee_id AND e.company_id = lr.company_id
				 WHERE lr.company_id = $1 AND lr.status = 'PENDING' AND e.reports_to_id = $2),
				(SELECT COUNT(*)::int
				 FROM manpower_requests mr
				 INNER JOIN employees req_emp ON req_emp.id = mr.requested_by AND req_emp.company_id = mr.company_id
				 WHERE mr.company_id = $1
				   AND mr.status = 'PENDING'
				   AND req_emp.reports_to_id = $2
				   AND mr.requested_by <> $2
				   AND COALESCE(
				     (SELECT cs.manpower_approval_policy FROM company_settings cs WHERE cs.company_id = $1 LIMIT 1),
				     'DIRECT_MANAGER'
				   ) = 'DIRECT_MANAGER'),
				(SELECT COUNT(*)::int
				 FROM kpis k
				 INNER JOIN employees e ON e.id = k.employee_id AND e.company_id = k.company_id
				 WHERE k.company_id = $1
				   AND e.reports_to_id = $2
				   AND k.employee_id <> $2
				   AND k.actual_metric IS NOT NULL
				   AND BTRIM(k.actual_metric) <> ''
				   AND k.score = 0)
		`, companyID, empID).Scan(
			&counts.PendingCorrections,
			&counts.PendingLeaveApprovals,
			&counts.PendingManpowerRequests,
			&counts.PendingTeamKPIReviews,
		); err != nil {
			return nil, fmt.Errorf("get sidebar manager counts: %w", err)
		}
	}

	return counts, nil
}

func (r *DashboardRepository) GetOrgStats(ctx context.Context, companyID uuid.UUID, todayDate string) (*domain.OrgDashboardStats, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var stats domain.OrgDashboardStats
	if err := r.pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*)::int FROM employees WHERE company_id = $1),
			(SELECT COUNT(*)::int FROM employees WHERE company_id = $1 AND status = 'ACTIVE'),
			(SELECT COUNT(*)::int FROM branches WHERE company_id = $1),
			(SELECT COUNT(*)::int FROM departments WHERE company_id = $1),
			(SELECT COUNT(*) FILTER (WHERE status = 'PRESENT')::int FROM attendances WHERE company_id = $1 AND attendance_date = $2::date),
			(SELECT COUNT(*) FILTER (WHERE status = 'LATE')::int FROM attendances WHERE company_id = $1 AND attendance_date = $2::date),
			(SELECT COUNT(*) FILTER (WHERE status = 'ALPHA')::int FROM attendances WHERE company_id = $1 AND attendance_date = $2::date),
			(SELECT COUNT(*)::int FROM leave_requests WHERE company_id = $1 AND status = 'PENDING'),
			(SELECT COUNT(*)::int FROM attendance_corrections WHERE company_id = $1 AND status = 'PENDING'),
			(SELECT COUNT(*)::int FROM manpower_requests WHERE company_id = $1 AND status = 'PENDING')
	`, companyID, todayDate).Scan(
		&stats.TotalEmployees,
		&stats.ActiveEmployees,
		&stats.TotalBranches,
		&stats.TotalDepartments,
		&stats.PresentToday,
		&stats.LateToday,
		&stats.AlphaToday,
		&stats.PendingLeaveApprovals,
		&stats.PendingCorrections,
		&stats.PendingManpowerRequests,
	); err != nil {
		return nil, fmt.Errorf("get organization dashboard stats: %w", err)
	}

	return &stats, nil
}

func (r *DashboardRepository) GetAttendanceTrend(
	ctx context.Context,
	companyID uuid.UUID,
	startDate, endDate string,
) ([]domain.DailyAttendanceStat, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			TO_CHAR(d::date, 'YYYY-MM-DD') AS att_date,
			COUNT(a.id) FILTER (WHERE a.status = 'PRESENT')::int AS present_count,
			COUNT(a.id) FILTER (WHERE a.status = 'LATE')::int AS late_count,
			COUNT(a.id) FILTER (WHERE a.status = 'ALPHA')::int AS alpha_count
		FROM generate_series($2::date, $3::date, '1 day'::interval) AS d
		LEFT JOIN attendances a
		  ON a.company_id = $1
		 AND a.attendance_date = d::date
		GROUP BY d::date
		ORDER BY d::date ASC
	`, companyID, startDate, endDate)
	if err != nil {
		return nil, fmt.Errorf("get attendance trend: %w", err)
	}
	defer rows.Close()

	trend := make([]domain.DailyAttendanceStat, 0)
	for rows.Next() {
		var item domain.DailyAttendanceStat
		if err := rows.Scan(&item.Date, &item.Present, &item.Late, &item.Alpha); err != nil {
			return nil, fmt.Errorf("scan attendance trend row: %w", err)
		}
		trend = append(trend, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate attendance trend rows: %w", err)
	}
	return trend, nil
}

func (r *DashboardRepository) GetDepartmentBreakdown(ctx context.Context, companyID uuid.UUID) ([]domain.DepartmentStat, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			d.id,
			d.name,
			COUNT(e.id)::int AS employee_count
		FROM departments d
		LEFT JOIN employees e
		  ON e.department_id = d.id
		 AND e.company_id = d.company_id
		 AND e.status = 'ACTIVE'
		WHERE d.company_id = $1
		GROUP BY d.id, d.name
		ORDER BY employee_count DESC, d.name ASC
	`, companyID)
	if err != nil {
		return nil, fmt.Errorf("get department breakdown: %w", err)
	}
	defer rows.Close()

	items := make([]domain.DepartmentStat, 0)
	for rows.Next() {
		var item domain.DepartmentStat
		if err := rows.Scan(&item.DepartmentID, &item.DepartmentName, &item.EmployeeCount); err != nil {
			return nil, fmt.Errorf("scan department breakdown row: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate department breakdown rows: %w", err)
	}
	return items, nil
}

func (r *DashboardRepository) GetRecruitmentFunnel(ctx context.Context, companyID uuid.UUID) ([]domain.StageStat, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, `
		SELECT stage, COUNT(*)::int
		FROM applicants
		WHERE company_id = $1
		GROUP BY stage
	`, companyID)
	if err != nil {
		return nil, fmt.Errorf("get recruitment funnel: %w", err)
	}
	defer rows.Close()

	counts := make(map[string]int, len(domain.ValidApplicantStages))
	for rows.Next() {
		var stage string
		var count int
		if err := rows.Scan(&stage, &count); err != nil {
			return nil, fmt.Errorf("scan recruitment funnel row: %w", err)
		}
		counts[stage] = count
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate recruitment funnel rows: %w", err)
	}

	funnel := make([]domain.StageStat, 0, len(domain.ValidApplicantStages))
	for _, stage := range domain.ValidApplicantStages {
		funnel = append(funnel, domain.StageStat{
			Stage: stage,
			Count: counts[stage],
		})
	}
	return funnel, nil
}

func (r *DashboardRepository) GetPayrollTrend(ctx context.Context, companyID uuid.UUID, limit int) ([]domain.PayrollTrendStat, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if limit <= 0 {
		limit = 6
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			id,
			period_month,
			period_year,
			total_gross::float8,
			total_net::float8
		FROM payroll_periods
		WHERE company_id = $1
		  AND status = $2
		ORDER BY period_year DESC, period_month DESC
		LIMIT $3
	`, companyID, domain.PayrollStatusFinalized, limit)
	if err != nil {
		return nil, fmt.Errorf("get payroll trend: %w", err)
	}
	defer rows.Close()

	trend := make([]domain.PayrollTrendStat, 0, limit)
	for rows.Next() {
		var item domain.PayrollTrendStat
		if err := rows.Scan(
			&item.PeriodID,
			&item.PeriodMonth,
			&item.PeriodYear,
			&item.TotalGross,
			&item.TotalNet,
		); err != nil {
			return nil, fmt.Errorf("scan payroll trend row: %w", err)
		}
		item.Label = fmt.Sprintf("%s %d", shortMonthName(item.PeriodMonth), item.PeriodYear)
		trend = append(trend, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate payroll trend rows: %w", err)
	}

	// reverse to chronological order for left-to-right chart rendering
	slices.Reverse(trend)
	return trend, nil
}

func (r *DashboardRepository) GetRecentAuditLogs(ctx context.Context, companyID uuid.UUID, limit int) ([]domain.DashboardAuditItem, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if limit <= 0 {
		limit = 8
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			al.id,
			u.email,
			al.action,
			al.entity,
			al.entity_id,
			al.created_at
		FROM audit_logs al
		LEFT JOIN users u ON u.id = al.user_id
		WHERE al.company_id = $1
		ORDER BY al.created_at DESC
		LIMIT $2
	`, companyID, limit)
	if err != nil {
		return nil, fmt.Errorf("get recent audit logs: %w", err)
	}
	defer rows.Close()

	items := make([]domain.DashboardAuditItem, 0, limit)
	for rows.Next() {
		var item domain.DashboardAuditItem
		if err := rows.Scan(
			&item.ID,
			&item.ActorEmail,
			&item.Action,
			&item.Entity,
			&item.EntityID,
			&item.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan recent audit log row: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate recent audit log rows: %w", err)
	}
	return items, nil
}

func (r *DashboardRepository) GetMonthlyAttendanceReport(
	ctx context.Context,
	companyID uuid.UUID,
	startDate, endDate string,
) (string, []domain.AttendanceReportRow, error) {
	if companyID == uuid.Nil {
		return "", nil, domain.ErrTenantContextRequired
	}

	var companyName string
	if err := r.pool.QueryRow(ctx, `SELECT name FROM companies WHERE id = $1`, companyID).Scan(&companyName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", nil, domain.ErrCompanyNotFound
		}
		return "", nil, fmt.Errorf("get company name for attendance report: %w", err)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			e.nik,
			e.full_name,
			d.name,
			b.name,
			TO_CHAR(a.attendance_date, 'YYYY-MM-DD'),
			a.clock_in,
			a.clock_out,
			a.status,
			a.notes
		FROM attendances a
		JOIN employees e ON e.id = a.employee_id AND e.company_id = a.company_id
		JOIN departments d ON d.id = e.department_id AND d.company_id = e.company_id
		JOIN branches b ON b.id = e.branch_id AND b.company_id = e.company_id
		WHERE a.company_id = $1
		  AND a.attendance_date BETWEEN $2::date AND $3::date
		ORDER BY a.attendance_date ASC, e.full_name ASC
	`, companyID, startDate, endDate)
	if err != nil {
		return "", nil, fmt.Errorf("get monthly attendance report: %w", err)
	}
	defer rows.Close()

	reportRows := make([]domain.AttendanceReportRow, 0)
	for rows.Next() {
		var row domain.AttendanceReportRow
		if err := rows.Scan(
			&row.EmployeeNIK,
			&row.EmployeeName,
			&row.DepartmentName,
			&row.BranchName,
			&row.AttendanceDate,
			&row.ClockIn,
			&row.ClockOut,
			&row.Status,
			&row.Notes,
		); err != nil {
			return "", nil, fmt.Errorf("scan attendance report row: %w", err)
		}
		reportRows = append(reportRows, row)
	}
	if err := rows.Err(); err != nil {
		return "", nil, fmt.Errorf("iterate attendance report rows: %w", err)
	}

	return companyName, reportRows, nil
}

func (r *DashboardRepository) GetPayrollReportData(
	ctx context.Context,
	companyID, periodID uuid.UUID,
) (*domain.PayrollReportExportData, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var companyName string
	if err := r.pool.QueryRow(ctx, `SELECT name FROM companies WHERE id = $1`, companyID).Scan(&companyName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCompanyNotFound
		}
		return nil, fmt.Errorf("get company name for payroll report: %w", err)
	}

	var period domain.PayrollPeriod
	err := r.pool.QueryRow(ctx, `
		SELECT
			id,
			company_id,
			period_month,
			period_year,
			total_gross::float8,
			total_net::float8,
			status,
			finalized_at,
			created_at
		FROM payroll_periods
		WHERE company_id = $1 AND id = $2
	`, companyID, periodID).Scan(
		&period.ID,
		&period.CompanyID,
		&period.PeriodMonth,
		&period.PeriodYear,
		&period.TotalGross,
		&period.TotalNet,
		&period.Status,
		&period.FinalizedAt,
		&period.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrPayrollPeriodNotFound
		}
		return nil, fmt.Errorf("get payroll period for report: %w", err)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			p.id,
			p.company_id,
			p.payroll_period_id,
			p.employee_id,
			e.nik,
			e.full_name,
			d.name,
			pos.name,
			COALESCE(bt.ptkp_status, 'TK/0'),
			bt.bank_name,
			bt.bank_account_number,
			bt.npwp,
			p.basic_salary::float8,
			p.allowance::float8,
			p.working_days,
			p.alpha_count,
			p.alpha_cut::float8,
			p.bpjs_kes_cut::float8,
			p.bpjs_tk_cut::float8,
			p.pph21_ter_cut::float8,
			p.take_home_pay::float8,
			p.payslip_pdf_url,
			p.created_at
		FROM payslips p
		JOIN employees e ON e.id = p.employee_id AND e.company_id = p.company_id
		JOIN departments d ON d.id = e.department_id AND d.company_id = e.company_id
		JOIN positions pos ON pos.id = e.position_id AND pos.company_id = e.company_id
		LEFT JOIN employee_bank_tax bt ON bt.employee_id = e.id AND bt.company_id = e.company_id
		WHERE p.company_id = $1 AND p.payroll_period_id = $2
		ORDER BY e.nik ASC
	`, companyID, periodID)
	if err != nil {
		return nil, fmt.Errorf("get payroll report payslips: %w", err)
	}
	defer rows.Close()

	payslips := make([]domain.PayslipDetail, 0)
	for rows.Next() {
		var item domain.PayslipDetail
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.PayrollPeriodID,
			&item.EmployeeID,
			&item.EmployeeNIK,
			&item.EmployeeName,
			&item.DepartmentName,
			&item.PositionName,
			&item.PTKPStatus,
			&item.BankName,
			&item.BankAccountNumber,
			&item.NPWP,
			&item.BasicSalary,
			&item.Allowance,
			&item.WorkingDays,
			&item.AlphaCount,
			&item.AlphaCut,
			&item.BpjsKesCut,
			&item.BpjsTkCut,
			&item.Pph21TerCut,
			&item.TakeHomePay,
			&item.PayslipPDFURL,
			&item.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan payroll report payslip: %w", err)
		}
		item.CompanyName = companyName
		item.PeriodMonth = period.PeriodMonth
		item.PeriodYear = period.PeriodYear
		item.PeriodStatus = period.Status
		item.FinalizedAt = period.FinalizedAt
		payslips = append(payslips, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate payroll report payslips: %w", err)
	}

	return &domain.PayrollReportExportData{
		CompanyName: companyName,
		Period:      period,
		Rows:        payslips,
	}, nil
}

func shortMonthName(month int) string {
	if month < 1 || month > 12 {
		return fmt.Sprintf("M%d", month)
	}
	return time.Month(month).String()[:3]
}
