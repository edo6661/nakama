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

const (
	defaultEmployeeLimit = 20
	maxEmployeeLimit     = 100
)

type EmployeeRepository struct {
	pool *pgxpool.Pool
}

var _ domain.EmployeeRepository = (*EmployeeRepository)(nil)

func NewEmployeeRepository(pool *pgxpool.Pool) *EmployeeRepository {
	return &EmployeeRepository{pool: pool}
}

func (r *EmployeeRepository) ListEmployees(ctx context.Context, companyID uuid.UUID, filter domain.EmployeeListFilter) ([]domain.EmployeeListItem, int64, error) {
	if companyID == uuid.Nil {
		return nil, 0, domain.ErrTenantContextRequired
	}

	limit := filter.Limit
	if limit <= 0 {
		limit = defaultEmployeeLimit
	} else if limit > maxEmployeeLimit {
		limit = maxEmployeeLimit
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	conditions := []string{"e.company_id = $1"}
	args := []any{companyID}

	if trimmed := strings.TrimSpace(filter.Search); trimmed != "" {
		args = append(args, "%"+escapeILIKE(trimmed)+"%")
		idx := len(args)
		conditions = append(conditions, fmt.Sprintf(`(e.full_name ILIKE $%d ESCAPE '\' OR e.nik ILIKE $%d ESCAPE '\')`, idx, idx))
	}
	if filter.DepartmentID != nil && *filter.DepartmentID != uuid.Nil {
		args = append(args, *filter.DepartmentID)
		conditions = append(conditions, fmt.Sprintf("e.department_id = $%d", len(args)))
	}
	if filter.BranchID != nil && *filter.BranchID != uuid.Nil {
		args = append(args, *filter.BranchID)
		conditions = append(conditions, fmt.Sprintf("e.branch_id = $%d", len(args)))
	}
	if filter.ReportsToID != nil && *filter.ReportsToID != uuid.Nil {
		args = append(args, *filter.ReportsToID)
		conditions = append(conditions, fmt.Sprintf("e.reports_to_id = $%d", len(args)))
	}
	if status := strings.ToUpper(strings.TrimSpace(filter.Status)); status != "" {
		args = append(args, status)
		conditions = append(conditions, fmt.Sprintf("e.status = $%d", len(args)))
	}

	whereClause := strings.Join(conditions, " AND ")

	countQuery := fmt.Sprintf(`SELECT COUNT(*) FROM employees e WHERE %s`, whereClause)
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count employees: %w", err)
	}

	argOffset := len(args) + 1
	listQuery := fmt.Sprintf(`
		SELECT
			e.id,
			e.company_id,
			e.user_id,
			e.nik,
			e.full_name,
			u.email,
			e.phone,
			e.gender,
			TO_CHAR(e.join_date, 'YYYY-MM-DD'),
			e.employment_status,
			e.reports_to_id,
			m.full_name,
			e.branch_id,
			b.name,
			e.department_id,
			d.name,
			e.position_id,
			p.name,
			e.shift_id,
			s.name,
			e.status,
			(e.face_embedding IS NOT NULL),
			e.face_photo_url,
			e.created_at,
			e.updated_at
		FROM employees e
		INNER JOIN users u ON u.id = e.user_id
		INNER JOIN branches b ON b.id = e.branch_id AND b.company_id = e.company_id
		INNER JOIN departments d ON d.id = e.department_id AND d.company_id = e.company_id
		INNER JOIN positions p ON p.id = e.position_id AND p.company_id = e.company_id
		INNER JOIN shifts s ON s.id = e.shift_id AND s.company_id = e.company_id
		LEFT JOIN employees m ON m.id = e.reports_to_id AND m.company_id = e.company_id
		WHERE %s
		ORDER BY e.full_name ASC, e.created_at DESC
		LIMIT $%d OFFSET $%d
	`, whereClause, argOffset, argOffset+1)

	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := r.pool.Query(ctx, listQuery, queryArgs...)
	if err != nil {
		return nil, 0, fmt.Errorf("list employees: %w", err)
	}
	defer rows.Close()

	items, err := scanEmployeeListItems(rows)
	if err != nil {
		return nil, 0, err
	}

	return items, total, nil
}

