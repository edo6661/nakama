package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	defaultAuditLimit = 50
	maxAuditLimit     = 100
)

type AuditRepository struct {
	pool *pgxpool.Pool
}

var _ domain.AuditRepository = (*AuditRepository)(nil)

func NewAuditRepository(pool *pgxpool.Pool) *AuditRepository {
	return &AuditRepository{pool: pool}
}

func (r *AuditRepository) Insert(ctx context.Context, entry *domain.AuditLog) error {
	if entry == nil {
		return errors.New("audit log entry cannot be nil")
	}

	var companyID *uuid.UUID
	if entry.CompanyID != nil && *entry.CompanyID != uuid.Nil {
		cid := *entry.CompanyID
		companyID = &cid
	}

	var userID *uuid.UUID
	if entry.UserID != nil && *entry.UserID != uuid.Nil {
		uid := *entry.UserID
		userID = &uid
	}

	var payloadJSON []byte
	if entry.Payload != nil {
		encoded, err := json.Marshal(entry.Payload)
		if err != nil {
			return fmt.Errorf("marshal audit payload: %w", err)
		}
		payloadJSON = encoded
	}

	const query = `
		INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, payload)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, created_at
	`
	err := r.pool.QueryRow(ctx, query,
		companyID,
		userID,
		entry.Action,
		entry.Entity,
		entry.EntityID,
		payloadJSON,
	).Scan(&entry.ID, &entry.CreatedAt)
	if err != nil {
		return fmt.Errorf("insert audit log: %w", err)
	}

	return nil
}

func (r *AuditRepository) ListByCompany(ctx context.Context, companyID uuid.UUID, filter domain.AuditLogFilter) ([]domain.AuditLog, int64, error) {
	if companyID == uuid.Nil {
		return nil, 0, domain.ErrTenantContextRequired
	}

	conditions := []string{"al.company_id = $1"}
	args := []any{companyID}
	argIdx := 2

	if action := strings.TrimSpace(filter.Action); action != "" {
		conditions = append(conditions, fmt.Sprintf("al.action = $%d", argIdx))
		args = append(args, action)
		argIdx++
	}
	if entity := strings.TrimSpace(filter.Entity); entity != "" {
		conditions = append(conditions, fmt.Sprintf("al.entity = $%d", argIdx))
		args = append(args, entity)
		argIdx++
	}
	if filter.EntityID != nil && *filter.EntityID != uuid.Nil {
		conditions = append(conditions, fmt.Sprintf("al.entity_id = $%d", argIdx))
		args = append(args, *filter.EntityID)
		argIdx++
	}
	if filter.UserID != nil && *filter.UserID != uuid.Nil {
		conditions = append(conditions, fmt.Sprintf("al.user_id = $%d", argIdx))
		args = append(args, *filter.UserID)
		argIdx++
	}
	if filter.From != nil {
		conditions = append(conditions, fmt.Sprintf("al.created_at >= $%d", argIdx))
		args = append(args, *filter.From)
		argIdx++
	}
	if filter.To != nil {
		conditions = append(conditions, fmt.Sprintf("al.created_at <= $%d", argIdx))
		args = append(args, *filter.To)
		argIdx++
	}

	whereClause := strings.Join(conditions, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM audit_logs al WHERE %s", whereClause)
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count audit logs: %w", err)
	}

	limit := filter.Limit
	if limit <= 0 {
		limit = defaultAuditLimit
	} else if limit > maxAuditLimit {
		limit = maxAuditLimit
	}

	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	listQuery := fmt.Sprintf(`
		SELECT
			al.id, al.company_id, al.user_id, al.action, al.entity, al.entity_id, al.payload, al.created_at,
			e.full_name,
			u.email,
			COALESCE(u.is_super_admin, FALSE)
		FROM audit_logs al
		LEFT JOIN users u ON u.id = al.user_id
		LEFT JOIN employees e ON e.user_id = al.user_id AND e.company_id = al.company_id
		WHERE %s
		ORDER BY al.created_at DESC, al.id DESC
		LIMIT $%d OFFSET $%d
	`, whereClause, argIdx, argIdx+1)

	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := r.pool.Query(ctx, listQuery, queryArgs...)
	if err != nil {
		return nil, 0, fmt.Errorf("list audit logs: %w", err)
	}
	defer rows.Close()

	logs := make([]domain.AuditLog, 0)
	for rows.Next() {
		var item domain.AuditLog
		var rawPayload []byte
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.UserID,
			&item.Action,
			&item.Entity,
			&item.EntityID,
			&rawPayload,
			&item.CreatedAt,
			&item.ActorName,
			&item.ActorEmail,
			&item.ActorIsSuperAdmin,
		); err != nil {
			return nil, 0, fmt.Errorf("scan audit log: %w", err)
		}

		if len(rawPayload) > 0 {
			var decoded map[string]any
			if err := json.Unmarshal(rawPayload, &decoded); err != nil {
				return nil, 0, fmt.Errorf("unmarshal audit payload: %w", err)
			}
			item.Payload = decoded
		}

		logs = append(logs, item)
	}

	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate audit logs: %w", err)
	}

	return logs, total, nil
}

