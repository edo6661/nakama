package postgres

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type AnnouncementRepository struct {
	pool *pgxpool.Pool
}

var _ domain.AnnouncementRepository = (*AnnouncementRepository)(nil)

func NewAnnouncementRepository(pool *pgxpool.Pool) *AnnouncementRepository {
	return &AnnouncementRepository{pool: pool}
}

func (r *AnnouncementRepository) ListByCompany(ctx context.Context, companyID uuid.UUID) ([]domain.Announcement, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			a.id,
			a.company_id,
			a.title,
			a.content,
			a.category,
			a.is_pinned,
			a.published_by,
			COALESCE(e.full_name, u.email) AS published_by_name,
			a.created_at,
			a.updated_at
		FROM announcements a
		LEFT JOIN users u ON u.id = a.published_by
		LEFT JOIN employees e ON e.user_id = u.id AND e.company_id = a.company_id
		WHERE a.company_id = $1
		ORDER BY a.is_pinned DESC, a.created_at DESC
	`, companyID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.Announcement, 0)
	for rows.Next() {
		var item domain.Announcement
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.Title,
			&item.Content,
			&item.Category,
			&item.IsPinned,
			&item.PublishedBy,
			&item.PublishedByName,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return items, nil
}

func (r *AnnouncementRepository) GetByID(ctx context.Context, companyID, id uuid.UUID) (*domain.Announcement, error) {
	var item domain.Announcement
	err := r.pool.QueryRow(ctx, `
		SELECT
			a.id,
			a.company_id,
			a.title,
			a.content,
			a.category,
			a.is_pinned,
			a.published_by,
			COALESCE(e.full_name, u.email) AS published_by_name,
			a.created_at,
			a.updated_at
		FROM announcements a
		LEFT JOIN users u ON u.id = a.published_by
		LEFT JOIN employees e ON e.user_id = u.id AND e.company_id = a.company_id
		WHERE a.company_id = $1 AND a.id = $2
	`, companyID, id).Scan(
		&item.ID,
		&item.CompanyID,
		&item.Title,
		&item.Content,
		&item.Category,
		&item.IsPinned,
		&item.PublishedBy,
		&item.PublishedByName,
		&item.CreatedAt,
		&item.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrAnnouncementNotFound
		}
		return nil, err
	}
	return &item, nil
}

func (r *AnnouncementRepository) Create(ctx context.Context, ann *domain.Announcement) (*domain.Announcement, error) {
	var createdID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		INSERT INTO announcements (company_id, title, content, category, is_pinned, published_by)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id
	`, ann.CompanyID, ann.Title, ann.Content, ann.Category, ann.IsPinned, ann.PublishedBy).Scan(&createdID)
	if err != nil {
		return nil, err
	}

	return r.GetByID(ctx, ann.CompanyID, createdID)
}

func (r *AnnouncementRepository) Update(ctx context.Context, ann *domain.Announcement) (*domain.Announcement, error) {
	var updatedID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		UPDATE announcements
		SET title = $3,
			content = $4,
			category = $5,
			is_pinned = $6,
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
		RETURNING id
	`, ann.CompanyID, ann.ID, ann.Title, ann.Content, ann.Category, ann.IsPinned).Scan(&updatedID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrAnnouncementNotFound
		}
		return nil, err
	}

	return r.GetByID(ctx, ann.CompanyID, updatedID)
}

func (r *AnnouncementRepository) Delete(ctx context.Context, companyID, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `
		DELETE FROM announcements
		WHERE company_id = $1 AND id = $2
	`, companyID, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrAnnouncementNotFound
	}
	return nil
}
