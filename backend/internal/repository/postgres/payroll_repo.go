package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type PayrollRepository struct {
	pool *pgxpool.Pool
}

var _ domain.PayrollRepository = (*PayrollRepository)(nil)

func NewPayrollRepository(pool *pgxpool.Pool) *PayrollRepository {
	return &PayrollRepository{pool: pool}
}

func (r *PayrollRepository) ListTERRates(ctx context.Context) ([]domain.Pph21TerRate, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			id,
			category,
			gross_min::float8,
			gross_max::float8,
			rate_percentage::float8
		FROM pph21_ter_rates
		ORDER BY category ASC, gross_min ASC
	`)
	if err != nil {
		return nil, fmt.Errorf("list pph21 ter rates: %w", err)
	}
	defer rows.Close()

	rates := make([]domain.Pph21TerRate, 0)
	for rows.Next() {
		var item domain.Pph21TerRate
		if err := rows.Scan(
			&item.ID,
			&item.Category,
			&item.GrossMin,
			&item.GrossMax,
			&item.RatePercentage,
		); err != nil {
			return nil, fmt.Errorf("scan pph21 ter rate: %w", err)
		}
		rates = append(rates, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate pph21 ter rates: %w", err)
	}
	return rates, nil
}

func (r *PayrollRepository) CreatePeriod(ctx context.Context, companyID uuid.UUID, month, year int) (*domain.PayrollPeriod, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var period domain.PayrollPeriod
	err := r.pool.QueryRow(ctx, `
		INSERT INTO payroll_periods (company_id, period_month, period_year, status)
		VALUES ($1, $2, $3, $4)
		RETURNING
			id,
			company_id,
			period_month,
			period_year,
			total_gross::float8,
			total_net::float8,
			status,
			finalized_at,
			created_at
	`, companyID, month, year, domain.PayrollStatusDraft).Scan(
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
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return nil, domain.ErrPayrollPeriodAlreadyExists
		}
		return nil, fmt.Errorf("create payroll period: %w", err)
	}
	return &period, nil
}

func (r *PayrollRepository) GetPeriodByID(ctx context.Context, companyID, periodID uuid.UUID) (*domain.PayrollPeriod, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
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
		LIMIT 1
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
		return nil, fmt.Errorf("get payroll period by id: %w", err)
	}
	return &period, nil
}

func (r *PayrollRepository) ListPeriods(ctx context.Context, companyID uuid.UUID) ([]domain.PayrollPeriod, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, `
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
		WHERE company_id = $1
		ORDER BY period_year DESC, period_month DESC, created_at DESC
	`, companyID)
	if err != nil {
		return nil, fmt.Errorf("list payroll periods: %w", err)
	}
	defer rows.Close()

	periods := make([]domain.PayrollPeriod, 0)
	for rows.Next() {
		var p domain.PayrollPeriod
		if err := rows.Scan(
			&p.ID,
			&p.CompanyID,
			&p.PeriodMonth,
			&p.PeriodYear,
			&p.TotalGross,
			&p.TotalNet,
			&p.Status,
			&p.FinalizedAt,
			&p.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan payroll period: %w", err)
		}
		periods = append(periods, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate payroll periods: %w", err)
	}
	return periods, nil
}

func (r *PayrollRepository) DeleteDraftPeriod(ctx context.Context, companyID, periodID uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin delete payroll period tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status string
	err = tx.QueryRow(ctx, `
		SELECT status
		FROM payroll_periods
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, periodID).Scan(&status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrPayrollPeriodNotFound
		}
		return fmt.Errorf("lock payroll period for delete: %w", err)
	}
	// only DRAFT periods can be deleted; calculated/reviewed/finalized periods are preserved
	if status != domain.PayrollStatusDraft {
		return domain.ErrPayrollPeriodLocked
	}

	tag, err := tx.Exec(ctx, `
		DELETE FROM payroll_periods
		WHERE company_id = $1 AND id = $2 AND status = 'DRAFT'
	`, companyID, periodID)
	if err != nil {
		return fmt.Errorf("delete payroll period: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrPayrollPeriodNotFound
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit delete payroll period tx: %w", err)
	}
	return nil
}

