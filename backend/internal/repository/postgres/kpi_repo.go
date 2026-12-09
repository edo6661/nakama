package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type KPIRepository struct {
	pool *pgxpool.Pool
}

var _ domain.KPIRepository = (*KPIRepository)(nil)

func NewKPIRepository(pool *pgxpool.Pool) *KPIRepository {
	return &KPIRepository{pool: pool}
}

func (r *KPIRepository) ListKPIs(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	quarter, year int,
) ([]domain.KPI, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, `
		SELECT
			k.id,
			k.company_id,
			k.employee_id,
			e.full_name,
			e.nik,
			e.reports_to_id,
			k.quarter,
			k.year,
			k.title,
			k.weight_percentage,
			k.target_metric,
			k.actual_metric,
			k.score::float8,
			k.feedback,
			k.created_at
		FROM kpis k
		INNER JOIN employees e ON e.id = k.employee_id AND e.company_id = k.company_id
		WHERE k.company_id = $1
		  AND k.employee_id = $2
		  AND k.quarter = $3
		  AND k.year = $4
		ORDER BY k.created_at ASC, k.id ASC
	`, companyID, employeeID, quarter, year)
	if err != nil {
		return nil, fmt.Errorf("list kpis: %w", err)
	}
	defer rows.Close()

	items := make([]domain.KPI, 0)
	for rows.Next() {
		var item domain.KPI
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.EmployeeID,
			&item.EmployeeName,
			&item.EmployeeNIK,
			&item.EmployeeReportsToID,
			&item.Quarter,
			&item.Year,
			&item.Title,
			&item.WeightPercentage,
			&item.TargetMetric,
			&item.ActualMetric,
			&item.Score,
			&item.Feedback,
			&item.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan kpi: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate kpis: %w", err)
	}
	return items, nil
}

func (r *KPIRepository) ListPendingTeamKPIReviews(
	ctx context.Context,
	companyID uuid.UUID,
	managerEmployeeID *uuid.UUID,
	isHC bool,
) ([]domain.KPI, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if !isHC && (managerEmployeeID == nil || *managerEmployeeID == uuid.Nil) {
		return make([]domain.KPI, 0), nil
	}

	var rows pgx.Rows
	var err error
	if isHC {
		rows, err = r.pool.Query(ctx, `
			SELECT
				k.id,
				k.company_id,
				k.employee_id,
				e.full_name,
				e.nik,
				e.reports_to_id,
				k.quarter,
				k.year,
				k.title,
				k.weight_percentage,
				k.target_metric,
				k.actual_metric,
				k.score::float8,
				k.feedback,
				k.created_at
			FROM kpis k
			INNER JOIN employees e ON e.id = k.employee_id AND e.company_id = k.company_id
			WHERE k.company_id = $1
			  AND k.actual_metric IS NOT NULL
			  AND BTRIM(k.actual_metric) <> ''
			  AND k.score = 0
			  AND ($2::uuid IS NULL OR k.employee_id <> $2)
			ORDER BY k.year DESC, k.quarter DESC, e.full_name ASC, k.created_at ASC
		`, companyID, managerEmployeeID)
	} else {
		rows, err = r.pool.Query(ctx, `
			SELECT
				k.id,
				k.company_id,
				k.employee_id,
				e.full_name,
				e.nik,
				e.reports_to_id,
				k.quarter,
				k.year,
				k.title,
				k.weight_percentage,
				k.target_metric,
				k.actual_metric,
				k.score::float8,
				k.feedback,
				k.created_at
			FROM kpis k
			INNER JOIN employees e ON e.id = k.employee_id AND e.company_id = k.company_id
			WHERE k.company_id = $1
			  AND e.reports_to_id = $2
			  AND k.employee_id <> $2
			  AND k.actual_metric IS NOT NULL
			  AND BTRIM(k.actual_metric) <> ''
			  AND k.score = 0
			ORDER BY k.year DESC, k.quarter DESC, e.full_name ASC, k.created_at ASC
		`, companyID, *managerEmployeeID)
	}
	if err != nil {
		return nil, fmt.Errorf("list pending team kpi reviews: %w", err)
	}
	defer rows.Close()

	items := make([]domain.KPI, 0)
	for rows.Next() {
		var item domain.KPI
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.EmployeeID,
			&item.EmployeeName,
			&item.EmployeeNIK,
			&item.EmployeeReportsToID,
			&item.Quarter,
			&item.Year,
			&item.Title,
			&item.WeightPercentage,
			&item.TargetMetric,
			&item.ActualMetric,
			&item.Score,
			&item.Feedback,
			&item.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan pending team kpi review: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate pending team kpi reviews: %w", err)
	}
	return items, nil
}