func (r *EmployeeRepository) ListDirectReports(ctx context.Context, companyID, managerEmployeeID uuid.UUID) ([]domain.EmployeeListItem, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			e.id,
			e.company_id,
			e.user_id,
			e.nik,
			e.full_name,
			u.email,
			e.phone,
			e.gender,
			TO_CHAR(e.join_date, 'YYYY-MM-DD'),
			e.employment_status,
			e.reports_to_id,
			m.full_name,
			e.branch_id,
			b.name,
			e.department_id,
			d.name,
			e.position_id,
			p.name,
			e.shift_id,
			s.name,
			e.status,
			(e.face_embedding IS NOT NULL),
			e.face_photo_url,
			e.created_at,
			e.updated_at
		FROM employees e
		INNER JOIN users u ON u.id = e.user_id
		INNER JOIN branches b ON b.id = e.branch_id AND b.company_id = e.company_id
		INNER JOIN departments d ON d.id = e.department_id AND d.company_id = e.company_id
		INNER JOIN positions p ON p.id = e.position_id AND p.company_id = e.company_id
		INNER JOIN shifts s ON s.id = e.shift_id AND s.company_id = e.company_id
		LEFT JOIN employees m ON m.id = e.reports_to_id AND m.company_id = e.company_id
		WHERE e.company_id = $1 AND e.reports_to_id = $2
		ORDER BY e.full_name ASC, e.created_at DESC
	`

	rows, err := r.pool.Query(ctx, query, companyID, managerEmployeeID)
	if err != nil {
		return nil, fmt.Errorf("list direct reports: %w", err)
	}
	defer rows.Close()

	return scanEmployeeListItems(rows)
}

func (r *EmployeeRepository) GetEmployeeByID(ctx context.Context, companyID, employeeID uuid.UUID, includeSalary bool) (*domain.EmployeeDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	return r.getEmployeeDetail(ctx, companyID, "e.id = $2", employeeID, includeSalary)
}

func (r *EmployeeRepository) GetEmployeeByUserID(ctx context.Context, companyID, userID uuid.UUID) (*domain.EmployeeDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	// profile lookup never exposes salary data
	return r.getEmployeeDetail(ctx, companyID, "e.user_id = $2", userID, false)
}

func (r *EmployeeRepository) getEmployeeDetail(ctx context.Context, companyID uuid.UUID, filterExpr string, filterArg uuid.UUID, includeSalary bool) (*domain.EmployeeDetail, error) {
	query := fmt.Sprintf(`
		SELECT
			e.id,
			e.company_id,
			e.user_id,
			e.nik,
			e.full_name,
			u.email,
			e.phone,
			e.gender,
			TO_CHAR(e.join_date, 'YYYY-MM-DD'),
			e.employment_status,
			e.reports_to_id,
			m.full_name,
			e.branch_id,
			b.id,
			b.name,
			b.latitude::float8,
			b.longitude::float8,
			b.radius_meters,
			e.department_id,
			d.name,
			e.position_id,
			p.name,
			e.shift_id,
			s.name,
			TO_CHAR(s.start_time, 'HH24:MI'),
			TO_CHAR(s.end_time, 'HH24:MI'),
			e.status,
			EXISTS (
				SELECT 1 FROM employees sub
				WHERE sub.company_id = e.company_id AND sub.reports_to_id = e.id
			) AS is_manager,
			(e.face_embedding IS NOT NULL) AS has_face_enrolled,
			e.face_photo_url,
			e.created_at,
			e.updated_at,
			bt.id,
			bt.bank_name,
			bt.bank_account_number,
			bt.npwp,
			bt.ptkp_status,
			bt.bpjs_kes_number,
			bt.bpjs_tk_number,
			bt.created_at,
			bt.updated_at
		FROM employees e
		INNER JOIN users u ON u.id = e.user_id
		INNER JOIN branches b ON b.id = e.branch_id AND b.company_id = e.company_id
		INNER JOIN departments d ON d.id = e.department_id AND d.company_id = e.company_id
		INNER JOIN positions p ON p.id = e.position_id AND p.company_id = e.company_id
		INNER JOIN shifts s ON s.id = e.shift_id AND s.company_id = e.company_id
		LEFT JOIN employees m ON m.id = e.reports_to_id AND m.company_id = e.company_id
		LEFT JOIN employee_bank_tax bt ON bt.employee_id = e.id AND bt.company_id = e.company_id
		WHERE e.company_id = $1 AND %s
		LIMIT 1
	`, filterExpr)

	var detail domain.EmployeeDetail
	var btID *uuid.UUID
	var btBankName *string
	var btBankAcc *string
	var btNPWP *string
	var btPTKP *string
	var btBPJSKes *string
	var btBPJSTK *string
	var btCreatedAt *time.Time
	var btUpdatedAt *time.Time

	err := r.pool.QueryRow(ctx, query, companyID, filterArg).Scan(
		&detail.ID,
		&detail.CompanyID,
		&detail.UserID,
		&detail.NIK,
		&detail.FullName,
		&detail.Email,
		&detail.Phone,
		&detail.Gender,
		&detail.JoinDate,
		&detail.EmploymentStatus,
		&detail.ReportsToID,
		&detail.ReportsToName,
		&detail.BranchID,
		&detail.Branch.ID,
		&detail.Branch.Name,
		&detail.Branch.Latitude,
		&detail.Branch.Longitude,
		&detail.Branch.RadiusMeters,
		&detail.DepartmentID,
		&detail.DepartmentName,
		&detail.PositionID,
		&detail.PositionName,
		&detail.ShiftID,
		&detail.ShiftName,
		&detail.ShiftStartTime,
		&detail.ShiftEndTime,
		&detail.Status,
		&detail.IsManager,
		&detail.HasFaceEnrolled,
		&detail.FacePhotoURL,
		&detail.CreatedAt,
		&detail.UpdatedAt,
		&btID,
		&btBankName,
		&btBankAcc,
		&btNPWP,
		&btPTKP,
		&btBPJSKes,
		&btBPJSTK,
		&btCreatedAt,
		&btUpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeNotFound
		}
		return nil, fmt.Errorf("get employee detail: %w", err)
	}

	if btID != nil {
		ptkp := "TK/0"
		if btPTKP != nil {
			ptkp = *btPTKP
		}
		createdAt := detail.CreatedAt
		if btCreatedAt != nil {
			createdAt = *btCreatedAt
		}
		updatedAt := detail.UpdatedAt
		if btUpdatedAt != nil {
			updatedAt = *btUpdatedAt
		}
		detail.BankTax = &domain.EmployeeBankTax{
			ID:                *btID,
			CompanyID:         detail.CompanyID,
			EmployeeID:        detail.ID,
			BankName:          btBankName,
			BankAccountNumber: btBankAcc,
			NPWP:              btNPWP,
			PTKPStatus:        ptkp,
			BPJSKesNumber:     btBPJSKes,
			BPJSTKNumber:      btBPJSTK,
			CreatedAt:         createdAt,
			UpdatedAt:         updatedAt,
		}
	}

	if includeSalary {
		salary, err := r.GetSalary(ctx, companyID, detail.ID)
		if err != nil && !errors.Is(err, domain.ErrEmployeeNotFound) {
			return nil, err
		}
		detail.Salary = salary
	}

	return &detail, nil
}

func (r *EmployeeRepository) GetFacePhotoURL(ctx context.Context, companyID, employeeID uuid.UUID) (*string, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var photoURL *string
	err := r.pool.QueryRow(
		ctx,
		`SELECT face_photo_url FROM employees WHERE company_id = $1 AND id = $2 LIMIT 1`,
		companyID,
		employeeID,
	).Scan(&photoURL)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeNotFound
		}
		return nil, fmt.Errorf("get employee face photo url: %w", err)
	}

	return photoURL, nil
}

func (r *EmployeeRepository) ValidateRelations(
	ctx context.Context,
	companyID, branchID, departmentID, positionID, shiftID uuid.UUID,
	reportsToID *uuid.UUID,
) (map[string]string, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	fields := make(map[string]string)

	var branchExists bool
	if err := r.pool.QueryRow(
		ctx,
		`SELECT EXISTS (SELECT 1 FROM branches WHERE company_id = $1 AND id = $2)`,
		companyID,
		branchID,
	).Scan(&branchExists); err != nil {
		return nil, fmt.Errorf("validate employee branch: %w", err)
	}
	if !branchExists {
		fields["branch_id"] = "branch not found in this company"
	}

	var deptExists bool
	if err := r.pool.QueryRow(
		ctx,
		`SELECT EXISTS (SELECT 1 FROM departments WHERE company_id = $1 AND id = $2)`,
		companyID,
		departmentID,
	).Scan(&deptExists); err != nil {
		return nil, fmt.Errorf("validate employee department: %w", err)
	}
	if !deptExists {
		fields["department_id"] = "department not found in this company"
	}

	var posDeptID uuid.UUID
	err := r.pool.QueryRow(
		ctx,
		`SELECT department_id FROM positions WHERE company_id = $1 AND id = $2 LIMIT 1`,
		companyID,
		positionID,
	).Scan(&posDeptID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			fields["position_id"] = "position not found in this company"
		} else {
			return nil, fmt.Errorf("validate employee position: %w", err)
		}
	} else if deptExists && posDeptID != departmentID {
		fields["position_id"] = "position does not belong to selected department"
	}

	var shiftExists bool
	if err := r.pool.QueryRow(
		ctx,
		`SELECT EXISTS (SELECT 1 FROM shifts WHERE company_id = $1 AND id = $2)`,
		companyID,
		shiftID,
	).Scan(&shiftExists); err != nil {
		return nil, fmt.Errorf("validate employee shift: %w", err)
	}
	if !shiftExists {
		fields["shift_id"] = "shift not found in this company"
	}

	if reportsToID != nil && *reportsToID != uuid.Nil {
		var managerStatus string
		err := r.pool.QueryRow(
			ctx,
			`SELECT status FROM employees WHERE company_id = $1 AND id = $2 LIMIT 1`,
			companyID,
			*reportsToID,
		).Scan(&managerStatus)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				fields["reports_to_id"] = "manager not found in this company"
			} else {
				return nil, fmt.Errorf("validate employee manager: %w", err)
			}
		} else if managerStatus != domain.EmployeeStatusActive {
			fields["reports_to_id"] = "manager must be an active employee"
		}
	}

	return fields, nil
}

func (r *EmployeeRepository) CreateEmployeeWithAccount(
	ctx context.Context,
	companyID uuid.UUID,
	input domain.CreateEmployeeInput,
	passwordHash string,
) (*domain.EmployeeDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin create employee tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var userID uuid.UUID
	if input.UserID != nil && *input.UserID != uuid.Nil {
		var isMember bool
		if err := tx.QueryRow(
			ctx,
			`SELECT EXISTS (SELECT 1 FROM user_companies WHERE company_id = $1 AND user_id = $2)`,
			companyID,
			*input.UserID,
		).Scan(&isMember); err != nil {
			return nil, fmt.Errorf("verify user membership: %w", err)
		}
		if !isMember {
			return nil, &domain.ValidationError{
				Message: "Validation failed",
				Fields:  map[string]string{"user_id": "user does not belong to this company"},
			}
		}
		userID = *input.UserID
	} else {
		normalizedEmail := strings.TrimSpace(strings.ToLower(input.Email))
		err := tx.QueryRow(
			ctx,
			`SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
			normalizedEmail,
		).Scan(&userID)
		if err != nil {
			if !errors.Is(err, pgx.ErrNoRows) {
				return nil, fmt.Errorf("lookup user by email: %w", err)
			}

			if strings.TrimSpace(passwordHash) == "" {
				return nil, &domain.ValidationError{
					Message: "Validation failed",
					Fields:  map[string]string{"password": "required for new user"},
				}
			}

			if err := tx.QueryRow(
				ctx,
				`INSERT INTO users (email, password_hash, is_super_admin) VALUES ($1, $2, FALSE) RETURNING id`,
				normalizedEmail,
				passwordHash,
			).Scan(&userID); err != nil {
				if mapped := mapEmployeePgError(err); mapped != nil {
					return nil, mapped
				}
				return nil, fmt.Errorf("create user account for employee: %w", err)
			}

			if _, err := tx.Exec(
				ctx,
				`INSERT INTO user_companies (user_id, company_id, role) VALUES ($1, $2, $3) ON CONFLICT (user_id, company_id, role) DO NOTHING`,
				userID,
				companyID,
				domain.RoleEmployee,
			); err != nil {
				return nil, fmt.Errorf("assign employee role to company: %w", err)
			}
		} else {
			// prevent hijacking an existing account that belongs to a different tenant
			var isMember bool
			if err := tx.QueryRow(
				ctx,
				`SELECT EXISTS (SELECT 1 FROM user_companies WHERE company_id = $1 AND user_id = $2)`,
				companyID,
				userID,
			).Scan(&isMember); err != nil {
				return nil, fmt.Errorf("verify existing user company membership: %w", err)
			}
			if !isMember {
				// match missing-user validation when password is omitted to prevent email enumeration
				if strings.TrimSpace(passwordHash) == "" {
					return nil, &domain.ValidationError{
						Message: "Validation failed",
						Fields:  map[string]string{"password": "required for new user"},
					}
				}
				return nil, domain.ErrUserEmailConflict
			}
		}
	}

	var hasProfile bool
	if err := tx.QueryRow(
		ctx,
		`SELECT EXISTS (SELECT 1 FROM employees WHERE user_id = $1)`,
		userID,
	).Scan(&hasProfile); err != nil {
		return nil, fmt.Errorf("check existing employee profile: %w", err)
	}
	if hasProfile {
		return nil, domain.ErrEmployeeUserConflict
	}

	const insertEmployeeQuery = `
		INSERT INTO employees (
			company_id, user_id, nik, full_name, phone, gender, join_date,
			employment_status, reports_to_id, branch_id, department_id, position_id, shift_id, status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11, $12, $13, $14)
		RETURNING id
	`
	var employeeID uuid.UUID
	if err := tx.QueryRow(
		ctx,
		insertEmployeeQuery,
		companyID,
		userID,
		input.NIK,
		input.FullName,
		input.Phone,
		input.Gender,
		input.JoinDate,
		input.EmploymentStatus,
		input.ReportsToID,
		input.BranchID,
		input.DepartmentID,
		input.PositionID,
		input.ShiftID,
		input.Status,
	).Scan(&employeeID); err != nil {
		if mapped := mapEmployeePgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("insert employee: %w", err)
	}

	if _, err := tx.Exec(
		ctx,
		`INSERT INTO employee_bank_tax (company_id, employee_id, ptkp_status) VALUES ($1, $2, 'TK/0')`,
		companyID,
		employeeID,
	); err != nil {
		return nil, fmt.Errorf("insert default employee bank tax: %w", err)
	}

	if _, err := tx.Exec(
		ctx,
		`INSERT INTO employee_salaries (company_id, employee_id, basic_salary, fixed_allowance) VALUES ($1, $2, 0, 0)`,
		companyID,
		employeeID,
	); err != nil {
		return nil, fmt.Errorf("insert default employee salary: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit create employee tx: %w", err)
	}

	return r.GetEmployeeByID(ctx, companyID, employeeID, true)
}