func (r *PayrollRepository) GetCompanyWorkDaysAndHolidays(
	ctx context.Context,
	companyID uuid.UUID,
	startDate, endDate string,
) (int, []time.Time, error) {
	if companyID == uuid.Nil {
		return 0, nil, domain.ErrTenantContextRequired
	}

	var workDays int
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(work_days_per_week, 5)
		FROM company_settings
		WHERE company_id = $1
	`, companyID).Scan(&workDays)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			workDays = 5
		} else {
			return 0, nil, fmt.Errorf("get company work days: %w", err)
		}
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
		return 0, nil, fmt.Errorf("list holidays in period: %w", err)
	}
	defer rows.Close()

	holidays := make([]time.Time, 0)
	for rows.Next() {
		var d time.Time
		if err := rows.Scan(&d); err != nil {
			return 0, nil, fmt.Errorf("scan holiday date: %w", err)
		}
		holidays = append(holidays, d)
	}
	if err := rows.Err(); err != nil {
		return 0, nil, fmt.Errorf("iterate holiday dates: %w", err)
	}

	return workDays, holidays, nil
}

func (r *PayrollRepository) GetEmployeePayrollInputs(
	ctx context.Context,
	companyID uuid.UUID,
	month, year int,
) ([]domain.EmployeePayrollInput, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	firstDay := time.Date(year, time.Month(month), 1, 0, 0, 0, 0, time.UTC)
	lastDay := firstDay.AddDate(0, 1, -1)
	startStr := firstDay.Format("2006-01-02")
	endStr := lastDay.Format("2006-01-02")

	rows, err := r.pool.Query(ctx, `
		SELECT
			e.id,
			e.user_id,
			e.nik,
			e.full_name,
			COALESCE(es.basic_salary::float8, 0),
			COALESCE(es.fixed_allowance::float8, 0),
			COALESCE(NULLIF(TRIM(bt.ptkp_status), ''), 'TK/0'),
			COALESCE(att.alpha_count, 0)
		FROM employees e
		LEFT JOIN employee_salaries es
			ON es.employee_id = e.id AND es.company_id = e.company_id
		LEFT JOIN employee_bank_tax bt
			ON bt.employee_id = e.id AND bt.company_id = e.company_id
		LEFT JOIN (
			SELECT employee_id, COUNT(*)::int AS alpha_count
			FROM attendances
			WHERE company_id = $1
			  AND status = 'ALPHA'
			  AND attendance_date >= $2::date
			  AND attendance_date <= $3::date
			GROUP BY employee_id
		) att ON att.employee_id = e.id
		WHERE e.company_id = $1
		  AND e.status = 'ACTIVE'
		  AND e.join_date <= $3::date
		ORDER BY e.nik ASC, e.full_name ASC
	`, companyID, startStr, endStr)
	if err != nil {
		return nil, fmt.Errorf("get employee payroll inputs: %w", err)
	}
	defer rows.Close()

	inputs := make([]domain.EmployeePayrollInput, 0)
	for rows.Next() {
		var item domain.EmployeePayrollInput
		if err := rows.Scan(
			&item.EmployeeID,
			&item.UserID,
			&item.NIK,
			&item.FullName,
			&item.BasicSalary,
			&item.FixedAllowance,
			&item.PTKPStatus,
			&item.AlphaCount,
		); err != nil {
			return nil, fmt.Errorf("scan employee payroll input: %w", err)
		}
		inputs = append(inputs, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate employee payroll inputs: %w", err)
	}
	return inputs, nil
}

func (r *PayrollRepository) SaveCalculatedPayslipsTx(
	ctx context.Context,
	companyID, periodID uuid.UUID,
	payslips []domain.Payslip,
	totalGross, totalNet float64,
) (*domain.PayrollPeriod, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin save calculated payslips tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var currentStatus string
	err = tx.QueryRow(ctx, `
		SELECT status
		FROM payroll_periods
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, periodID).Scan(&currentStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrPayrollPeriodNotFound
		}
		return nil, fmt.Errorf("lock payroll period for calculate: %w", err)
	}
	if currentStatus == domain.PayrollStatusFinalized {
		return nil, domain.ErrPayrollPeriodLocked
	}

	empIDs := make([]uuid.UUID, 0, len(payslips))
	for _, ps := range payslips {
		empIDs = append(empIDs, ps.EmployeeID)
		_, err := tx.Exec(ctx, `
			INSERT INTO payslips (
				company_id,
				payroll_period_id,
				employee_id,
				basic_salary,
				allowance,
				working_days,
				alpha_count,
				alpha_cut,
				bpjs_kes_cut,
				bpjs_tk_cut,
				pph21_ter_cut,
				take_home_pay,
				taxable_gross,
				ter_category,
				ter_rate,
				ptkp_status,
				bpjs_kes_basis,
				bpjs_jp_basis
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
			ON CONFLICT (payroll_period_id, employee_id) DO UPDATE SET
				basic_salary   = EXCLUDED.basic_salary,
				allowance      = EXCLUDED.allowance,
				working_days   = EXCLUDED.working_days,
				alpha_count    = EXCLUDED.alpha_count,
				alpha_cut      = EXCLUDED.alpha_cut,
				bpjs_kes_cut   = EXCLUDED.bpjs_kes_cut,
				bpjs_tk_cut    = EXCLUDED.bpjs_tk_cut,
				pph21_ter_cut  = EXCLUDED.pph21_ter_cut,
				take_home_pay  = EXCLUDED.take_home_pay,
				taxable_gross  = EXCLUDED.taxable_gross,
				ter_category   = EXCLUDED.ter_category,
				ter_rate       = EXCLUDED.ter_rate,
				ptkp_status    = EXCLUDED.ptkp_status,
				bpjs_kes_basis = EXCLUDED.bpjs_kes_basis,
				bpjs_jp_basis  = EXCLUDED.bpjs_jp_basis
		`,
			companyID,
			periodID,
			ps.EmployeeID,
			ps.BasicSalary,
			ps.Allowance,
			ps.WorkingDays,
			ps.AlphaCount,
			ps.AlphaCut,
			ps.BpjsKesCut,
			ps.BpjsTkCut,
			ps.Pph21TerCut,
			ps.TakeHomePay,
			ps.TaxableGross,
			ps.TERCategory,
			ps.TERRate,
			ps.PTKPStatus,
			ps.BpjsKesBasis,
			ps.BpjsJpBasis,
		)
		if err != nil {
			return nil, fmt.Errorf("upsert payslip for employee %s: %w", ps.EmployeeID, err)
		}
	}

	// prune stale payslips if active employee roster shrank before recalculation
	if len(empIDs) == 0 {
		if _, err := tx.Exec(ctx, `
			DELETE FROM payslips
			WHERE company_id = $1 AND payroll_period_id = $2
		`, companyID, periodID); err != nil {
			return nil, fmt.Errorf("clear empty period payslips: %w", err)
		}
	} else {
		if _, err := tx.Exec(ctx, `
			DELETE FROM payslips
			WHERE company_id = $1
			  AND payroll_period_id = $2
			  AND NOT (employee_id = ANY($3))
		`, companyID, periodID, empIDs); err != nil {
			return nil, fmt.Errorf("prune stale payslips: %w", err)
		}
	}

	var updated domain.PayrollPeriod
	err = tx.QueryRow(ctx, `
		UPDATE payroll_periods
		SET total_gross = $3,
		    total_net   = $4,
		    status      = $5
		WHERE company_id = $1 AND id = $2
		RETURNING
			id,
			company_id,
			period_month,
			period_year,
			total_gross::float8,
			total_net::float8,
			status,
			finalized_at,
			created_at
	`, companyID, periodID, totalGross, totalNet, domain.PayrollStatusCalculated).Scan(
		&updated.ID,
		&updated.CompanyID,
		&updated.PeriodMonth,
		&updated.PeriodYear,
		&updated.TotalGross,
		&updated.TotalNet,
		&updated.Status,
		&updated.FinalizedAt,
		&updated.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("update payroll period totals: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit save calculated payslips tx: %w", err)
	}
	return &updated, nil
}

