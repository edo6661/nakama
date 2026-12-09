package postgres

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const selectDisciplinaryColumns = `
	SELECT
		d.id,
		d.company_id,
		d.employee_id,
		d.level,
		TO_CHAR(d.issued_date, 'YYYY-MM-DD'),
		TO_CHAR(d.valid_until, 'YYYY-MM-DD'),
		d.reason,
		d.document_key,
		d.issued_by,
		COALESCE(issuer_emp.full_name, u.email),
		d.created_at,
		d.updated_at
	FROM disciplinary_records d
	LEFT JOIN users u ON u.id = d.issued_by
	LEFT JOIN employees issuer_emp ON issuer_emp.user_id = u.id AND issuer_emp.company_id = d.company_id
`

type DisciplinaryRepository struct {
	pool *pgxpool.Pool
}

var _ domain.DisciplinaryRepository = (*DisciplinaryRepository)(nil)

func NewDisciplinaryRepository(pool *pgxpool.Pool) *DisciplinaryRepository {
	return &DisciplinaryRepository{pool: pool}
}

func (r *DisciplinaryRepository) ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.DisciplinaryRecord, error) {
	rows, err := r.pool.Query(ctx, selectDisciplinaryColumns+`
		WHERE d.company_id = $1 AND d.employee_id = $2
		ORDER BY d.issued_date DESC, d.created_at DESC
	`, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	return scanDisciplinaryRecords(rows)
}

func (r *DisciplinaryRepository) GetByID(ctx context.Context, companyID, employeeID, recordID uuid.UUID) (*domain.DisciplinaryRecord, error) {
	rec, err := scanDisciplinaryRecord(r.pool.QueryRow(ctx, selectDisciplinaryColumns+`
		WHERE d.company_id = $1 AND d.employee_id = $2 AND d.id = $3
	`, companyID, employeeID, recordID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrDisciplinaryNotFound
		}
		return nil, err
	}
	return &rec, nil
}

func (r *DisciplinaryRepository) Create(ctx context.Context, record *domain.DisciplinaryRecord) (*domain.DisciplinaryRecord, error) {
	var createdID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		INSERT INTO disciplinary_records (
			company_id,
			employee_id,
			level,
			issued_date,
			valid_until,
			reason,
			document_key,
			issued_by
		)
		VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8)
		RETURNING id
	`,
		record.CompanyID,
		record.EmployeeID,
		record.Level,
		record.IssuedDate,
		record.ValidUntil,
		record.Reason,
		record.DocumentKey,
		record.IssuedBy,
	).Scan(&createdID)
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, record.CompanyID, record.EmployeeID, createdID)
}

func (r *DisciplinaryRepository) Update(ctx context.Context, record *domain.DisciplinaryRecord) (*domain.DisciplinaryRecord, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE disciplinary_records
		SET
			level = $4,
			issued_date = $5::date,
			valid_until = $6::date,
			reason = $7,
			document_key = $8,
			updated_at = NOW()
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`,
		record.CompanyID,
		record.EmployeeID,
		record.ID,
		record.Level,
		record.IssuedDate,
		record.ValidUntil,
		record.Reason,
		record.DocumentKey,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrDisciplinaryNotFound
	}

	return r.GetByID(ctx, record.CompanyID, record.EmployeeID, record.ID)
}

func (r *DisciplinaryRepository) UpdateDocumentKey(ctx context.Context, companyID, employeeID, recordID uuid.UUID, documentKey *string) (*domain.DisciplinaryRecord, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE disciplinary_records
		SET
			document_key = $4,
			updated_at = NOW()
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, recordID, documentKey)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrDisciplinaryNotFound
	}

	return r.GetByID(ctx, companyID, employeeID, recordID)
}

func (r *DisciplinaryRepository) Delete(ctx context.Context, companyID, employeeID, recordID uuid.UUID) (*domain.DisciplinaryRecord, error) {
	existing, err := r.GetByID(ctx, companyID, employeeID, recordID)
	if err != nil {
		return nil, err
	}

	tag, err := r.pool.Exec(ctx, `
		DELETE FROM disciplinary_records
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, recordID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrDisciplinaryNotFound
	}

	return existing, nil
}

func scanDisciplinaryRecord(scanner interface{ Scan(dest ...any) error }) (domain.DisciplinaryRecord, error) {
	var rec domain.DisciplinaryRecord
	err := scanner.Scan(
		&rec.ID,
		&rec.CompanyID,
		&rec.EmployeeID,
		&rec.Level,
		&rec.IssuedDate,
		&rec.ValidUntil,
		&rec.Reason,
		&rec.DocumentKey,
		&rec.IssuedBy,
		&rec.IssuedByName,
		&rec.CreatedAt,
		&rec.UpdatedAt,
	)
	return rec, err
}

func scanDisciplinaryRecords(rows pgx.Rows) ([]domain.DisciplinaryRecord, error) {
	items := make([]domain.DisciplinaryRecord, 0)
	for rows.Next() {
		rec, err := scanDisciplinaryRecord(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, rec)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}