func (r *EmployeeRepository) UpdateEmployee(ctx context.Context, companyID, employeeID uuid.UUID, input domain.UpdateEmployeeInput) (*domain.EmployeeDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		UPDATE employees
		SET
			nik = $1,
			full_name = $2,
			phone = $3,
			gender = $4,
			join_date = $5::date,
			employment_status = $6,
			reports_to_id = $7,
			branch_id = $8,
			department_id = $9,
			position_id = $10,
			shift_id = $11,
			status = $12,
			updated_at = NOW()
		WHERE company_id = $13 AND id = $14
	`
	if input.ReportsToID != nil && *input.ReportsToID != uuid.Nil {
		// prevent circular reporting chains (e.g. A -> B -> A)
		var createsCycle bool
		const cycleQuery = `
			WITH RECURSIVE chain AS (
				SELECT id, reports_to_id, 1 AS depth
				FROM employees
				WHERE company_id = $1 AND id = $2
				UNION ALL
				SELECT e.id, e.reports_to_id, c.depth + 1
				FROM employees e
				INNER JOIN chain c ON e.id = c.reports_to_id AND e.company_id = $1
				WHERE c.depth < 50
			)
			SELECT EXISTS (SELECT 1 FROM chain WHERE id = $3)
		`
		if err := r.pool.QueryRow(ctx, cycleQuery, companyID, *input.ReportsToID, employeeID).Scan(&createsCycle); err != nil {
			return nil, fmt.Errorf("check reporting hierarchy cycle: %w", err)
		}
		if createsCycle {
			return nil, &domain.ValidationError{
				Message: "Validation failed",
				Fields:  map[string]string{"reports_to_id": "reporting hierarchy cycle is not allowed"},
			}
		}
	}

	tag, err := r.pool.Exec(
		ctx,
		query,
		input.NIK,
		input.FullName,
		input.Phone,
		input.Gender,
		input.JoinDate,
		input.EmploymentStatus,
		input.ReportsToID,
		input.BranchID,
		input.DepartmentID,
		input.PositionID,
		input.ShiftID,
		input.Status,
		companyID,
		employeeID,
	)
	if err != nil {
		if mapped := mapEmployeePgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update employee: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeNotFound
	}

	return r.GetEmployeeByID(ctx, companyID, employeeID, true)
}

func (r *EmployeeRepository) DeleteEmployee(ctx context.Context, companyID, employeeID uuid.UUID) (*string, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var photoURL *string
	err := r.pool.QueryRow(
		ctx,
		`DELETE FROM employees WHERE company_id = $1 AND id = $2 RETURNING face_photo_url`,
		companyID,
		employeeID,
	).Scan(&photoURL)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeNotFound
		}
		if mapped := mapEmployeePgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("delete employee: %w", err)
	}

	return photoURL, nil
}

func (r *EmployeeRepository) UpsertBankTax(ctx context.Context, companyID, employeeID uuid.UUID, input domain.UpsertBankTaxInput) (*domain.EmployeeBankTax, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var exists bool
	if err := r.pool.QueryRow(
		ctx,
		`SELECT EXISTS (SELECT 1 FROM employees WHERE company_id = $1 AND id = $2)`,
		companyID,
		employeeID,
	).Scan(&exists); err != nil {
		return nil, fmt.Errorf("verify employee for bank tax: %w", err)
	}
	if !exists {
		return nil, domain.ErrEmployeeNotFound
	}

	const query = `
		INSERT INTO employee_bank_tax (
			company_id, employee_id, bank_name, bank_account_number,
			npwp, ptkp_status, bpjs_kes_number, bpjs_tk_number
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (employee_id) DO UPDATE SET
			bank_name = EXCLUDED.bank_name,
			bank_account_number = EXCLUDED.bank_account_number,
			npwp = EXCLUDED.npwp,
			ptkp_status = EXCLUDED.ptkp_status,
			bpjs_kes_number = EXCLUDED.bpjs_kes_number,
			bpjs_tk_number = EXCLUDED.bpjs_tk_number,
			updated_at = NOW()
		WHERE employee_bank_tax.company_id = $1
		RETURNING
			id, company_id, employee_id, bank_name, bank_account_number,
			npwp, ptkp_status, bpjs_kes_number, bpjs_tk_number, created_at, updated_at
	`
	var res domain.EmployeeBankTax
	if err := r.pool.QueryRow(
		ctx,
		query,
		companyID,
		employeeID,
		input.BankName,
		input.BankAccountNumber,
		input.NPWP,
		input.PTKPStatus,
		input.BPJSKesNumber,
		input.BPJSTKNumber,
	).Scan(
		&res.ID,
		&res.CompanyID,
		&res.EmployeeID,
		&res.BankName,
		&res.BankAccountNumber,
		&res.NPWP,
		&res.PTKPStatus,
		&res.BPJSKesNumber,
		&res.BPJSTKNumber,
		&res.CreatedAt,
		&res.UpdatedAt,
	); err != nil {
		return nil, fmt.Errorf("upsert employee bank tax: %w", err)
	}

	return &res, nil
}

func (r *EmployeeRepository) GetSalary(ctx context.Context, companyID, employeeID uuid.UUID) (*domain.EmployeeSalary, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			s.id,
			s.company_id,
			s.employee_id,
			s.basic_salary::float8,
			s.fixed_allowance::float8,
			s.created_at,
			s.updated_at
		FROM employee_salaries s
		INNER JOIN employees e ON e.id = s.employee_id AND e.company_id = s.company_id
		WHERE s.company_id = $1 AND s.employee_id = $2
		LIMIT 1
	`
	var s domain.EmployeeSalary
	err := r.pool.QueryRow(ctx, query, companyID, employeeID).Scan(
		&s.ID,
		&s.CompanyID,
		&s.EmployeeID,
		&s.BasicSalary,
		&s.FixedAllowance,
		&s.CreatedAt,
		&s.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			var empExists bool
			if checkErr := r.pool.QueryRow(
				ctx,
				`SELECT EXISTS (SELECT 1 FROM employees WHERE company_id = $1 AND id = $2)`,
				companyID,
				employeeID,
			).Scan(&empExists); checkErr != nil {
				return nil, fmt.Errorf("verify employee for salary: %w", checkErr)
			}
			if !empExists {
				return nil, domain.ErrEmployeeNotFound
			}
			return &domain.EmployeeSalary{
				CompanyID:      companyID,
				EmployeeID:     employeeID,
				BasicSalary:    0,
				FixedAllowance: 0,
			}, nil
		}
		return nil, fmt.Errorf("get employee salary: %w", err)
	}

	return &s, nil
}

