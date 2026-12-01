package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	defaultNotificationLimit = 20
	maxNotificationLimit     = 50
)

type NotificationRepository struct {
	pool *pgxpool.Pool
}

var _ domain.NotificationRepository = (*NotificationRepository)(nil)

func NewNotificationRepository(pool *pgxpool.Pool) *NotificationRepository {
	return &NotificationRepository{pool: pool}
}

func (r *NotificationRepository) Create(ctx context.Context, input domain.CreateNotificationInput) (*domain.Notification, error) {
	if input.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if input.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	const query = `
		INSERT INTO notifications (company_id, user_id, title, message, type, link_path)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, company_id, user_id, title, message, type, link_path, is_read, created_at
	`

	var item domain.Notification
	err := r.pool.QueryRow(
		ctx,
		query,
		input.CompanyID,
		input.UserID,
		input.Title,
		input.Message,
		input.Type,
		input.LinkPath,
	).Scan(
		&item.ID,
		&item.CompanyID,
		&item.UserID,
		&item.Title,
		&item.Message,
		&item.Type,
		&item.LinkPath,
		&item.IsRead,
		&item.CreatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("create notification: %w", err)
	}
	return &item, nil
}

func (r *NotificationRepository) ListByUser(
	ctx context.Context,
	companyID, userID uuid.UUID,
	limit, offset int,
) ([]domain.Notification, int64, int64, error) {
	if companyID == uuid.Nil {
		return nil, 0, 0, domain.ErrTenantContextRequired
	}
	if userID == uuid.Nil {
		return nil, 0, 0, domain.ErrUserNotFound
	}

	if limit <= 0 {
		limit = defaultNotificationLimit
	} else if limit > maxNotificationLimit {
		limit = maxNotificationLimit
	}
	if offset < 0 {
		offset = 0
	}

	var total, unreadCount int64
	const countQuery = `
		SELECT
			COUNT(*),
			COUNT(*) FILTER (WHERE is_read = FALSE)
		FROM notifications
		WHERE company_id = $1 AND user_id = $2
	`
	if err := r.pool.QueryRow(ctx, countQuery, companyID, userID).Scan(&total, &unreadCount); err != nil {
		return nil, 0, 0, fmt.Errorf("count notifications: %w", err)
	}

	const listQuery = `
		SELECT id, company_id, user_id, title, message, type, link_path, is_read, created_at
		FROM notifications
		WHERE company_id = $1 AND user_id = $2
		ORDER BY created_at DESC, id DESC
		LIMIT $3 OFFSET $4
	`
	rows, err := r.pool.Query(ctx, listQuery, companyID, userID, limit, offset)
	if err != nil {
		return nil, 0, 0, fmt.Errorf("list notifications: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Notification, 0)
	for rows.Next() {
		var item domain.Notification
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.UserID,
			&item.Title,
			&item.Message,
			&item.Type,
			&item.LinkPath,
			&item.IsRead,
			&item.CreatedAt,
		); err != nil {
			return nil, 0, 0, fmt.Errorf("scan notification: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, 0, fmt.Errorf("iterate notifications: %w", err)
	}

	return items, unreadCount, total, nil
}

func (r *NotificationRepository) MarkRead(
	ctx context.Context,
	companyID, userID, notificationID uuid.UUID,
) (*domain.Notification, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if userID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	const query = `
		UPDATE notifications
		SET is_read = TRUE
		WHERE company_id = $1 AND user_id = $2 AND id = $3
		RETURNING id, company_id, user_id, title, message, type, link_path, is_read, created_at
	`
	var item domain.Notification
	err := r.pool.QueryRow(ctx, query, companyID, userID, notificationID).Scan(
		&item.ID,
		&item.CompanyID,
		&item.UserID,
		&item.Title,
		&item.Message,
		&item.Type,
		&item.LinkPath,
		&item.IsRead,
		&item.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrNotificationNotFound
		}
		return nil, fmt.Errorf("mark notification read: %w", err)
	}
	return &item, nil
}

func (r *NotificationRepository) MarkAllRead(ctx context.Context, companyID, userID uuid.UUID) (int64, error) {
	if companyID == uuid.Nil {
		return 0, domain.ErrTenantContextRequired
	}
	if userID == uuid.Nil {
		return 0, domain.ErrUserNotFound
	}

	tag, err := r.pool.Exec(ctx, `
		UPDATE notifications
		SET is_read = TRUE
		WHERE company_id = $1 AND user_id = $2 AND is_read = FALSE
	`, companyID, userID)
	if err != nil {
		return 0, fmt.Errorf("mark all notifications read: %w", err)
	}
	return tag.RowsAffected(), nil
}

func (r *NotificationRepository) ListUserIDsByCompanyRole(
	ctx context.Context,
	companyID uuid.UUID,
	role string,
) ([]uuid.UUID, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, `
		SELECT DISTINCT user_id
		FROM user_companies
		WHERE company_id = $1 AND role = $2
	`, companyID, strings.TrimSpace(role))
	if err != nil {
		return nil, fmt.Errorf("list user ids by company role: %w", err)
	}
	defer rows.Close()

	ids := make([]uuid.UUID, 0)
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan user id: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate role user ids: %w", err)
	}
	return ids, nil
}
