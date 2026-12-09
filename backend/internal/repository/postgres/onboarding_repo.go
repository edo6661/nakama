package postgres

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type OnboardingRepository struct {
	pool *pgxpool.Pool
}

var _ domain.OnboardingRepository = (*OnboardingRepository)(nil)

func NewOnboardingRepository(pool *pgxpool.Pool) *OnboardingRepository {
	return &OnboardingRepository{pool: pool}
}

func (r *OnboardingRepository) ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.OnboardingTask, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			id,
			company_id,
			employee_id,
			title,
			description,
			is_done,
			completed_at,
			sort_order,
			created_at
		FROM onboarding_tasks
		WHERE company_id = $1 AND employee_id = $2
		ORDER BY sort_order ASC, created_at ASC
	`, companyID, employeeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]domain.OnboardingTask, 0)
	for rows.Next() {
		var task domain.OnboardingTask
		if err := rows.Scan(
			&task.ID,
			&task.CompanyID,
			&task.EmployeeID,
			&task.Title,
			&task.Description,
			&task.IsDone,
			&task.CompletedAt,
			&task.SortOrder,
			&task.CreatedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, task)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return items, nil
}

func (r *OnboardingRepository) Create(ctx context.Context, task *domain.OnboardingTask) (*domain.OnboardingTask, error) {
	var created domain.OnboardingTask
	err := r.pool.QueryRow(ctx, `
		INSERT INTO onboarding_tasks (
			company_id,
			employee_id,
			title,
			description,
			sort_order
		)
		VALUES (
			$1,
			$2,
			$3,
			$4,
			CASE
				WHEN $5 > 0 THEN $5
				ELSE COALESCE((
					SELECT MAX(sort_order) FROM onboarding_tasks WHERE company_id = $1 AND employee_id = $2
				), 0) + 1
			END
		)
		RETURNING id, company_id, employee_id, title, description, is_done, completed_at, sort_order, created_at
	`,
		task.CompanyID,
		task.EmployeeID,
		task.Title,
		task.Description,
		task.SortOrder,
	).Scan(
		&created.ID,
		&created.CompanyID,
		&created.EmployeeID,
		&created.Title,
		&created.Description,
		&created.IsDone,
		&created.CompletedAt,
		&created.SortOrder,
		&created.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &created, nil
}

func (r *OnboardingRepository) UpdateDone(ctx context.Context, companyID, employeeID, taskID uuid.UUID, isDone bool) (*domain.OnboardingTask, error) {
	var updated domain.OnboardingTask
	err := r.pool.QueryRow(ctx, `
		UPDATE onboarding_tasks
		SET
			is_done = $4,
			completed_at = CASE WHEN $4 THEN NOW() ELSE NULL END
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
		RETURNING id, company_id, employee_id, title, description, is_done, completed_at, sort_order, created_at
	`, companyID, employeeID, taskID, isDone).Scan(
		&updated.ID,
		&updated.CompanyID,
		&updated.EmployeeID,
		&updated.Title,
		&updated.Description,
		&updated.IsDone,
		&updated.CompletedAt,
		&updated.SortOrder,
		&updated.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrOnboardingTaskNotFound
		}
		return nil, err
	}
	return &updated, nil
}

func (r *OnboardingRepository) Delete(ctx context.Context, companyID, employeeID, taskID uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `
		DELETE FROM onboarding_tasks
		WHERE company_id = $1 AND employee_id = $2 AND id = $3
	`, companyID, employeeID, taskID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrOnboardingTaskNotFound
	}
	return nil
}
