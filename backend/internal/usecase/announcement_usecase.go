package usecase

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	maxAnnouncementTitleLen   = 150
	maxAnnouncementContentLen = 5000
	announcementNotifySummary = 140
)

type AnnouncementUsecase struct {
	repo         domain.AnnouncementRepository
	audit        domain.AuditService
	notification domain.NotificationService
}

var _ domain.AnnouncementUsecase = (*AnnouncementUsecase)(nil)

func NewAnnouncementUsecase(
	repo domain.AnnouncementRepository,
	audit domain.AuditService,
	notification domain.NotificationService,
) *AnnouncementUsecase {
	return &AnnouncementUsecase{
		repo:         repo,
		audit:        audit,
		notification: notification,
	}
}

func (u *AnnouncementUsecase) List(ctx context.Context) ([]domain.Announcement, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListByCompany(ctx, companyID)
}

func (u *AnnouncementUsecase) Create(ctx context.Context, input domain.CreateAnnouncementInput) (*domain.Announcement, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims == nil || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	title, content, category, err := validateAnnouncementFields(input.Title, input.Content, input.Category)
	if err != nil {
		return nil, err
	}

	publishedBy := claims.UserID
	created, err := u.repo.Create(ctx, &domain.Announcement{
		CompanyID:   companyID,
		Title:       title,
		Content:     content,
		Category:    category,
		IsPinned:    input.IsPinned,
		PublishedBy: &publishedBy,
	})
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "CREATE_ANNOUNCEMENT", "announcements", created.ID, map[string]any{
			"title":     created.Title,
			"category":  created.Category,
			"is_pinned": created.IsPinned,
		})
	}

	// best-effort notification so announcement creation never fails if notifications fail
	if u.notification != nil {
		summary := strings.Join(strings.Fields(content), " ")
		if utf8.RuneCountInString(summary) > announcementNotifySummary {
			summary = truncateRunes(summary, announcementNotifySummary) + "..."
		}
		linkPath := "/dashboard"
		for _, role := range []string{domain.RoleEmployee, domain.RoleHC, domain.RoleAdmin} {
			_ = u.notification.NotifyRole(
				ctx,
				companyID,
				role,
				&publishedBy,
				created.Title,
				summary,
				domain.NotificationTypeAnnouncementPublished,
				&linkPath,
			)
		}
	}

	return created, nil
}

func (u *AnnouncementUsecase) Update(ctx context.Context, id uuid.UUID, input domain.UpdateAnnouncementInput) (*domain.Announcement, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if id == uuid.Nil {
		return nil, domain.ErrAnnouncementNotFound
	}

	title, content, category, err := validateAnnouncementFields(input.Title, input.Content, input.Category)
	if err != nil {
		return nil, err
	}

	updated, err := u.repo.Update(ctx, &domain.Announcement{
		ID:        id,
		CompanyID: companyID,
		Title:     title,
		Content:   content,
		Category:  category,
		IsPinned:  input.IsPinned,
	})
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "UPDATE_ANNOUNCEMENT", "announcements", updated.ID, map[string]any{
			"title":     updated.Title,
			"category":  updated.Category,
			"is_pinned": updated.IsPinned,
		})
	}

	return updated, nil
}

func (u *AnnouncementUsecase) Delete(ctx context.Context, id uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if id == uuid.Nil {
		return domain.ErrAnnouncementNotFound
	}

	existing, err := u.repo.GetByID(ctx, companyID, id)
	if err != nil {
		return err
	}

	if err := u.repo.Delete(ctx, companyID, id); err != nil {
		return err
	}

	if u.audit != nil {
		_ = u.audit.Record(ctx, "DELETE_ANNOUNCEMENT", "announcements", existing.ID, map[string]any{
			"title":     existing.Title,
			"category":  existing.Category,
			"is_pinned": existing.IsPinned,
		})
	}

	return nil
}

func validateAnnouncementFields(rawTitle, rawContent, rawCategory string) (string, string, string, error) {
	title := strings.TrimSpace(rawTitle)
	content := strings.TrimSpace(rawContent)
	category := strings.ToUpper(strings.TrimSpace(rawCategory))
	if category == "" {
		category = domain.AnnouncementCategoryGeneral
	}

	fields := make(map[string]string)
	if title == "" {
		fields["title"] = "required"
	} else if utf8.RuneCountInString(title) > maxAnnouncementTitleLen {
		fields["title"] = "must be at most 150 characters"
	}

	if content == "" {
		fields["content"] = "required"
	} else if utf8.RuneCountInString(content) > maxAnnouncementContentLen {
		fields["content"] = "must be at most 5000 characters"
	}

	if !domain.IsValidAnnouncementCategory(category) {
		fields["category"] = "must be GENERAL, POLICY, EVENT, or URGENT"
	}

	if len(fields) > 0 {
		return "", "", "", validationErr(fields)
	}

	return title, content, category, nil
}