func (r *PayrollRepository) GetPayslipsByPeriod(ctx context.Context, companyID, periodID uuid.UUID) ([]domain.PayslipDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, payslipDetailSelectQuery()+`
		WHERE p.company_id = $1
		  AND p.payroll_period_id = $2
		ORDER BY e.nik ASC, e.full_name ASC
	`, companyID, periodID)
	if err != nil {
		return nil, fmt.Errorf("get payslips by period: %w", err)
	}
	defer rows.Close()

	return scanPayslipDetails(rows)
}

func (r *PayrollRepository) MarkPeriodReviewed(ctx context.Context, companyID, periodID uuid.UUID) (*domain.PayrollPeriod, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin review payroll period tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var currentStatus string
	err = tx.QueryRow(ctx, `
		SELECT status
		FROM payroll_periods
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, periodID).Scan(&currentStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrPayrollPeriodNotFound
		}
		return nil, fmt.Errorf("lock payroll period for review: %w", err)
	}
	if currentStatus == domain.PayrollStatusFinalized {
		return nil, domain.ErrPayrollPeriodLocked
	}
	if currentStatus != domain.PayrollStatusCalculated {
		return nil, domain.ErrPayrollInvalidTransition
	}

	var updated domain.PayrollPeriod
	err = tx.QueryRow(ctx, `
		UPDATE payroll_periods
		SET status = $3
		WHERE company_id = $1 AND id = $2
		RETURNING
			id,
			company_id,
			period_month,
			period_year,
			total_gross::float8,
			total_net::float8,
			status,
			finalized_at,
			created_at
	`, companyID, periodID, domain.PayrollStatusReviewedByHC).Scan(
		&updated.ID,
		&updated.CompanyID,
		&updated.PeriodMonth,
		&updated.PeriodYear,
		&updated.TotalGross,
		&updated.TotalNet,
		&updated.Status,
		&updated.FinalizedAt,
		&updated.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("mark payroll period reviewed: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit review payroll period tx: %w", err)
	}
	return &updated, nil
}

func (r *PayrollRepository) FinalizePeriodTx(
	ctx context.Context,
	companyID, periodID uuid.UUID,
	finalizedAt time.Time,
	pdfURLMap, verificationCodeMap map[uuid.UUID]string,
) (*domain.PayrollPeriod, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin finalize payroll period tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var currentStatus string
	err = tx.QueryRow(ctx, `
		SELECT status
		FROM payroll_periods
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, periodID).Scan(&currentStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrPayrollPeriodNotFound
		}
		return nil, fmt.Errorf("lock payroll period for finalize: %w", err)
	}
	if currentStatus == domain.PayrollStatusFinalized {
		return nil, domain.ErrPayrollPeriodLocked
	}
	if currentStatus != domain.PayrollStatusReviewedByHC {
		return nil, domain.ErrPayrollInvalidTransition
	}

	for payslipID, pdfKey := range pdfURLMap {
		verificationCode := verificationCodeMap[payslipID]
		if _, err := tx.Exec(ctx, `
			UPDATE payslips
			SET payslip_pdf_url = $1,
			    verification_code = COALESCE(NULLIF(BTRIM($2), ''), verification_code)
			WHERE company_id = $3
			  AND payroll_period_id = $4
			  AND id = $5
		`, pdfKey, verificationCode, companyID, periodID, payslipID); err != nil {
			return nil, fmt.Errorf("update payslip pdf url %s: %w", payslipID, err)
		}
	}

	var updated domain.PayrollPeriod
	err = tx.QueryRow(ctx, `
		UPDATE payroll_periods
		SET status       = $3,
		    finalized_at = $4
		WHERE company_id = $1 AND id = $2
		RETURNING
			id,
			company_id,
			period_month,
			period_year,
			total_gross::float8,
			total_net::float8,
			status,
			finalized_at,
			created_at
	`, companyID, periodID, domain.PayrollStatusFinalized, finalizedAt).Scan(
		&updated.ID,
		&updated.CompanyID,
		&updated.PeriodMonth,
		&updated.PeriodYear,
		&updated.TotalGross,
		&updated.TotalNet,
		&updated.Status,
		&updated.FinalizedAt,
		&updated.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("finalize payroll period: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit finalize payroll period tx: %w", err)
	}
	return &updated, nil
}

