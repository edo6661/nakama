package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type MasterRepository struct {
	pool *pgxpool.Pool
}

var _ domain.MasterRepository = (*MasterRepository)(nil)

func NewMasterRepository(pool *pgxpool.Pool) *MasterRepository {
	return &MasterRepository{pool: pool}
}

// --- Departments ---

func (r *MasterRepository) ListDepartments(ctx context.Context, companyID uuid.UUID) ([]domain.Department, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, created_at
		FROM departments
		WHERE company_id = $1
		ORDER BY name ASC, created_at ASC
	`
	rows, err := r.pool.Query(ctx, query, companyID)
	if err != nil {
		return nil, fmt.Errorf("list departments: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Department, 0)
	for rows.Next() {
		var d domain.Department
		if err := rows.Scan(&d.ID, &d.CompanyID, &d.Name, &d.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan department: %w", err)
		}
		items = append(items, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate departments: %w", err)
	}

	return items, nil
}

func (r *MasterRepository) GetDepartmentByID(ctx context.Context, companyID, id uuid.UUID) (*domain.Department, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, created_at
		FROM departments
		WHERE id = $1 AND company_id = $2
		LIMIT 1
	`
	var d domain.Department
	if err := r.pool.QueryRow(ctx, query, id, companyID).Scan(&d.ID, &d.CompanyID, &d.Name, &d.CreatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		return nil, fmt.Errorf("get department: %w", err)
	}
	return &d, nil
}

func (r *MasterRepository) CreateDepartment(ctx context.Context, companyID uuid.UUID, input domain.DepartmentInput) (*domain.Department, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		INSERT INTO departments (company_id, name)
		VALUES ($1, $2)
		RETURNING id, company_id, name, created_at
	`
	var d domain.Department
	if err := r.pool.QueryRow(ctx, query, companyID, input.Name).Scan(&d.ID, &d.CompanyID, &d.Name, &d.CreatedAt); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create department: %w", err)
	}
	return &d, nil
}

func (r *MasterRepository) UpdateDepartment(ctx context.Context, companyID, id uuid.UUID, input domain.DepartmentInput) (*domain.Department, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		UPDATE departments
		SET name = $1
		WHERE id = $2 AND company_id = $3
		RETURNING id, company_id, name, created_at
	`
	var d domain.Department
	if err := r.pool.QueryRow(ctx, query, input.Name, id, companyID).Scan(&d.ID, &d.CompanyID, &d.Name, &d.CreatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update department: %w", err)
	}
	return &d, nil
}

func (r *MasterRepository) DeleteDepartment(ctx context.Context, companyID, id uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `DELETE FROM departments WHERE id = $1 AND company_id = $2`, id, companyID)
	if err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return mapped
		}
		return fmt.Errorf("delete department: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrMasterNotFound
	}
	return nil
}

// --- Positions ---

func (r *MasterRepository) ListPositions(ctx context.Context, companyID uuid.UUID, departmentID *uuid.UUID) ([]domain.Position, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	conditions := []string{"p.company_id = $1"}
	args := []any{companyID}
	if departmentID != nil && *departmentID != uuid.Nil {
		conditions = append(conditions, "p.department_id = $2")
		args = append(args, *departmentID)
	}

	query := fmt.Sprintf(`
		SELECT p.id, p.company_id, p.department_id, d.name, p.name, p.created_at
		FROM positions p
		INNER JOIN departments d ON d.id = p.department_id AND d.company_id = p.company_id
		WHERE %s
		ORDER BY d.name ASC, p.name ASC
	`, strings.Join(conditions, " AND "))

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list positions: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Position, 0)
	for rows.Next() {
		var p domain.Position
		if err := rows.Scan(&p.ID, &p.CompanyID, &p.DepartmentID, &p.DepartmentName, &p.Name, &p.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan position: %w", err)
		}
		items = append(items, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate positions: %w", err)
	}

	return items, nil
}

