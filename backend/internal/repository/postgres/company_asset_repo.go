package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const selectCompanyAssetColumns = `
	SELECT
		a.id,
		a.company_id,
		a.asset_code,
		a.name,
		a.category,
		a.serial_number,
		a.status,
		a.assigned_to_employee_id,
		e.full_name,
		e.nik,
		a.assigned_at,
		a.returned_at,
		a.notes,
		a.created_at,
		a.updated_at
	FROM company_assets a
	LEFT JOIN employees e ON e.id = a.assigned_to_employee_id AND e.company_id = a.company_id
`

type CompanyAssetRepository struct {
	pool *pgxpool.Pool
}

var _ domain.CompanyAssetRepository = (*CompanyAssetRepository)(nil)

func NewCompanyAssetRepository(pool *pgxpool.Pool) *CompanyAssetRepository {
	return &CompanyAssetRepository{pool: pool}
}

func (r *CompanyAssetRepository) List(ctx context.Context, companyID uuid.UUID, filter domain.CompanyAssetFilter) ([]domain.CompanyAsset, error) {
	where := []string{"a.company_id = $1"}
	args := []any{companyID}
	argIdx := 2

	if search := strings.TrimSpace(filter.Search); search != "" {
		where = append(where, fmt.Sprintf(
			"(a.asset_code ILIKE $%d OR a.name ILIKE $%d OR COALESCE(a.serial_number, '') ILIKE $%d OR COALESCE(e.full_name, '') ILIKE $%d)",
			argIdx, argIdx, argIdx, argIdx,
		))
		args = append(args, "%"+search+"%")
		argIdx++
	}

	if category := strings.TrimSpace(filter.Category); category != "" {
		where = append(where, fmt.Sprintf("a.category = $%d", argIdx))
		args = append(args, strings.ToUpper(category))
		argIdx++
	}

	if status := strings.TrimSpace(filter.Status); status != "" {
		where = append(where, fmt.Sprintf("a.status = $%d", argIdx))
		args = append(args, strings.ToUpper(status))
		argIdx++
	}

	if filter.AssignedToEmployeeID != nil && *filter.AssignedToEmployeeID != uuid.Nil {
		where = append(where, fmt.Sprintf("a.assigned_to_employee_id = $%d", argIdx))
		args = append(args, *filter.AssignedToEmployeeID)
	}

	query := selectCompanyAssetColumns +
		" WHERE " + strings.Join(where, " AND ") +
		" ORDER BY a.created_at DESC, a.asset_code ASC"

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	return scanCompanyAssets(rows)
}

func (r *CompanyAssetRepository) ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.CompanyAsset, error) {
	rows, err := r.pool.Query(ctx, selectCompanyAssetColumns+`
		WHERE a.company_id = $1 AND a.assigned_to_employee_id = $2
		ORDER BY a.assigned_at DESC NULLS LAST, a.created_at DESC
	`, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	return scanCompanyAssets(rows)
}

func (r *CompanyAssetRepository) GetByID(ctx context.Context, companyID, assetID uuid.UUID) (*domain.CompanyAsset, error) {
	asset, err := scanCompanyAsset(r.pool.QueryRow(ctx, selectCompanyAssetColumns+`
		WHERE a.company_id = $1 AND a.id = $2
	`, companyID, assetID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCompanyAssetNotFound
		}
		return nil, err
	}
	return &asset, nil
}

func (r *CompanyAssetRepository) Create(ctx context.Context, asset *domain.CompanyAsset) (*domain.CompanyAsset, error) {
	var createdID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		INSERT INTO company_assets (
			company_id,
			asset_code,
			name,
			category,
			serial_number,
			status,
			notes
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id
	`,
		asset.CompanyID,
		asset.AssetCode,
		asset.Name,
		asset.Category,
		asset.SerialNumber,
		asset.Status,
		asset.Notes,
	).Scan(&createdID)
	if err != nil {
		if isCompanyAssetUniqueViolation(err) {
			return nil, domain.ErrCompanyAssetCodeDuplicate
		}
		return nil, err
	}

	return r.GetByID(ctx, asset.CompanyID, createdID)
}

func (r *CompanyAssetRepository) Update(ctx context.Context, asset *domain.CompanyAsset) (*domain.CompanyAsset, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE company_assets
		SET
			asset_code = $3,
			name = $4,
			category = $5,
			serial_number = $6,
			status = $7,
			notes = $8,
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
	`,
		asset.CompanyID,
		asset.ID,
		asset.AssetCode,
		asset.Name,
		asset.Category,
		asset.SerialNumber,
		asset.Status,
		asset.Notes,
	)
	if err != nil {
		if isCompanyAssetUniqueViolation(err) {
			return nil, domain.ErrCompanyAssetCodeDuplicate
		}
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrCompanyAssetNotFound
	}

	return r.GetByID(ctx, asset.CompanyID, asset.ID)
}

func (r *CompanyAssetRepository) Assign(ctx context.Context, companyID, assetID, employeeID uuid.UUID, notes *string) (*domain.CompanyAsset, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE company_assets
		SET
			status = $4,
			assigned_to_employee_id = $5,
			assigned_at = NOW(),
			returned_at = NULL,
			notes = COALESCE($6, notes),
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2 AND status = $3
	`,
		companyID,
		assetID,
		domain.AssetStatusAvailable,
		domain.AssetStatusAssigned,
		employeeID,
		notes,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		if _, getErr := r.GetByID(ctx, companyID, assetID); getErr != nil {
			return nil, getErr
		}
		return nil, domain.ErrCompanyAssetConflict
	}

	return r.GetByID(ctx, companyID, assetID)
}

func (r *CompanyAssetRepository) Return(ctx context.Context, companyID, assetID uuid.UUID, nextStatus string, notes *string) (*domain.CompanyAsset, error) {
	tag, err := r.pool.Exec(ctx, `
		UPDATE company_assets
		SET
			status = $4,
			assigned_to_employee_id = NULL,
			returned_at = NOW(),
			notes = COALESCE($5, notes),
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2 AND status = $3
	`,
		companyID,
		assetID,
		domain.AssetStatusAssigned,
		nextStatus,
		notes,
	)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		if _, getErr := r.GetByID(ctx, companyID, assetID); getErr != nil {
			return nil, getErr
		}
		return nil, domain.ErrCompanyAssetConflict
	}

	return r.GetByID(ctx, companyID, assetID)
}

func (r *CompanyAssetRepository) Delete(ctx context.Context, companyID, assetID uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `
		DELETE FROM company_assets
		WHERE company_id = $1 AND id = $2
	`, companyID, assetID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrCompanyAssetNotFound
	}
	return nil
}

func isCompanyAssetUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func scanCompanyAssets(rows pgx.Rows) ([]domain.CompanyAsset, error) {
	items := make([]domain.CompanyAsset, 0)
	for rows.Next() {
		item, err := scanCompanyAsset(rows)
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

func scanCompanyAsset(row pgx.Row) (domain.CompanyAsset, error) {
	var a domain.CompanyAsset
	err := row.Scan(
		&a.ID,
		&a.CompanyID,
		&a.AssetCode,
		&a.Name,
		&a.Category,
		&a.SerialNumber,
		&a.Status,
		&a.AssignedToEmployeeID,
		&a.AssignedToEmployeeName,
		&a.AssignedToEmployeeCode,
		&a.AssignedAt,
		&a.ReturnedAt,
		&a.Notes,
		&a.CreatedAt,
		&a.UpdatedAt,
	)
	if err != nil {
		return domain.CompanyAsset{}, err
	}
	return a, nil
}