func (r *PayrollRepository) GetPayslipByID(ctx context.Context, companyID, periodID, payslipID uuid.UUID) (*domain.PayslipDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	row := r.pool.QueryRow(ctx, payslipDetailSelectQuery()+`
		WHERE p.company_id = $1
		  AND p.payroll_period_id = $2
		  AND p.id = $3
		LIMIT 1
	`, companyID, periodID, payslipID)

	detail, err := scanPayslipDetailRow(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrPayslipNotFound
		}
		return nil, fmt.Errorf("get payslip by id: %w", err)
	}
	return detail, nil
}

func (r *PayrollRepository) ListMyPayslips(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.PayslipDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, payslipDetailSelectQuery()+`
		WHERE p.company_id = $1
		  AND p.employee_id = $2
		  AND pp.status = $3
		ORDER BY pp.period_year DESC, pp.period_month DESC, p.created_at DESC
	`, companyID, employeeID, domain.PayrollStatusFinalized)
	if err != nil {
		return nil, fmt.Errorf("list my payslips: %w", err)
	}
	defer rows.Close()

	return scanPayslipDetails(rows)
}

func (r *PayrollRepository) GetMyPayslipByID(ctx context.Context, companyID, employeeID, payslipID uuid.UUID) (*domain.PayslipDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	row := r.pool.QueryRow(ctx, payslipDetailSelectQuery()+`
		WHERE p.company_id = $1
		  AND p.employee_id = $2
		  AND p.id = $3
		  AND pp.status = $4
		LIMIT 1
	`, companyID, employeeID, payslipID, domain.PayrollStatusFinalized)

	detail, err := scanPayslipDetailRow(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrPayslipNotFound
		}
		return nil, fmt.Errorf("get my payslip by id: %w", err)
	}
	return detail, nil
}

