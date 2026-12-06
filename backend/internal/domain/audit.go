package domain

import (
	"context"
	"time"

	"github.com/google/uuid"
)

type AuditLog struct {
	ID        uuid.UUID      `json:"id"`
	CompanyID *uuid.UUID     `json:"company_id"`
	UserID    *uuid.UUID     `json:"user_id"`
	Action    string         `json:"action"`
	Entity    string         `json:"entity"`
	EntityID  uuid.UUID      `json:"entity_id"`
	Payload   map[string]any `json:"payload"`
	CreatedAt time.Time      `json:"created_at"`

	// read-only actor labels resolved at list time; never persisted
	ActorName         *string `json:"actor_name"`
	ActorEmail        *string `json:"actor_email"`
	ActorIsSuperAdmin bool    `json:"actor_is_super_admin"`
}

type AuditLogFilter struct {
	Action   string
	Entity   string
	EntityID *uuid.UUID
	UserID   *uuid.UUID
	From     *time.Time
	To       *time.Time
	Limit    int
	Offset   int
}

type AuditRepository interface {
	Insert(ctx context.Context, entry *AuditLog) error
	ListByCompany(ctx context.Context, companyID uuid.UUID, filter AuditLogFilter) ([]AuditLog, int64, error)
}

type AuditService interface {
	Record(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) error
	RecordWithCompany(ctx context.Context, companyID *uuid.UUID, action, entity string, entityID uuid.UUID, payload map[string]any) error
}

