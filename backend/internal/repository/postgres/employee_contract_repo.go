package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const selectEmployeeContractColumns = `
	SELECT
		c.id,
		c.company_id,
		c.employee_id,
		emp.employee_code,
		emp.full_name,
		dept.name,
		pos.name,
		c.contract_type,
		c.contract_number,
		TO_CHAR(c.start_date, 'YYYY-MM-DD'),
		CASE WHEN c.end_date IS NOT NULL THEN TO_CHAR(c.end_date, 'YYYY-MM-DD') END,
		c.status,
		c.document_key,
		c.notes,
		c.created_by,
		COALESCE(creator_emp.full_name, u.email),
		c.created_at,
		c.updated_at
	FROM employee_contracts c
	JOIN employees emp ON emp.id = c.employee_id AND emp.company_id = c.company_id
	LEFT JOIN departments dept ON dept.id = emp.department_id AND dept.company_id = emp.company_id
	LEFT JOIN positions pos ON pos.id = emp.position_id AND pos.company_id = emp.company_id
	LEFT JOIN users u ON u.id = c.created_by
	LEFT JOIN employees creator_emp ON creator_emp.user_id = u.id AND creator_emp.company_id = c.company_id
`

type EmployeeContractRepository struct {
	pool *pgxpool.Pool
}

var _ domain.EmployeeContractRepository = (*EmployeeContractRepository)(nil)

func NewEmployeeContractRepository(pool *pgxpool.Pool) *EmployeeContractRepository {
	return &EmployeeContractRepository{pool: pool}
}

func (r *EmployeeContractRepository) ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.EmployeeContract, error) {
	rows, err := r.pool.Query(ctx, selectEmployeeContractColumns+`
		WHERE c.company_id = $1 AND c.employee_id = $2
		ORDER BY c.start_date DESC, c.created_at DESC
	`, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	return scanEmployeeContracts(rows)
}

func (r *EmployeeContractRepository) ListExpiring(ctx context.Context, companyID uuid.UUID, maxEndDate time.Time) ([]domain.EmployeeContract, error) {
	rows, err := r.pool.Query(ctx, selectEmployeeContractColumns+`
		WHERE c.company_id = $1
			AND c.status = $2
			AND c.end_date IS NOT NULL
			AND c.end_date <= $3::date
		ORDER BY c.end_date ASC, emp.full_name ASC
	`, companyID, domain.ContractStatusActive, maxEndDate.Format("2006-01-02"))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	return scanEmployeeContracts(rows)
}

func (r *EmployeeContractRepository) GetByID(ctx context.Context, companyID, employeeID, contractID uuid.UUID) (*domain.EmployeeContract, error) {
	contract, err := scanEmployeeContract(r.pool.QueryRow(ctx, selectEmployeeContractColumns+`
		WHERE c.company_id = $1 AND c.employee_id = $2 AND c.id = $3
	`, companyID, employeeID, contractID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeContractNotFound
		}
		return nil, err
	}
	return &contract, nil
}

func (r *EmployeeContractRepository) Create(ctx context.Context, contract *domain.EmployeeContract) (*domain.EmployeeContract, error) {
	var createdID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		INSERT INTO employee_contracts (
			company_id,
			employee_id,
			contract_type,
			contract_number,
			start_date,
			end_date,
			status,
			document_key,
			notes,
			created_by
		)
		VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, $10)
		RETURNING id
	`,
		contract.CompanyID,
		contract.EmployeeID,
		contract.ContractType,
		contract.ContractNumber,
		contract.StartDate,
		contract.EndDate,
		contract.Status,
		contract.DocumentKey,
		contract.Notes,
		contract.CreatedBy,
	).Scan(&createdID)
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, contract.CompanyID, contract.EmployeeID, createdID)
}

func (r *EmployeeContractRepository) Update(ctx context.Context, contract *domain.EmployeeContract) (*domain.EmployeeContract, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE employee_contracts
		SET
			contract_type = $4,
			contract_number = $5,
			start_date = $6::date,
			end_date = $7::date,
			status = $8,
			document_key = $9,
			notes = $10,
			updated_at = NOW()
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`,
		contract.CompanyID,
		contract.EmployeeID,
		contract.ID,
		contract.ContractType,
		contract.ContractNumber,
		contract.StartDate,
		contract.EndDate,
		contract.Status,
		contract.DocumentKey,
		contract.Notes,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeContractNotFound
	}

	return r.GetByID(ctx, contract.CompanyID, contract.EmployeeID, contract.ID)
}

func (r *EmployeeContractRepository) UpdateDocumentKey(ctx context.Context, companyID, employeeID, contractID uuid.UUID, documentKey *string) (*domain.EmployeeContract, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE employee_contracts
		SET document_key = $4, updated_at = NOW()
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, contractID, documentKey)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeContractNotFound
	}

	return r.GetByID(ctx, companyID, employeeID, contractID)
}

func (r *EmployeeContractRepository) Delete(ctx context.Context, companyID, employeeID, contractID uuid.UUID) (*domain.EmployeeContract, error) {
	existing, err := r.GetByID(ctx, companyID, employeeID, contractID)
	if err != nil {
		return nil, err
	}

	tag, err := r.pool.Exec(ctx, `
		DELETE FROM employee_contracts
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, contractID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeContractNotFound
	}

	return existing, nil
}

func scanEmployeeContracts(rows pgx.Rows) ([]domain.EmployeeContract, error) {
	items := make([]domain.EmployeeContract, 0)
	for rows.Next() {
		item, err := scanEmployeeContract(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}

func scanEmployeeContract(scanner interface{ Scan(...any) error }) (domain.EmployeeContract, error) {
	var c domain.EmployeeContract
	err := scanner.Scan(
		&c.ID,
		&c.CompanyID,
		&c.EmployeeID,
		&c.EmployeeCode,
		&c.EmployeeName,
		&c.DepartmentName,
		&c.PositionName,
		&c.ContractType,
		&c.ContractNumber,
		&c.StartDate,
		&c.EndDate,
		&c.Status,
		&c.DocumentKey,
		&c.Notes,
		&c.CreatedBy,
		&c.CreatedByName,
		&c.CreatedAt,
		&c.UpdatedAt,
	)
	return c, err
}