func (r *KPIRepository) GetTotalWeight(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	quarter, year int,
) (int, error) {
	if companyID == uuid.Nil {
		return 0, domain.ErrTenantContextRequired
	}

	var totalWeight int
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(SUM(weight_percentage), 0)
		FROM kpis
		WHERE company_id = $1
		  AND employee_id = $2
		  AND quarter = $3
		  AND year = $4
	`, companyID, employeeID, quarter, year).Scan(&totalWeight)
	if err != nil {
		return 0, fmt.Errorf("get total kpi weight: %w", err)
	}
	return totalWeight, nil
}

func (r *KPIRepository) GetKPIByID(ctx context.Context, companyID, kpiID uuid.UUID) (*domain.KPI, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var item domain.KPI
	err := r.pool.QueryRow(ctx, `
		SELECT
			k.id,
			k.company_id,
			k.employee_id,
			e.full_name,
			e.nik,
			e.reports_to_id,
			k.quarter,
			k.year,
			k.title,
			k.weight_percentage,
			k.target_metric,
			k.actual_metric,
			k.score::float8,
			k.feedback,
			k.created_at
		FROM kpis k
		INNER JOIN employees e ON e.id = k.employee_id AND e.company_id = k.company_id
		WHERE k.company_id = $1
		  AND k.id = $2
	`, companyID, kpiID).Scan(
		&item.ID,
		&item.CompanyID,
		&item.EmployeeID,
		&item.EmployeeName,
		&item.EmployeeNIK,
		&item.EmployeeReportsToID,
		&item.Quarter,
		&item.Year,
		&item.Title,
		&item.WeightPercentage,
		&item.TargetMetric,
		&item.ActualMetric,
		&item.Score,
		&item.Feedback,
		&item.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrKPINotFound
		}
		return nil, fmt.Errorf("get kpi by id: %w", err)
	}
	return &item, nil
}

func (r *KPIRepository) CreateKPI(ctx context.Context, kpi *domain.KPI) (*domain.KPI, error) {
	if kpi.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin create kpi tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// serialize concurrent kpi mutations per employee to enforce 100% quarterly cap atomically
	var lockedEmpID uuid.UUID
	if err := tx.QueryRow(ctx, `
		SELECT id FROM employees WHERE company_id = $1 AND id = $2 FOR UPDATE
	`, kpi.CompanyID, kpi.EmployeeID).Scan(&lockedEmpID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeNotFound
		}
		return nil, fmt.Errorf("lock employee for kpi create: %w", err)
	}

	var existingWeight int
	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(SUM(weight_percentage), 0)
		FROM kpis
		WHERE company_id = $1 AND employee_id = $2 AND quarter = $3 AND year = $4
	`, kpi.CompanyID, kpi.EmployeeID, kpi.Quarter, kpi.Year).Scan(&existingWeight); err != nil {
		return nil, fmt.Errorf("sum kpi weight in tx: %w", err)
	}
	if existingWeight+kpi.WeightPercentage > 100 {
		return nil, domain.ErrKPIWeightExceeded
	}

	var id uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO kpis (
			company_id,
			employee_id,
			quarter,
			year,
			title,
			weight_percentage,
			target_metric
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id
	`,
		kpi.CompanyID,
		kpi.EmployeeID,
		kpi.Quarter,
		kpi.Year,
		kpi.Title,
		kpi.WeightPercentage,
		kpi.TargetMetric,
	).Scan(&id)
	if err != nil {
		return nil, fmt.Errorf("create kpi: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit create kpi tx: %w", err)
	}

	return r.GetKPIByID(ctx, kpi.CompanyID, id)
}

func (r *KPIRepository) UpdateKPI(
	ctx context.Context,
	companyID, kpiID uuid.UUID,
	title string,
	weightPercentage int,
	targetMetric string,
) (*domain.KPI, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin update kpi tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var employeeID uuid.UUID
	var quarter, year int
	if err := tx.QueryRow(ctx, `
		SELECT employee_id, quarter, year
		FROM kpis
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, kpiID).Scan(&employeeID, &quarter, &year); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrKPINotFound
		}
		return nil, fmt.Errorf("lock kpi for update: %w", err)
	}

	var lockedEmpID uuid.UUID
	if err := tx.QueryRow(ctx, `
		SELECT id FROM employees WHERE company_id = $1 AND id = $2 FOR UPDATE
	`, companyID, employeeID).Scan(&lockedEmpID); err != nil {
		return nil, fmt.Errorf("lock employee for kpi update: %w", err)
	}

	var otherWeight int
	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(SUM(weight_percentage), 0)
		FROM kpis
		WHERE company_id = $1 AND employee_id = $2 AND quarter = $3 AND year = $4 AND id <> $5
	`, companyID, employeeID, quarter, year, kpiID).Scan(&otherWeight); err != nil {
		return nil, fmt.Errorf("sum other kpi weights in tx: %w", err)
	}
	if otherWeight+weightPercentage > 100 {
		return nil, domain.ErrKPIWeightExceeded
	}

	tag, err := tx.Exec(ctx, `
		UPDATE kpis
		SET title = $3,
		    weight_percentage = $4,
		    target_metric = $5
		WHERE company_id = $1
		  AND id = $2
	`, companyID, kpiID, title, weightPercentage, targetMetric)
	if err != nil {
		return nil, fmt.Errorf("update kpi: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrKPINotFound
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit update kpi tx: %w", err)
	}

	return r.GetKPIByID(ctx, companyID, kpiID)
}

func (r *KPIRepository) UpdateKPIActual(
	ctx context.Context,
	companyID, kpiID uuid.UUID,
	actualMetric string,
) (*domain.KPI, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `
		UPDATE kpis
		SET actual_metric = $3
		WHERE company_id = $1
		  AND id = $2
	`, companyID, kpiID, actualMetric)
	if err != nil {
		return nil, fmt.Errorf("update kpi actual: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrKPINotFound
	}

	return r.GetKPIByID(ctx, companyID, kpiID)
}

func (r *KPIRepository) ReviewKPI(
	ctx context.Context,
	companyID, kpiID uuid.UUID,
	score float64,
	feedback *string,
) (*domain.KPI, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `
		UPDATE kpis
		SET score = $3,
		    feedback = $4
		WHERE company_id = $1
		  AND id = $2
	`, companyID, kpiID, score, feedback)
	if err != nil {
		return nil, fmt.Errorf("review kpi: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrKPINotFound
	}

	return r.GetKPIByID(ctx, companyID, kpiID)
}

func (r *KPIRepository) DeleteKPI(ctx context.Context, companyID, kpiID uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `
		DELETE FROM kpis
		WHERE company_id = $1
		  AND id = $2
	`, companyID, kpiID)
	if err != nil {
		return fmt.Errorf("delete kpi: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrKPINotFound
	}
	return nil
}