func (r *MasterRepository) GetPositionByID(ctx context.Context, companyID, id uuid.UUID) (*domain.Position, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT p.id, p.company_id, p.department_id, d.name, p.name, p.created_at
		FROM positions p
		INNER JOIN departments d ON d.id = p.department_id AND d.company_id = p.company_id
		WHERE p.id = $1 AND p.company_id = $2
		LIMIT 1
	`
	var p domain.Position
	if err := r.pool.QueryRow(ctx, query, id, companyID).Scan(
		&p.ID, &p.CompanyID, &p.DepartmentID, &p.DepartmentName, &p.Name, &p.CreatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		return nil, fmt.Errorf("get position: %w", err)
	}
	return &p, nil
}

func (r *MasterRepository) CreatePosition(ctx context.Context, companyID uuid.UUID, input domain.PositionInput) (*domain.Position, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	// verify department belongs to the active tenant before linking
	var deptName string
	if err := r.pool.QueryRow(
		ctx,
		`SELECT name FROM departments WHERE id = $1 AND company_id = $2 LIMIT 1`,
		input.DepartmentID,
		companyID,
	).Scan(&deptName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrDepartmentNotFound
		}
		return nil, fmt.Errorf("verify position department: %w", err)
	}

	const query = `
		INSERT INTO positions (company_id, department_id, name)
		VALUES ($1, $2, $3)
		RETURNING id, company_id, department_id, name, created_at
	`
	var p domain.Position
	if err := r.pool.QueryRow(ctx, query, companyID, input.DepartmentID, input.Name).Scan(
		&p.ID, &p.CompanyID, &p.DepartmentID, &p.Name, &p.CreatedAt,
	); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create position: %w", err)
	}
	p.DepartmentName = deptName
	return &p, nil
}

func (r *MasterRepository) UpdatePosition(ctx context.Context, companyID, id uuid.UUID, input domain.PositionInput) (*domain.Position, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	// verify department belongs to the active tenant before updating
	var deptName string
	if err := r.pool.QueryRow(
		ctx,
		`SELECT name FROM departments WHERE id = $1 AND company_id = $2 LIMIT 1`,
		input.DepartmentID,
		companyID,
	).Scan(&deptName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrDepartmentNotFound
		}
		return nil, fmt.Errorf("verify position department: %w", err)
	}

	const query = `
		UPDATE positions
		SET department_id = $1, name = $2
		WHERE id = $3 AND company_id = $4
		RETURNING id, company_id, department_id, name, created_at
	`
	var p domain.Position
	if err := r.pool.QueryRow(ctx, query, input.DepartmentID, input.Name, id, companyID).Scan(
		&p.ID, &p.CompanyID, &p.DepartmentID, &p.Name, &p.CreatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update position: %w", err)
	}
	p.DepartmentName = deptName
	return &p, nil
}

func (r *MasterRepository) DeletePosition(ctx context.Context, companyID, id uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `DELETE FROM positions WHERE id = $1 AND company_id = $2`, id, companyID)
	if err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return mapped
		}
		return fmt.Errorf("delete position: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrMasterNotFound
	}
	return nil
}

// --- Branches ---

func (r *MasterRepository) ListBranches(ctx context.Context, companyID uuid.UUID) ([]domain.Branch, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, address, latitude::float8, longitude::float8, radius_meters, created_at
		FROM branches
		WHERE company_id = $1
		ORDER BY name ASC, created_at ASC
	`
	rows, err := r.pool.Query(ctx, query, companyID)
	if err != nil {
		return nil, fmt.Errorf("list branches: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Branch, 0)
	for rows.Next() {
		var b domain.Branch
		if err := rows.Scan(&b.ID, &b.CompanyID, &b.Name, &b.Address, &b.Latitude, &b.Longitude, &b.RadiusMeters, &b.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan branch: %w", err)
		}
		items = append(items, b)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate branches: %w", err)
	}

	return items, nil
}

func (r *MasterRepository) GetBranchByID(ctx context.Context, companyID, id uuid.UUID) (*domain.Branch, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, address, latitude::float8, longitude::float8, radius_meters, created_at
		FROM branches
		WHERE id = $1 AND company_id = $2
		LIMIT 1
	`
	var b domain.Branch
	if err := r.pool.QueryRow(ctx, query, id, companyID).Scan(
		&b.ID, &b.CompanyID, &b.Name, &b.Address, &b.Latitude, &b.Longitude, &b.RadiusMeters, &b.CreatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		return nil, fmt.Errorf("get branch: %w", err)
	}
	return &b, nil
}

func (r *MasterRepository) CreateBranch(ctx context.Context, companyID uuid.UUID, input domain.BranchInput) (*domain.Branch, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		INSERT INTO branches (company_id, name, address, latitude, longitude, radius_meters)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, company_id, name, address, latitude::float8, longitude::float8, radius_meters, created_at
	`
	var b domain.Branch
	if err := r.pool.QueryRow(ctx, query,
		companyID, input.Name, input.Address, input.Latitude, input.Longitude, input.RadiusMeters,
	).Scan(&b.ID, &b.CompanyID, &b.Name, &b.Address, &b.Latitude, &b.Longitude, &b.RadiusMeters, &b.CreatedAt); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create branch: %w", err)
	}
	return &b, nil
}

func (r *MasterRepository) UpdateBranch(ctx context.Context, companyID, id uuid.UUID, input domain.BranchInput) (*domain.Branch, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		UPDATE branches
		SET name = $1, address = $2, latitude = $3, longitude = $4, radius_meters = $5
		WHERE id = $6 AND company_id = $7
		RETURNING id, company_id, name, address, latitude::float8, longitude::float8, radius_meters, created_at
	`
	var b domain.Branch
	if err := r.pool.QueryRow(ctx, query,
		input.Name, input.Address, input.Latitude, input.Longitude, input.RadiusMeters, id, companyID,
	).Scan(&b.ID, &b.CompanyID, &b.Name, &b.Address, &b.Latitude, &b.Longitude, &b.RadiusMeters, &b.CreatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update branch: %w", err)
	}
	return &b, nil
}

func (r *MasterRepository) DeleteBranch(ctx context.Context, companyID, id uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `DELETE FROM branches WHERE id = $1 AND company_id = $2`, id, companyID)
	if err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return mapped
		}
		return fmt.Errorf("delete branch: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrMasterNotFound
	}
	return nil
}

// --- Shifts ---

func (r *MasterRepository) ListShifts(ctx context.Context, companyID uuid.UUID) ([]domain.Shift, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI'), late_tolerance_minutes, created_at
		FROM shifts
		WHERE company_id = $1
		ORDER BY start_time ASC, name ASC
	`
	rows, err := r.pool.Query(ctx, query, companyID)
	if err != nil {
		return nil, fmt.Errorf("list shifts: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Shift, 0)
	for rows.Next() {
		var s domain.Shift
		if err := rows.Scan(&s.ID, &s.CompanyID, &s.Name, &s.StartTime, &s.EndTime, &s.LateToleranceMinutes, &s.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan shift: %w", err)
		}
		items = append(items, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate shifts: %w", err)
	}

	return items, nil
}

func (r *MasterRepository) GetShiftByID(ctx context.Context, companyID, id uuid.UUID) (*domain.Shift, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI'), late_tolerance_minutes, created_at
		FROM shifts
		WHERE id = $1 AND company_id = $2
		LIMIT 1
	`
	var s domain.Shift
	if err := r.pool.QueryRow(ctx, query, id, companyID).Scan(
		&s.ID, &s.CompanyID, &s.Name, &s.StartTime, &s.EndTime, &s.LateToleranceMinutes, &s.CreatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		return nil, fmt.Errorf("get shift: %w", err)
	}
	return &s, nil
}

func (r *MasterRepository) CreateShift(ctx context.Context, companyID uuid.UUID, input domain.ShiftInput) (*domain.Shift, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		INSERT INTO shifts (company_id, name, start_time, end_time, late_tolerance_minutes)
		VALUES ($1, $2, $3::time, $4::time, $5)
		RETURNING id, company_id, name, TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI'), late_tolerance_minutes, created_at
	`
	var s domain.Shift
	if err := r.pool.QueryRow(ctx, query,
		companyID, input.Name, input.StartTime, input.EndTime, input.LateToleranceMinutes,
	).Scan(&s.ID, &s.CompanyID, &s.Name, &s.StartTime, &s.EndTime, &s.LateToleranceMinutes, &s.CreatedAt); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create shift: %w", err)
	}
	return &s, nil
}

func (r *MasterRepository) UpdateShift(ctx context.Context, companyID, id uuid.UUID, input domain.ShiftInput) (*domain.Shift, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		UPDATE shifts
		SET name = $1, start_time = $2::time, end_time = $3::time, late_tolerance_minutes = $4
		WHERE id = $5 AND company_id = $6
		RETURNING id, company_id, name, TO_CHAR(start_time, 'HH24:MI'), TO_CHAR(end_time, 'HH24:MI'), late_tolerance_minutes, created_at
	`
	var s domain.Shift
	if err := r.pool.QueryRow(ctx, query,
		input.Name, input.StartTime, input.EndTime, input.LateToleranceMinutes, id, companyID,
	).Scan(&s.ID, &s.CompanyID, &s.Name, &s.StartTime, &s.EndTime, &s.LateToleranceMinutes, &s.CreatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update shift: %w", err)
	}
	return &s, nil
}

func (r *MasterRepository) DeleteShift(ctx context.Context, companyID, id uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `DELETE FROM shifts WHERE id = $1 AND company_id = $2`, id, companyID)
	if err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return mapped
		}
		return fmt.Errorf("delete shift: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrMasterNotFound
	}
	return nil
}

// --- Holidays ---

func (r *MasterRepository) ListHolidays(ctx context.Context, companyID uuid.UUID, year *int) ([]domain.Holiday, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	conditions := []string{"company_id = $1"}
	args := []any{companyID}
	if year != nil && *year > 0 {
		conditions = append(conditions, "EXTRACT(YEAR FROM holiday_date) = $2")
		args = append(args, *year)
	}

	query := fmt.Sprintf(`
		SELECT id, company_id, TO_CHAR(holiday_date, 'YYYY-MM-DD'), name, is_national, created_at
		FROM holidays
		WHERE %s
		ORDER BY holiday_date ASC, name ASC
	`, strings.Join(conditions, " AND "))

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list holidays: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Holiday, 0)
	for rows.Next() {
		var h domain.Holiday
		if err := rows.Scan(&h.ID, &h.CompanyID, &h.HolidayDate, &h.Name, &h.IsNational, &h.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan holiday: %w", err)
		}
		items = append(items, h)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate holidays: %w", err)
	}

	return items, nil
}

func (r *MasterRepository) GetHolidayByID(ctx context.Context, companyID, id uuid.UUID) (*domain.Holiday, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, TO_CHAR(holiday_date, 'YYYY-MM-DD'), name, is_national, created_at
		FROM holidays
		WHERE id = $1 AND company_id = $2
		LIMIT 1
	`
	var h domain.Holiday
	if err := r.pool.QueryRow(ctx, query, id, companyID).Scan(
		&h.ID, &h.CompanyID, &h.HolidayDate, &h.Name, &h.IsNational, &h.CreatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		return nil, fmt.Errorf("get holiday: %w", err)
	}
	return &h, nil
}

func (r *MasterRepository) CreateHoliday(ctx context.Context, companyID uuid.UUID, input domain.HolidayInput) (*domain.Holiday, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		INSERT INTO holidays (company_id, holiday_date, name, is_national)
		VALUES ($1, $2::date, $3, $4)
		RETURNING id, company_id, TO_CHAR(holiday_date, 'YYYY-MM-DD'), name, is_national, created_at
	`
	var h domain.Holiday
	if err := r.pool.QueryRow(ctx, query,
		companyID, input.HolidayDate, input.Name, input.IsNational,
	).Scan(&h.ID, &h.CompanyID, &h.HolidayDate, &h.Name, &h.IsNational, &h.CreatedAt); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create holiday: %w", err)
	}
	return &h, nil
}

func (r *MasterRepository) UpdateHoliday(ctx context.Context, companyID, id uuid.UUID, input domain.HolidayInput) (*domain.Holiday, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		UPDATE holidays
		SET holiday_date = $1::date, name = $2, is_national = $3
		WHERE id = $4 AND company_id = $5
		RETURNING id, company_id, TO_CHAR(holiday_date, 'YYYY-MM-DD'), name, is_national, created_at
	`
	var h domain.Holiday
	if err := r.pool.QueryRow(ctx, query,
		input.HolidayDate, input.Name, input.IsNational, id, companyID,
	).Scan(&h.ID, &h.CompanyID, &h.HolidayDate, &h.Name, &h.IsNational, &h.CreatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update holiday: %w", err)
	}
	return &h, nil
}

func (r *MasterRepository) DeleteHoliday(ctx context.Context, companyID, id uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `DELETE FROM holidays WHERE id = $1 AND company_id = $2`, id, companyID)
	if err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return mapped
		}
		return fmt.Errorf("delete holiday: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrMasterNotFound
	}
	return nil
}

// --- Leave Types ---

func (r *MasterRepository) ListLeaveTypes(ctx context.Context, companyID uuid.UUID) ([]domain.LeaveType, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, default_quota, created_at
		FROM leave_types
		WHERE company_id = $1
		ORDER BY name ASC, created_at ASC
	`
	rows, err := r.pool.Query(ctx, query, companyID)
	if err != nil {
		return nil, fmt.Errorf("list leave types: %w", err)
	}
	defer rows.Close()

	items := make([]domain.LeaveType, 0)
	for rows.Next() {
		var lt domain.LeaveType
		if err := rows.Scan(&lt.ID, &lt.CompanyID, &lt.Name, &lt.DefaultQuota, &lt.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan leave type: %w", err)
		}
		items = append(items, lt)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate leave types: %w", err)
	}

	return items, nil
}

func (r *MasterRepository) GetLeaveTypeByID(ctx context.Context, companyID, id uuid.UUID) (*domain.LeaveType, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT id, company_id, name, default_quota, created_at
		FROM leave_types
		WHERE id = $1 AND company_id = $2
		LIMIT 1
	`
	var lt domain.LeaveType
	if err := r.pool.QueryRow(ctx, query, id, companyID).Scan(
		&lt.ID, &lt.CompanyID, &lt.Name, &lt.DefaultQuota, &lt.CreatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		return nil, fmt.Errorf("get leave type: %w", err)
	}
	return &lt, nil
}

func (r *MasterRepository) CreateLeaveType(ctx context.Context, companyID uuid.UUID, input domain.LeaveTypeInput) (*domain.LeaveType, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		INSERT INTO leave_types (company_id, name, default_quota)
		VALUES ($1, $2, $3)
		RETURNING id, company_id, name, default_quota, created_at
	`
	var lt domain.LeaveType
	if err := r.pool.QueryRow(ctx, query, companyID, input.Name, input.DefaultQuota).Scan(
		&lt.ID, &lt.CompanyID, &lt.Name, &lt.DefaultQuota, &lt.CreatedAt,
	); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create leave type: %w", err)
	}
	return &lt, nil
}

func (r *MasterRepository) UpdateLeaveType(ctx context.Context, companyID, id uuid.UUID, input domain.LeaveTypeInput) (*domain.LeaveType, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		UPDATE leave_types
		SET name = $1, default_quota = $2
		WHERE id = $3 AND company_id = $4
		RETURNING id, company_id, name, default_quota, created_at
	`
	var lt domain.LeaveType
	if err := r.pool.QueryRow(ctx, query, input.Name, input.DefaultQuota, id, companyID).Scan(
		&lt.ID, &lt.CompanyID, &lt.Name, &lt.DefaultQuota, &lt.CreatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update leave type: %w", err)
	}
	return &lt, nil
}

func (r *MasterRepository) DeleteLeaveType(ctx context.Context, companyID, id uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(ctx, `DELETE FROM leave_types WHERE id = $1 AND company_id = $2`, id, companyID)
	if err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return mapped
		}
		return fmt.Errorf("delete leave type: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrMasterNotFound
	}
	return nil
}

