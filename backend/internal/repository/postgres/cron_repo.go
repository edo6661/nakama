package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	defaultCronLogLimit = 50
	maxCronLogLimit     = 100
	alphaAutoNote       = "Auto-marked ALPHA by 23:59 WIB scheduler"
)

type CronRepository struct {
	pool *pgxpool.Pool
}

var _ domain.CronRepository = (*CronRepository)(nil)

func NewCronRepository(pool *pgxpool.Pool) *CronRepository {
	return &CronRepository{pool: pool}
}

func (r *CronRepository) ListAllCompanyIDs(ctx context.Context) ([]uuid.UUID, error) {
	rows, err := r.pool.Query(ctx, `SELECT id FROM companies ORDER BY created_at ASC`)
	if err != nil {
		return nil, fmt.Errorf("list company ids: %w", err)
	}
	defer rows.Close()

	ids := make([]uuid.UUID, 0)
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan company id: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate company ids: %w", err)
	}
	return ids, nil
}

func (r *CronRepository) MarkAlphaForCompany(ctx context.Context, companyID uuid.UUID, targetDate time.Time) (int, error) {
	if companyID == uuid.Nil {
		return 0, domain.ErrTenantContextRequired
	}

	dateStr := targetDate.Format("2006-01-02")

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("begin mark-alpha tx: %w", err)
	}
	defer tx.Rollback(ctx)

	// leave module lands in migration 000006; keep cron safe before and after that table exists
	var leaveTableExists bool
	if err := tx.QueryRow(ctx, `SELECT to_regclass('public.leave_requests') IS NOT NULL`).Scan(&leaveTableExists); err != nil {
		return 0, fmt.Errorf("check leave_requests table: %w", err)
	}

	leaveFilter := ""
	if leaveTableExists {
		leaveFilter = `
			AND NOT EXISTS (
				SELECT 1
				FROM leave_requests lr
				WHERE lr.company_id = $1
					AND lr.employee_id = e.id
					AND lr.status = 'APPROVED'
					AND $2::date BETWEEN lr.start_date AND lr.end_date
			)`
	}

	query := fmt.Sprintf(`
		INSERT INTO attendances (
			company_id,
			employee_id,
			attendance_date,
			status,
			notes
		)
		SELECT
			e.company_id,
			e.id,
			$2::date,
			$3,
			$4
		FROM employees e
		LEFT JOIN company_settings cs ON cs.company_id = e.company_id
		WHERE e.company_id = $1
			AND e.status = 'ACTIVE'
			AND e.join_date <= $2::date
			AND NOT EXISTS (
				SELECT 1
				FROM attendances a
				WHERE a.company_id = $1
					AND a.employee_id = e.id
					AND a.attendance_date = $2::date
			)
			AND NOT EXISTS (
				SELECT 1
				FROM employee_schedules es
				WHERE es.company_id = $1
					AND es.employee_id = e.id
					AND es.schedule_date = $2::date
					AND es.is_day_off = TRUE
			)
			AND NOT EXISTS (
				SELECT 1
				FROM holidays h
				WHERE h.company_id = $1
					AND h.holiday_date = $2::date
			)
			%s
			AND NOT (
				(
					(COALESCE(cs.work_days_per_week, 5) = 5 AND EXTRACT(DOW FROM $2::date) IN (0, 6))
					OR
					(COALESCE(cs.work_days_per_week, 5) = 6 AND EXTRACT(DOW FROM $2::date) = 0)
				)
				AND NOT EXISTS (
					SELECT 1
					FROM employee_schedules esw
					WHERE esw.company_id = $1
						AND esw.employee_id = e.id
						AND esw.schedule_date = $2::date
						AND esw.is_day_off = FALSE
				)
			)
		ON CONFLICT (employee_id, attendance_date) DO NOTHING
	`, leaveFilter)

	ct, err := tx.Exec(
		ctx,
		query,
		companyID,
		dateStr,
		domain.AttendanceStatusAlpha,
		alphaAutoNote,
	)
	if err != nil {
		return 0, fmt.Errorf("mark alpha for company %s on %s: %w", companyID, dateStr, err)
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("commit mark-alpha tx: %w", err)
	}

	return int(ct.RowsAffected()), nil
}

func (r *CronRepository) InsertCronLog(ctx context.Context, logEntry *domain.CronLog) (*domain.CronLog, error) {
	if logEntry == nil {
		return nil, fmt.Errorf("cron log payload is required")
	}
	if logEntry.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	jobName := strings.TrimSpace(logEntry.JobName)
	if jobName == "" {
		jobName = domain.CronJobDailyAutoAlpha
	}
	status := strings.TrimSpace(logEntry.Status)
	if status == "" {
		status = domain.CronStatusSuccess
	}

	executedAt := logEntry.ExecutedAt
	if executedAt.IsZero() {
		executedAt = time.Now()
	}

	var created domain.CronLog
	err := r.pool.QueryRow(
		ctx,
		`
			INSERT INTO cron_logs (
				company_id,
				job_name,
				status,
				records_processed,
				error_message,
				executed_at
			) VALUES ($1, $2, $3, $4, $5, $6)
			RETURNING
				id,
				company_id,
				job_name,
				status,
				records_processed,
				error_message,
				executed_at
		`,
		logEntry.CompanyID,
		jobName,
		status,
		logEntry.RecordsProcessed,
		logEntry.ErrorMessage,
		executedAt,
	).Scan(
		&created.ID,
		&created.CompanyID,
		&created.JobName,
		&created.Status,
		&created.RecordsProcessed,
		&created.ErrorMessage,
		&created.ExecutedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("insert cron log: %w", err)
	}
	return &created, nil
}

func (r *CronRepository) ListCronLogs(ctx context.Context, companyID uuid.UUID, limit int) ([]domain.CronLog, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if limit <= 0 {
		limit = defaultCronLogLimit
	} else if limit > maxCronLogLimit {
		limit = maxCronLogLimit
	}

	rows, err := r.pool.Query(
		ctx,
		`
			SELECT
				id,
				company_id,
				job_name,
				status,
				records_processed,
				error_message,
				executed_at
			FROM cron_logs
			WHERE company_id = $1
			ORDER BY executed_at DESC
			LIMIT $2
		`,
		companyID,
		limit,
	)
	if err != nil {
		return nil, fmt.Errorf("list cron logs: %w", err)
	}
	defer rows.Close()

	items := make([]domain.CronLog, 0, limit)
	for rows.Next() {
		var item domain.CronLog
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.JobName,
			&item.Status,
			&item.RecordsProcessed,
			&item.ErrorMessage,
			&item.ExecutedAt,
		); err != nil {
			return nil, fmt.Errorf("scan cron log: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate cron logs: %w", err)
	}
	return items, nil
}