func (r *EmployeeRepository) UpsertSalary(ctx context.Context, companyID, employeeID uuid.UUID, input domain.UpsertSalaryInput) (*domain.EmployeeSalary, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var exists bool
	if err := r.pool.QueryRow(
		ctx,
		`SELECT EXISTS (SELECT 1 FROM employees WHERE company_id = $1 AND id = $2)`,
		companyID,
		employeeID,
	).Scan(&exists); err != nil {
		return nil, fmt.Errorf("verify employee for salary upsert: %w", err)
	}
	if !exists {
		return nil, domain.ErrEmployeeNotFound
	}

	const query = `
		INSERT INTO employee_salaries (company_id, employee_id, basic_salary, fixed_allowance)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (employee_id) DO UPDATE SET
			basic_salary = EXCLUDED.basic_salary,
			fixed_allowance = EXCLUDED.fixed_allowance,
			updated_at = NOW()
		WHERE employee_salaries.company_id = $1
		RETURNING id, company_id, employee_id, basic_salary::float8, fixed_allowance::float8, created_at, updated_at
	`
	var s domain.EmployeeSalary
	if err := r.pool.QueryRow(ctx, query, companyID, employeeID, input.BasicSalary, input.FixedAllowance).Scan(
		&s.ID,
		&s.CompanyID,
		&s.EmployeeID,
		&s.BasicSalary,
		&s.FixedAllowance,
		&s.CreatedAt,
		&s.UpdatedAt,
	); err != nil {
		return nil, fmt.Errorf("upsert employee salary: %w", err)
	}

	return &s, nil
}