// --- Company Users & Roles ---

func (r *MasterRepository) ListCompanyUsers(ctx context.Context, companyID uuid.UUID) ([]domain.CompanyUserMember, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT uc.user_id, u.email, uc.role, uc.created_at
		FROM user_companies uc
		INNER JOIN users u ON u.id = uc.user_id
		WHERE uc.company_id = $1
		ORDER BY uc.created_at ASC, u.email ASC
	`
	rows, err := r.pool.Query(ctx, query, companyID)
	if err != nil {
		return nil, fmt.Errorf("list company users: %w", err)
	}
	defer rows.Close()

	items := make([]domain.CompanyUserMember, 0)
	for rows.Next() {
		var m domain.CompanyUserMember
		if err := rows.Scan(&m.UserID, &m.Email, &m.Role, &m.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan company user: %w", err)
		}
		items = append(items, m)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate company users: %w", err)
	}

	return items, nil
}

func (r *MasterRepository) AssignUserRole(ctx context.Context, companyID uuid.UUID, email, passwordHashIfNew, role string) (*domain.CompanyUserMember, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	normalizedEmail := strings.TrimSpace(strings.ToLower(email))

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin assign user role tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var userID uuid.UUID
	var isSuperAdmin bool
	err = tx.QueryRow(ctx, `SELECT id, is_super_admin FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`, normalizedEmail).Scan(&userID, &isSuperAdmin)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("find user by email: %w", err)
		}

		if strings.TrimSpace(passwordHashIfNew) == "" {
			return nil, &domain.ValidationError{
				Message: "Validation failed",
				Fields:  map[string]string{"password": "required for new user"},
			}
		}

		const insertUserQuery = `
			INSERT INTO users (email, password_hash, is_super_admin)
			VALUES ($1, $2, FALSE)
			RETURNING id
		`
		if err := tx.QueryRow(ctx, insertUserQuery, normalizedEmail, passwordHashIfNew).Scan(&userID); err != nil {
			if mapped := mapMasterPgError(err); mapped != nil {
				return nil, mapped
			}
			return nil, fmt.Errorf("create user for company assignment: %w", err)
		}
	} else {
		var alreadyMember bool
		if err := tx.QueryRow(
			ctx,
			`SELECT EXISTS (SELECT 1 FROM user_companies WHERE user_id = $1 AND company_id = $2)`,
			userID,
			companyID,
		).Scan(&alreadyMember); err != nil {
			return nil, fmt.Errorf("check existing company membership: %w", err)
		}
		if alreadyMember {
			return nil, domain.ErrConflict
		}

		var belongsElsewhere bool
		if err := tx.QueryRow(
			ctx,
			`SELECT EXISTS (SELECT 1 FROM user_companies WHERE user_id = $1 AND company_id <> $2)`,
			userID,
			companyID,
		).Scan(&belongsElsewhere); err != nil {
			return nil, fmt.Errorf("check cross-tenant membership: %w", err)
		}
		if isSuperAdmin || belongsElsewhere {
			// return password-required when password is empty so cross-tenant emails cannot be enumerated
			if strings.TrimSpace(passwordHashIfNew) == "" {
				return nil, &domain.ValidationError{
					Message: "Validation failed",
					Fields:  map[string]string{"password": "required for new user"},
				}
			}
			return nil, domain.ErrUserEmailConflict
		}
	}

	var createdAt time.Time
	const insertMembershipQuery = `
		INSERT INTO user_companies (user_id, company_id, role)
		VALUES ($1, $2, $3)
		RETURNING created_at
	`
	if err := tx.QueryRow(ctx, insertMembershipQuery, userID, companyID, role).Scan(&createdAt); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("assign user role: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit assign user role tx: %w", err)
	}

	return &domain.CompanyUserMember{
		UserID:    userID,
		Email:     normalizedEmail,
		Role:      role,
		CreatedAt: createdAt,
	}, nil
}

func (r *MasterRepository) UpdateUserRole(ctx context.Context, companyID, userID uuid.UUID, role string) (*domain.CompanyUserMember, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin update user role tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var currentRole string
	var email string
	var createdAt time.Time
	const selectQuery = `
		SELECT uc.role, u.email, uc.created_at
		FROM user_companies uc
		INNER JOIN users u ON u.id = uc.user_id
		WHERE uc.company_id = $1 AND uc.user_id = $2
		LIMIT 1
		FOR UPDATE OF uc
	`
	if err := tx.QueryRow(ctx, selectQuery, companyID, userID).Scan(&currentRole, &email, &createdAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrMasterNotFound
		}
		return nil, fmt.Errorf("find company user membership: %w", err)
	}

	// prevent demoting the last admin so the tenant always retains administrative control
	if currentRole == domain.RoleAdmin && role != domain.RoleAdmin {
		adminCount, err := countCompanyAdminsForUpdate(ctx, tx, companyID)
		if err != nil {
			return nil, err
		}
		if adminCount <= 1 {
			return nil, domain.ErrLastCompanyAdmin
		}
	}

	if _, err := tx.Exec(
		ctx,
		`UPDATE user_companies SET role = $1 WHERE company_id = $2 AND user_id = $3`,
		role,
		companyID,
		userID,
	); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update user role: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit update user role tx: %w", err)
	}

	return &domain.CompanyUserMember{
		UserID:    userID,
		Email:     email,
		Role:      role,
		CreatedAt: createdAt,
	}, nil
}

func (r *MasterRepository) RemoveUserFromCompany(ctx context.Context, companyID, userID uuid.UUID) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	// forbid self-removal even if called directly from repository
	if claims, ok := domain.GetAuthContext(ctx); ok && claims.UserID == userID {
		return domain.ErrCannotRemoveSelf
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin remove user tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	rows, err := tx.Query(
		ctx,
		`SELECT role FROM user_companies WHERE company_id = $1 AND user_id = $2 FOR UPDATE`,
		companyID,
		userID,
	)
	if err != nil {
		return fmt.Errorf("lock user membership: %w", err)
	}

	var hasAdminRole bool
	var found bool
	for rows.Next() {
		found = true
		var role string
		if err := rows.Scan(&role); err != nil {
			rows.Close()
			return fmt.Errorf("scan user role: %w", err)
		}
		if role == domain.RoleAdmin {
			hasAdminRole = true
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("iterate user membership: %w", err)
	}
	rows.Close()

	if !found {
		return domain.ErrMasterNotFound
	}

	if hasAdminRole {
		adminCount, err := countCompanyAdminsForUpdate(ctx, tx, companyID)
		if err != nil {
			return err
		}
		if adminCount <= 1 {
			return domain.ErrLastCompanyAdmin
		}
	}

	if _, err := tx.Exec(
		ctx,
		`DELETE FROM user_companies WHERE company_id = $1 AND user_id = $2`,
		companyID,
		userID,
	); err != nil {
		if mapped := mapMasterPgError(err); mapped != nil {
			return mapped
		}
		return fmt.Errorf("remove user from company: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit remove user tx: %w", err)
	}

	return nil
}

func countCompanyAdminsForUpdate(ctx context.Context, tx pgx.Tx, companyID uuid.UUID) (int, error) {
	rows, err := tx.Query(
		ctx,
		`SELECT id FROM user_companies WHERE company_id = $1 AND role = $2 FOR UPDATE`,
		companyID,
		domain.RoleAdmin,
	)
	if err != nil {
		return 0, fmt.Errorf("lock company admin rows: %w", err)
	}
	defer rows.Close()

	count := 0
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return 0, fmt.Errorf("scan company admin row: %w", err)
		}
		count++
	}
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("iterate company admin rows: %w", err)
	}
	return count, nil
}

func mapMasterPgError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23505":
		return domain.ErrConflict
	case "23503":
		return domain.ErrInUse
	default:
		return nil
	}
}
