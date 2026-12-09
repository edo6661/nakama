package postgres

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type EmployeeDocumentRepository struct {
	pool *pgxpool.Pool
}

var _ domain.EmployeeDocumentRepository = (*EmployeeDocumentRepository)(nil)

func NewEmployeeDocumentRepository(pool *pgxpool.Pool) *EmployeeDocumentRepository {
	return &EmployeeDocumentRepository{pool: pool}
}

func (r *EmployeeDocumentRepository) ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.EmployeeDocument, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			d.id,
			d.company_id,
			d.employee_id,
			d.doc_type,
			d.title,
			d.file_key,
			d.mime_type,
			d.file_size,
			d.uploaded_by,
			COALESCE(e.full_name, u.email) AS uploaded_by_name,
			d.created_at
		FROM employee_documents d
		LEFT JOIN users u ON u.id = d.uploaded_by
		LEFT JOIN employees e ON e.user_id = u.id AND e.company_id = d.company_id
		WHERE d.company_id = $1 AND d.employee_id = $2
		ORDER BY d.created_at DESC
	`, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.EmployeeDocument, 0)
	for rows.Next() {
		var doc domain.EmployeeDocument
		if err := rows.Scan(
			&doc.ID,
			&doc.CompanyID,
			&doc.EmployeeID,
			&doc.DocType,
			&doc.Title,
			&doc.FileKey,
			&doc.MimeType,
			&doc.FileSize,
			&doc.UploadedBy,
			&doc.UploadedByName,
			&doc.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, doc)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return items, nil
}

func (r *EmployeeDocumentRepository) GetByID(ctx context.Context, companyID, employeeID, docID uuid.UUID) (*domain.EmployeeDocument, error) {
	var doc domain.EmployeeDocument
	err := r.pool.QueryRow(ctx, `
		SELECT
			d.id,
			d.company_id,
			d.employee_id,
			d.doc_type,
			d.title,
			d.file_key,
			d.mime_type,
			d.file_size,
			d.uploaded_by,
			COALESCE(e.full_name, u.email) AS uploaded_by_name,
			d.created_at
		FROM employee_documents d
		LEFT JOIN users u ON u.id = d.uploaded_by
		LEFT JOIN employees e ON e.user_id = u.id AND e.company_id = d.company_id
		WHERE d.company_id = $1 AND d.employee_id = $2 AND d.id = $3
	`, companyID, employeeID, docID).Scan(
		&doc.ID,
		&doc.CompanyID,
		&doc.EmployeeID,
		&doc.DocType,
		&doc.Title,
		&doc.FileKey,
		&doc.MimeType,
		&doc.FileSize,
		&doc.UploadedBy,
		&doc.UploadedByName,
		&doc.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeDocumentNotFound
		}
		return nil, err
	}
	return &doc, nil
}

func (r *EmployeeDocumentRepository) Create(ctx context.Context, doc *domain.EmployeeDocument) (*domain.EmployeeDocument, error) {
	var created domain.EmployeeDocument
	err := r.pool.QueryRow(ctx, `
		INSERT INTO employee_documents (
			company_id,
			employee_id,
			doc_type,
			title,
			file_key,
			mime_type,
			file_size,
			uploaded_by
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, company_id, employee_id, doc_type, title, file_key, mime_type, file_size, uploaded_by, created_at
	`,
		doc.CompanyID,
		doc.EmployeeID,
		doc.DocType,
		doc.Title,
		doc.FileKey,
		doc.MimeType,
		doc.FileSize,
		doc.UploadedBy,
	).Scan(
		&created.ID,
		&created.CompanyID,
		&created.EmployeeID,
		&created.DocType,
		&created.Title,
		&created.FileKey,
		&created.MimeType,
		&created.FileSize,
		&created.UploadedBy,
		&created.CreatedAt,
	)
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, created.CompanyID, created.EmployeeID, created.ID)
}

func (r *EmployeeDocumentRepository) Delete(ctx context.Context, companyID, employeeID, docID uuid.UUID) (*domain.EmployeeDocument, error) {
	existing, err := r.GetByID(ctx, companyID, employeeID, docID)
	if err != nil {
		return nil, err
	}

	tag, err := r.pool.Exec(ctx, `
		DELETE FROM employee_documents
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, docID)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrEmployeeDocumentNotFound
	}

	return existing, nil
}
