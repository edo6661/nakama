package usecase

import (
	"context"
	"fmt"
	"strings"
	"sync"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const notificationChannelBuffer = 16

type subscriberKey struct {
	companyID uuid.UUID
	userID    uuid.UUID
}

type NotificationUsecase struct {
	repo        domain.NotificationRepository
	mu          sync.RWMutex
	subscribers map[subscriberKey]map[chan domain.Notification]struct{}
	byRecv      map[<-chan domain.Notification]chan domain.Notification
}

var _ domain.NotificationService = (*NotificationUsecase)(nil)

func NewNotificationUsecase(repo domain.NotificationRepository) *NotificationUsecase {
	return &NotificationUsecase{
		repo:        repo,
		subscribers: make(map[subscriberKey]map[chan domain.Notification]struct{}),
		byRecv:      make(map[<-chan domain.Notification]chan domain.Notification),
	}
}

func (u *NotificationUsecase) Notify(ctx context.Context, input domain.CreateNotificationInput) (*domain.Notification, error) {
	if input.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if input.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	title := strings.TrimSpace(input.Title)
	message := strings.TrimSpace(input.Message)
	notifType := strings.TrimSpace(input.Type)

	fields := make(map[string]string)
	if title == "" {
		fields["title"] = "required"
	}
	if message == "" {
		fields["message"] = "required"
	}
	if notifType == "" {
		fields["type"] = "required"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	var linkPath *string
	if input.LinkPath != nil {
		trimmed := strings.TrimSpace(*input.LinkPath)
		if trimmed != "" {
			truncated := truncateRunes(trimmed, 200)
			linkPath = &truncated
		}
	}

	created, err := u.repo.Create(ctx, domain.CreateNotificationInput{
		CompanyID: input.CompanyID,
		UserID:    input.UserID,
		Title:     truncateRunes(title, 150),
		Message:   message,
		Type:      truncateRunes(notifType, 50),
		LinkPath:  linkPath,
	})
	if err != nil {
		return nil, err
	}

	u.broadcast(*created)
	return created, nil
}

func (u *NotificationUsecase) NotifyRole(
	ctx context.Context,
	companyID uuid.UUID,
	role string,
	excludeUserID *uuid.UUID,
	title, message, notifType string,
	linkPath *string,
) error {
	if companyID == uuid.Nil {
		return domain.ErrTenantContextRequired
	}

	userIDs, err := u.repo.ListUserIDsByCompanyRole(ctx, companyID, role)
	if err != nil {
		return err
	}

	var firstErr error
	for _, uid := range userIDs {
		if uid == uuid.Nil {
			continue
		}
		if excludeUserID != nil && *excludeUserID == uid {
			continue
		}
		if _, err := u.Notify(ctx, domain.CreateNotificationInput{
			CompanyID: companyID,
			UserID:    uid,
			Title:     title,
			Message:   message,
			Type:      notifType,
			LinkPath:  linkPath,
		}); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

func (u *NotificationUsecase) ListMyNotifications(ctx context.Context, limit, offset int) (*domain.NotificationListResult, error) {
	companyID, userID, err := requireNotificationActor(ctx)
	if err != nil {
		return nil, err
	}

	items, unreadCount, total, err := u.repo.ListByUser(ctx, companyID, userID, limit, offset)
	if err != nil {
		return nil, err
	}

	return &domain.NotificationListResult{
		Items:       items,
		UnreadCount: unreadCount,
		Total:       total,
	}, nil
}

func (u *NotificationUsecase) MarkRead(ctx context.Context, notificationID uuid.UUID) (*domain.Notification, error) {
	companyID, userID, err := requireNotificationActor(ctx)
	if err != nil {
		return nil, err
	}
	if notificationID == uuid.Nil {
		return nil, domain.ErrNotificationNotFound
	}
	return u.repo.MarkRead(ctx, companyID, userID, notificationID)
}

func (u *NotificationUsecase) MarkAllRead(ctx context.Context) (int64, error) {
	companyID, userID, err := requireNotificationActor(ctx)
	if err != nil {
		return 0, err
	}
	return u.repo.MarkAllRead(ctx, companyID, userID)
}

func (u *NotificationUsecase) Subscribe(companyID, userID uuid.UUID) (<-chan domain.Notification, func()) {
	ch := make(chan domain.Notification, notificationChannelBuffer)
	var recv <-chan domain.Notification = ch
	key := subscriberKey{companyID: companyID, userID: userID}

	u.mu.Lock()
	if u.subscribers[key] == nil {
		u.subscribers[key] = make(map[chan domain.Notification]struct{})
	}
	u.subscribers[key][ch] = struct{}{}
	u.byRecv[recv] = ch
	u.mu.Unlock()

	return recv, func() {
		u.Unsubscribe(companyID, userID, recv)
	}
}

func (u *NotificationUsecase) Unsubscribe(companyID, userID uuid.UUID, recv <-chan domain.Notification) {
	if recv == nil {
		return
	}
	key := subscriberKey{companyID: companyID, userID: userID}

	u.mu.Lock()
	defer u.mu.Unlock()

	ch, ok := u.byRecv[recv]
	if !ok {
		return
	}
	delete(u.byRecv, recv)

	if set, exists := u.subscribers[key]; exists {
		delete(set, ch)
		if len(set) == 0 {
			delete(u.subscribers, key)
		}
	}
	close(ch)
}

func (u *NotificationUsecase) broadcast(notif domain.Notification) {
	key := subscriberKey{companyID: notif.CompanyID, userID: notif.UserID}

	u.mu.RLock()
	defer u.mu.RUnlock()

	for ch := range u.subscribers[key] {
		// non-blocking send prevents slow sse consumers from stalling write operations
		select {
		case ch <- notif:
		default:
		}
	}
}

func requireNotificationActor(ctx context.Context) (uuid.UUID, uuid.UUID, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, uuid.Nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return uuid.Nil, uuid.Nil, domain.ErrUserNotFound
	}
	return companyID, claims.UserID, nil
}

func truncateRunes(s string, maxLen int) string {
	if maxLen <= 0 {
		return ""
	}
	runes := []rune(s)
	if len(runes) <= maxLen {
		return s
	}
	return fmt.Sprintf("%s", string(runes[:maxLen]))
}

// notifySupervisorOrHC routes approval notifications to direct manager, falling back to HC when unset
func notifySupervisorOrHC(
	ctx context.Context,
	notifier domain.NotificationService,
	employeeRepo domain.EmployeeRepository,
	companyID uuid.UUID,
	actor *domain.EmployeeDetail,
	title, message, notifType, linkPath string,
) {
	if notifier == nil || actor == nil {
		return
	}

	link := linkPath
	if actor.ReportsToID != nil && *actor.ReportsToID != uuid.Nil && employeeRepo != nil {
		mgr, err := employeeRepo.GetEmployeeByID(ctx, companyID, *actor.ReportsToID, false)
		if err == nil && mgr != nil && mgr.UserID != uuid.Nil {
			_, _ = notifier.Notify(ctx, domain.CreateNotificationInput{
				CompanyID: companyID,
				UserID:    mgr.UserID,
				Title:     title,
				Message:   message,
				Type:      notifType,
				LinkPath:  &link,
			})
			return
		}
	}

	_ = notifier.NotifyRole(ctx, companyID, domain.RoleHC, &actor.UserID, title, message, notifType, &link)
}

func notifyEmployeeByID(
	ctx context.Context,
	notifier domain.NotificationService,
	employeeRepo domain.EmployeeRepository,
	companyID, employeeID uuid.UUID,
	title, message, notifType, linkPath string,
) {
	if notifier == nil || employeeRepo == nil || employeeID == uuid.Nil {
		return
	}

	emp, err := employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false)
	if err != nil || emp == nil || emp.UserID == uuid.Nil {
		return
	}

	link := linkPath
	_, _ = notifier.Notify(ctx, domain.CreateNotificationInput{
		CompanyID: companyID,
		UserID:    emp.UserID,
		Title:     title,
		Message:   message,
		Type:      notifType,
		LinkPath:  &link,
	})
}
