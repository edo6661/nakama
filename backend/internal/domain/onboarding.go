package domain

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

var (
	ErrOnboardingTaskNotFound = errors.New("onboarding task not found")
)

type OnboardingTask struct {
	ID          uuid.UUID  `json:"id"`
	CompanyID   uuid.UUID  `json:"company_id"`
	EmployeeID  uuid.UUID  `json:"employee_id"`
	Title       string     `json:"title"`
	Description *string    `json:"description"`
	IsDone      bool       `json:"is_done"`
	CompletedAt *time.Time `json:"completed_at"`
	SortOrder   int        `json:"sort_order"`
	CreatedAt   time.Time  `json:"created_at"`
}

type DefaultOnboardingTaskTemplate struct {
	Title       string
	Description string
	SortOrder   int
}

// DefaultOnboardingTaskTemplates defines the standard day-one checklist seeded on employee conversion.
func DefaultOnboardingTaskTemplates() []DefaultOnboardingTaskTemplate {
	return []DefaultOnboardingTaskTemplate{
		{
			Title:       "Enroll Face Biometric",
			Description: "Register your face photo in My Profile so you can clock in and out.",
			SortOrder:   1,
		},
		{
			Title:       "Complete Bank & PTKP Details",
			Description: "Verify your bank account, NPWP, and PTKP status with HC for payroll.",
			SortOrder:   2,
		},
		{
			Title:       "Upload Identity Document",
			Description: "Upload your KTP and NPWP scans to the Documents tab in My Profile.",
			SortOrder:   3,
		},
		{
			Title:       "Review Company Policies",
			Description: "Read the latest company announcements and attendance guidelines on the Dashboard.",
			SortOrder:   4,
		},
		{
			Title:       "Meet Your Direct Manager",
			Description: "Schedule a first-week check-in with your direct manager to align on KPI targets.",
			SortOrder:   5,
		},
	}
}

type CreateOnboardingTaskInput struct {
	Title       string
	Description *string
	SortOrder   *int
}

type OnboardingRepository interface {
	ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]OnboardingTask, error)
	Create(ctx context.Context, task *OnboardingTask) (*OnboardingTask, error)
	UpdateDone(ctx context.Context, companyID, employeeID, taskID uuid.UUID, isDone bool) (*OnboardingTask, error)
	Delete(ctx context.Context, companyID, employeeID, taskID uuid.UUID) error
}

type OnboardingUsecase interface {
	ListMyTasks(ctx context.Context) ([]OnboardingTask, error)
	ToggleMyTask(ctx context.Context, taskID uuid.UUID, isDone bool) (*OnboardingTask, error)

	ListEmployeeTasks(ctx context.Context, employeeID uuid.UUID) ([]OnboardingTask, error)
	CreateEmployeeTask(ctx context.Context, employeeID uuid.UUID, input CreateOnboardingTaskInput) (*OnboardingTask, error)
	ToggleEmployeeTask(ctx context.Context, employeeID, taskID uuid.UUID, isDone bool) (*OnboardingTask, error)
	DeleteEmployeeTask(ctx context.Context, employeeID, taskID uuid.UUID) error
}