func payslipDetailSelectQuery() string {
	return `
		SELECT
			p.id,
			p.company_id,
			p.payroll_period_id,
			p.employee_id,
			e.user_id,
			c.name,
			c.logo_url,
			c.address,
			c.tax_id,
			c.signatory_name,
			c.signatory_title,
			c.brand_color,
			pp.period_month,
			pp.period_year,
			pp.status,
			pp.finalized_at,
			e.nik,
			e.full_name,
			d.name,
			pos.name,
			-- snapshot first so a later ptkp change never rewrites a calculated slip
			COALESCE(NULLIF(TRIM(p.ptkp_status), ''), NULLIF(TRIM(bt.ptkp_status), ''), 'TK/0'),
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
			p.verification_code,
			p.created_at,
			p.taxable_gross::float8,
			p.ter_category,
			p.ter_rate::float8,
			p.bpjs_kes_basis::float8,
			p.bpjs_jp_basis::float8
		FROM payslips p
		INNER JOIN payroll_periods pp
			ON pp.id = p.payroll_period_id AND pp.company_id = p.company_id
		INNER JOIN companies c
			ON c.id = p.company_id
		INNER JOIN employees e
			ON e.id = p.employee_id AND e.company_id = p.company_id
		INNER JOIN departments d
			ON d.id = e.department_id AND d.company_id = p.company_id
		INNER JOIN positions pos
			ON pos.id = e.position_id AND pos.company_id = p.company_id
		LEFT JOIN employee_bank_tax bt
			ON bt.employee_id = e.id AND bt.company_id = e.company_id
	`
}

func scanPayslipDetailRow(row pgx.Row) (*domain.PayslipDetail, error) {
	var d domain.PayslipDetail
	err := row.Scan(
		&d.ID,
		&d.CompanyID,
		&d.PayrollPeriodID,
		&d.EmployeeID,
		&d.UserID,
		&d.CompanyName,
		&d.CompanyLogoURL,
		&d.CompanyAddress,
		&d.CompanyTaxID,
		&d.CompanySignatoryName,
		&d.CompanySignatoryTitle,
		&d.CompanyBrandColor,
		&d.PeriodMonth,
		&d.PeriodYear,
		&d.PeriodStatus,
		&d.FinalizedAt,
		&d.EmployeeNIK,
		&d.EmployeeName,
		&d.DepartmentName,
		&d.PositionName,
		&d.PTKPStatus,
		&d.BankName,
		&d.BankAccountNumber,
		&d.NPWP,
		&d.BasicSalary,
		&d.Allowance,
		&d.WorkingDays,
		&d.AlphaCount,
		&d.AlphaCut,
		&d.BpjsKesCut,
		&d.BpjsTkCut,
		&d.Pph21TerCut,
		&d.TakeHomePay,
		&d.PayslipPDFURL,
		&d.VerificationCode,
		&d.CreatedAt,
		&d.TaxableGross,
		&d.TERCategory,
		&d.TERRate,
		&d.BpjsKesBasis,
		&d.BpjsJpBasis,
	)
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func scanPayslipDetails(rows pgx.Rows) ([]domain.PayslipDetail, error) {
	items := make([]domain.PayslipDetail, 0)
	for rows.Next() {
		item, err := scanPayslipDetailRow(rows)
		if err != nil {
			return nil, fmt.Errorf("scan payslip detail: %w", err)
		}
		items = append(items, *item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate payslip details: %w", err)
	}
	return items, nil
}