func (r *EmployeeRepository) UpdateFaceBiometric(ctx context.Context, companyID, employeeID uuid.UUID, embeddingJSON []byte, photoURL string) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	tag, err := r.pool.Exec(
		ctx,
		`UPDATE employees SET face_embedding = $1::jsonb, face_photo_url = $2, updated_at = NOW() WHERE company_id = $3 AND id = $4`,
		string(embeddingJSON),
		photoURL,
		companyID,
		employeeID,
	)
	if err != nil {
		return fmt.Errorf("update employee face biometric: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrEmployeeNotFound
	}

	return nil
}

func (r *EmployeeRepository) ClearFaceBiometric(ctx context.Context, companyID, employeeID uuid.UUID) (*string, bool, error) {
	if companyID == uuid.Nil {
		return nil, false, domain.ErrTenantContextRequired
	}

	// row lock in the cte so a concurrent re-enroll cannot slip a newer key past us
	const query = `
		WITH prev AS (
			SELECT id, face_photo_url, (face_embedding IS NOT NULL OR face_photo_url IS NOT NULL) AS was_enrolled
			FROM employees
			WHERE company_id = $1 AND id = $2
			FOR UPDATE
		)
		UPDATE employees e
		SET face_embedding = NULL, face_photo_url = NULL, updated_at = NOW()
		FROM prev
		WHERE e.company_id = $1 AND e.id = prev.id
		RETURNING prev.face_photo_url, prev.was_enrolled
	`
	var oldPhotoKey *string
	var wasEnrolled bool
	if err := r.pool.QueryRow(ctx, query, companyID, employeeID).Scan(&oldPhotoKey, &wasEnrolled); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, false, domain.ErrEmployeeNotFound
		}
		return nil, false, fmt.Errorf("clear employee face biometric: %w", err)
	}

	return oldPhotoKey, wasEnrolled, nil
}

