package domain

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	AnnouncementCategoryGeneral = "GENERAL"
	AnnouncementCategoryPolicy  = "POLICY"
	AnnouncementCategoryEvent   = "EVENT"
	AnnouncementCategoryUrgent  = "URGENT"
)

var ValidAnnouncementCategories = []string{
	AnnouncementCategoryGeneral,
	AnnouncementCategoryPolicy,
	AnnouncementCategoryEvent,
	AnnouncementCategoryUrgent,
}

var (
	ErrAnnouncementNotFound = errors.New("announcement not found")
)

type Announcement struct {
	ID              uuid.UUID  `json:"id"`
	CompanyID       uuid.UUID  `json:"company_id"`
	Title           string     `json:"title"`
	Content         string     `json:"content"`
	Category        string     `json:"category"`
	IsPinned        bool       `json:"is_pinned"`
	PublishedBy     *uuid.UUID `json:"published_by"`
	PublishedByName *string    `json:"published_by_name"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

type CreateAnnouncementInput struct {
	Title    string
	Content  string
	Category string
	IsPinned bool
}

type UpdateAnnouncementInput struct {
	Title    string
	Content  string
	Category string
	IsPinned bool
}

func IsValidAnnouncementCategory(category string) bool {
	return slices.Contains(ValidAnnouncementCategories, strings.ToUpper(strings.TrimSpace(category)))
}

type AnnouncementRepository interface {
	ListByCompany(ctx context.Context, companyID uuid.UUID) ([]Announcement, error)
	GetByID(ctx context.Context, companyID, id uuid.UUID) (*Announcement, error)
	Create(ctx context.Context, ann *Announcement) (*Announcement, error)
	Update(ctx context.Context, ann *Announcement) (*Announcement, error)
	Delete(ctx context.Context, companyID, id uuid.UUID) error
}

type AnnouncementUsecase interface {
	List(ctx context.Context) ([]Announcement, error)
	Create(ctx context.Context, input CreateAnnouncementInput) (*Announcement, error)
	Update(ctx context.Context, id uuid.UUID, input UpdateAnnouncementInput) (*Announcement, error)
	Delete(ctx context.Context, id uuid.UUID) error
}
