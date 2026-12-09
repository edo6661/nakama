package domain

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

const (
	NotificationTypeLeaveSubmitted      = "LEAVE_SUBMITTED"
	NotificationTypeLeaveReviewed       = "LEAVE_REVIEWED"
	NotificationTypeCorrectionSubmitted = "CORRECTION_SUBMITTED"
	NotificationTypeCorrectionReviewed  = "CORRECTION_REVIEWED"
	NotificationTypePayslipPublished    = "PAYSLIP_PUBLISHED"
	NotificationTypeManpowerSubmitted   = "MANPOWER_SUBMITTED"
	NotificationTypeNewApplicant        = "NEW_APPLICANT"
	NotificationTypeKPITargetCreated        = "KPI_TARGET_CREATED"
	NotificationTypeKPIReviewed             = "KPI_REVIEWED"
	NotificationTypeAnnouncementPublished   = "ANNOUNCEMENT_PUBLISHED"
	NotificationTypeOffboardingSubmitted    = "OFFBOARDING_SUBMITTED"
	NotificationTypeOffboardingReviewed     = "OFFBOARDING_REVIEWED"
	NotificationTypeOffboardingCompleted    = "OFFBOARDING_COMPLETED"
	NotificationTypeDisciplinaryIssued      = "DISCIPLINARY_ISSUED"
)

var (
	ErrNotificationNotFound = errors.New("notification not found")
)

type Notification struct {
	ID        uuid.UUID `json:"id"`
	CompanyID uuid.UUID `json:"company_id"`
	UserID    uuid.UUID `json:"user_id"`
	Title     string    `json:"title"`
	Message   string    `json:"message"`
	Type      string    `json:"type"`
	LinkPath  *string   `json:"link_path"`
	IsRead    bool      `json:"is_read"`
	CreatedAt time.Time `json:"created_at"`
}

type NotificationListResult struct {
	Items       []Notification `json:"items"`
	UnreadCount int64          `json:"unread_count"`
	Total       int64          `json:"total"`
}

type CreateNotificationInput struct {
	CompanyID uuid.UUID
	UserID    uuid.UUID
	Title     string
	Message   string
	Type      string
	LinkPath  *string
}

type NotificationRepository interface {
	Create(ctx context.Context, input CreateNotificationInput) (*Notification, error)
	ListByUser(ctx context.Context, companyID, userID uuid.UUID, limit, offset int) ([]Notification, int64, int64, error)
	MarkRead(ctx context.Context, companyID, userID, notificationID uuid.UUID) (*Notification, error)
	MarkAllRead(ctx context.Context, companyID, userID uuid.UUID) (int64, error)
	ListUserIDsByCompanyRole(ctx context.Context, companyID uuid.UUID, role string) ([]uuid.UUID, error)
}

type NotificationService interface {
	Notify(ctx context.Context, input CreateNotificationInput) (*Notification, error)
	NotifyRole(ctx context.Context, companyID uuid.UUID, role string, excludeUserID *uuid.UUID, title, message, notifType string, linkPath *string) error
	ListMyNotifications(ctx context.Context, limit, offset int) (*NotificationListResult, error)
	MarkRead(ctx context.Context, notificationID uuid.UUID) (*Notification, error)
	MarkAllRead(ctx context.Context) (int64, error)
	Subscribe(companyID, userID uuid.UUID) (<-chan Notification, func())
	Unsubscribe(companyID, userID uuid.UUID, ch <-chan Notification)
}
