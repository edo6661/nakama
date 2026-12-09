package usecase

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	maxOnboardingTitleLen = 150
	maxOnboardingDescLen  = 1000
)

type OnboardingUsecase struct {
	repo         domain.OnboardingRepository
	employeeRepo domain.EmployeeRepository
	audit        domain.AuditService
}

var _ domain.OnboardingUsecase = (*OnboardingUsecase)(nil)

func NewOnboardingUsecase(
	repo domain.OnboardingRepository,
	employeeRepo domain.EmployeeRepository,
	audit domain.AuditService,
) *OnboardingUsecase {
	return &OnboardingUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		audit:        audit,
	}
}

func (u *OnboardingUsecase) ListMyTasks(ctx context.Context) ([]domain.OnboardingTask, error) {
	companyID, emp, err := u.resolveMyEmployee(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListByEmployee(ctx, companyID, emp.ID)
}

func (u *OnboardingUsecase) ToggleMyTask(ctx context.Context, taskID uuid.UUID, isDone bool) (*domain.OnboardingTask, error) {
	companyID, emp, err := u.resolveMyEmployee(ctx)
	if err != nil {
		return nil, err
	}
	if taskID == uuid.Nil {
		return nil, domain.ErrOnboardingTaskNotFound
	}

	updated, err := u.repo.UpdateDone(ctx, companyID, emp.ID, taskID, isDone)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "TOGGLE_ONBOARDING_TASK", "onboarding_tasks", updated.ID, map[string]any{
		"employee_id": emp.ID.String(),
		"title":       updated.Title,
		"is_done":     updated.IsDone,
	})

	return updated, nil
}

func (u *OnboardingUsecase) ListEmployeeTasks(ctx context.Context, employeeID uuid.UUID) ([]domain.OnboardingTask, error) {
	companyID, emp, err := u.resolveTargetEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	return u.repo.ListByEmployee(ctx, companyID, emp.ID)
}

func (u *OnboardingUsecase) CreateEmployeeTask(
	ctx context.Context,
	employeeID uuid.UUID,
	input domain.CreateOnboardingTaskInput,
) (*domain.OnboardingTask, error) {
	companyID, emp, err := u.resolveTargetEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	title := strings.TrimSpace(input.Title)
	if title == "" {
		fields["title"] = "required"
	} else if utf8.RuneCountInString(title) > maxOnboardingTitleLen {
		fields["title"] = fmt.Sprintf("must be at most %d characters", maxOnboardingTitleLen)
	}

	var desc *string
	if input.Description != nil {
		trimmed := strings.TrimSpace(*input.Description)
		if trimmed != "" {
			if utf8.RuneCountInString(trimmed) > maxOnboardingDescLen {
				fields["description"] = fmt.Sprintf("must be at most %d characters", maxOnboardingDescLen)
			} else {
				desc = &trimmed
			}
		}
	}

	sortOrder := 0
	if input.SortOrder != nil {
		if *input.SortOrder < 0 {
			fields["sort_order"] = "must be 0 or greater"
		} else {
			sortOrder = *input.SortOrder
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	created, err := u.repo.Create(ctx, &domain.OnboardingTask{
		CompanyID:   companyID,
		EmployeeID:  emp.ID,
		Title:       title,
		Description: desc,
		SortOrder:   sortOrder,
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_ONBOARDING_TASK", "onboarding_tasks", created.ID, map[string]any{
		"employee_id": emp.ID.String(),
		"title":       created.Title,
	})

	return created, nil
}

func (u *OnboardingUsecase) ToggleEmployeeTask(ctx context.Context, employeeID, taskID uuid.UUID, isDone bool) (*domain.OnboardingTask, error) {
	companyID, emp, err := u.resolveTargetEmployee(ctx, employeeID)
	if err != nil {
		return nil, err
	}
	if taskID == uuid.Nil {
		return nil, domain.ErrOnboardingTaskNotFound
	}

	updated, err := u.repo.UpdateDone(ctx, companyID, emp.ID, taskID, isDone)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "TOGGLE_ONBOARDING_TASK", "onboarding_tasks", updated.ID, map[string]any{
		"employee_id": emp.ID.String(),
		"title":       updated.Title,
		"is_done":     updated.IsDone,
	})

	return updated, nil
}

func (u *OnboardingUsecase) DeleteEmployeeTask(ctx context.Context, employeeID, taskID uuid.UUID) error {
	companyID, emp, err := u.resolveTargetEmployee(ctx, employeeID)
	if err != nil {
		return err
	}
	if taskID == uuid.Nil {
		return domain.ErrOnboardingTaskNotFound
	}

	if err := u.repo.Delete(ctx, companyID, emp.ID, taskID); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_ONBOARDING_TASK", "onboarding_tasks", taskID, map[string]any{
		"employee_id": emp.ID.String(),
	})

	return nil
}

func (u *OnboardingUsecase) resolveMyEmployee(ctx context.Context) (uuid.UUID, *domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims == nil || claims.UserID == uuid.Nil {
		return uuid.Nil, nil, domain.ErrUserNotFound
	}
	emp, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return uuid.Nil, nil, err
	}
	return companyID, emp, nil
}

func (u *OnboardingUsecase) resolveTargetEmployee(ctx context.Context, employeeID uuid.UUID) (uuid.UUID, *domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	if employeeID == uuid.Nil {
		return uuid.Nil, nil, domain.ErrEmployeeNotFound
	}
	emp, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false)
	if err != nil {
		return uuid.Nil, nil, err
	}
	return companyID, emp, nil
}

func (u *OnboardingUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}
