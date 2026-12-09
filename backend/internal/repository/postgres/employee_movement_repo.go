package postgres

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const selectEmployeeMovementColumns = `
	SELECT
		m.id,
		m.company_id,
		m.employee_id,
		m.movement_type,
		TO_CHAR(m.effective_date, 'YYYY-MM-DD'),
		m.from_label,
		m.to_label,
		m.notes,
		m.document_key,
		m.created_by,
		COALESCE(creator_emp.full_name, u.email),
		m.created_at,
		m.updated_at
	FROM employee_movements m
	LEFT JOIN users u ON u.id = m.created_by
	LEFT JOIN employees creator_emp ON creator_emp.user_id = u.id AND creator_emp.company_id = m.company_id
`

type EmployeeMovementRepository struct {
	pool *pgxpool.Pool
}

var _ domain.EmployeeMovementRepository = (*EmployeeMovementRepository)(nil)

func NewEmployeeMovementRepository(pool *pgxpool.Pool) *EmployeeMovementRepository {
	return &EmployeeMovementRepository{pool: pool}
}

func (r *EmployeeMovementRepository) ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.EmployeeMovement, error) {
	rows, err := r.pool.Query(ctx, selectEmployeeMovementColumns+`
		WHERE m.company_id = $1 AND m.employee_id = $2
		ORDER BY m.effective_date DESC, m.created_at DESC
	`, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	return scanEmployeeMovements(rows)
}

func (r *EmployeeMovementRepository) GetByID(ctx context.Context, companyID, employeeID, movementID uuid.UUID) (*domain.EmployeeMovement, error) {
	movement, err := scanEmployeeMovement(r.pool.QueryRow(ctx, selectEmployeeMovementColumns+`
		WHERE m.company_id = $1 AND m.employee_id = $2 AND m.id = $3
	`, companyID, employeeID, movementID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeMovementNotFound
		}
		return nil, err
	}
	return &movement, nil
}

func (r *EmployeeMovementRepository) Create(ctx context.Context, movement *domain.EmployeeMovement) (*domain.EmployeeMovement, error) {
	var createdID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		INSERT INTO employee_movements (
			company_id,
			employee_id,
			movement_type,
			effective_date,
			from_label,
			to_label,
			notes,
			document_key,
			created_by
		)
		VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9)
		RETURNING id
	`,
		movement.CompanyID,
		movement.EmployeeID,
		movement.MovementType,
		movement.EffectiveDate,
		movement.FromLabel,
		movement.ToLabel,
		movement.Notes,
		movement.DocumentKey,
		movement.CreatedBy,
	).Scan(&createdID)
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, movement.CompanyID, movement.EmployeeID, createdID)
}

func (r *EmployeeMovementRepository) Update(ctx context.Context, movement *domain.EmployeeMovement) (*domain.EmployeeMovement, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE employee_movements
		SET
			movement_type = $4,
			effective_date = $5::date,
			from_label = $6,
			to_label = $7,
			notes = $8,
			document_key = $9,
			updated_at = NOW()
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`,
		movement.CompanyID,
		movement.EmployeeID,
		movement.ID,
		movement.MovementType,
		movement.EffectiveDate,
		movement.FromLabel,
		movement.ToLabel,
		movement.Notes,
		movement.DocumentKey,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeMovementNotFound
	}

	return r.GetByID(ctx, movement.CompanyID, movement.EmployeeID, movement.ID)
}

func (r *EmployeeMovementRepository) UpdateDocumentKey(ctx context.Context, companyID, employeeID, movementID uuid.UUID, documentKey *string) (*domain.EmployeeMovement, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE employee_movements
		SET document_key = $4, updated_at = NOW()
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, movementID, documentKey)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeMovementNotFound
	}

	return r.GetByID(ctx, companyID, employeeID, movementID)
}

func (r *EmployeeMovementRepository) Delete(ctx context.Context, companyID, employeeID, movementID uuid.UUID) (*domain.EmployeeMovement, error) {
	existing, err := r.GetByID(ctx, companyID, employeeID, movementID)
	if err != nil {
		return nil, err
	}

	tag, err := r.pool.Exec(ctx, `
		DELETE FROM employee_movements
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, movementID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeMovementNotFound
	}

	return existing, nil
}

func scanEmployeeMovements(rows pgx.Rows) ([]domain.EmployeeMovement, error) {
	items := make([]domain.EmployeeMovement, 0)
	for rows.Next() {
		item, err := scanEmployeeMovement(rows)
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

func scanEmployeeMovement(scanner interface{ Scan(...any) error }) (domain.EmployeeMovement, error) {
	var m domain.EmployeeMovement
	err := scanner.Scan(
		&m.ID,
		&m.CompanyID,
		&m.EmployeeID,
		&m.MovementType,
		&m.EffectiveDate,
		&m.FromLabel,
		&m.ToLabel,
		&m.Notes,
		&m.DocumentKey,
		&m.CreatedBy,
		&m.CreatedByName,
		&m.CreatedAt,
		&m.UpdatedAt,
	)
	return m, err
}