func scanEmployeeListItems(rows pgx.Rows) ([]domain.EmployeeListItem, error) {
	items := make([]domain.EmployeeListItem, 0)
	for rows.Next() {
		var item domain.EmployeeListItem
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.UserID,
			&item.NIK,
			&item.FullName,
			&item.Email,
			&item.Phone,
			&item.Gender,
			&item.JoinDate,
			&item.EmploymentStatus,
			&item.ReportsToID,
			&item.ReportsToName,
			&item.BranchID,
			&item.BranchName,
			&item.DepartmentID,
			&item.DepartmentName,
			&item.PositionID,
			&item.PositionName,
			&item.ShiftID,
			&item.ShiftName,
			&item.Status,
			&item.HasFaceEnrolled,
			&item.FacePhotoURL,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan employee list item: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate employees: %w", err)
	}
	return items, nil
}

func mapEmployeePgError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23505":
		constraint := strings.ToLower(pgErr.ConstraintName)
		switch {
		case strings.Contains(constraint, "nik"):
			return domain.ErrEmployeeNIKConflict
		case strings.Contains(constraint, "user_id"):
			return domain.ErrEmployeeUserConflict
		case strings.Contains(constraint, "email"):
			return domain.ErrUserEmailConflict
		default:
			return domain.ErrConflict
		}
	case "23503":
		return domain.ErrInUse
	default:
		return nil
	}
}
