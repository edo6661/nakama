package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type OffboardingRepository struct {
	pool *pgxpool.Pool
}

var _ domain.OffboardingRepository = (*OffboardingRepository)(nil)

func NewOffboardingRepository(pool *pgxpool.Pool) *OffboardingRepository {
	return &OffboardingRepository{pool: pool}
}

const offboardingSelectColumns = `
	o.id,
	o.company_id,
	o.employee_id,
	e.full_name,
	e.nik,
	e.user_id,
	e.reports_to_id,
	COALESCE(d.name, ''),
	COALESCE(p.name, ''),
	o.resignation_date::text,
	o.last_working_day::text,
	o.reason,
	o.status,
	o.review_note,
	o.reviewed_by,
	rev.full_name,
	o.reviewed_at,
	o.clearance_items,
	o.completed_at,
	o.created_at,
	o.updated_at
`

const offboardingSelectFrom = `
	FROM offboarding_requests o
	INNER JOIN employees e ON e.id = o.employee_id AND e.company_id = o.company_id
	LEFT JOIN departments d ON d.id = e.department_id AND d.company_id = o.company_id
	LEFT JOIN positions p ON p.id = e.position_id AND p.company_id = o.company_id
	LEFT JOIN employees rev ON rev.id = o.reviewed_by AND rev.company_id = o.company_id
`

func (r *OffboardingRepository) Create(ctx context.Context, req *domain.OffboardingRequest) (*domain.OffboardingRequest, error) {
	itemsJSON, err := marshalClearanceItems(req.ClearanceItems)
	if err != nil {
		return nil, err
	}

	const query = `
		INSERT INTO offboarding_requests (
			company_id, employee_id, resignation_date, last_working_day, reason, status, clearance_items
		)
		VALUES ($1, $2, $3::date, $4::date, $5, $6, $7::jsonb)
		RETURNING id
	`

	var id uuid.UUID
	err = r.pool.QueryRow(ctx, query,
		req.CompanyID,
		req.EmployeeID,
		req.ResignationDate,
		req.LastWorkingDay,
		req.Reason,
		req.Status,
		string(itemsJSON),
	).Scan(&id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return nil, domain.ErrOffboardingActiveExists
		}
		return nil, fmt.Errorf("create offboarding request: %w", err)
	}

	return r.GetByID(ctx, req.CompanyID, id)
}

func (r *OffboardingRepository) GetByID(ctx context.Context, companyID, requestID uuid.UUID) (*domain.OffboardingRequest, error) {
	query := `SELECT ` + offboardingSelectColumns + offboardingSelectFrom + `
		WHERE o.company_id = $1 AND o.id = $2
		LIMIT 1
	`
	item, err := scanOffboardingRequest(r.pool.QueryRow(ctx, query, companyID, requestID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrOffboardingNotFound
		}
		return nil, fmt.Errorf("get offboarding request by id: %w", err)
	}
	return item, nil
}

func (r *OffboardingRepository) HasActiveRequest(ctx context.Context, companyID, employeeID uuid.UUID) (bool, error) {
	const query = `
		SELECT EXISTS(
			SELECT 1
			FROM offboarding_requests
			WHERE company_id = $1 AND employee_id = $2 AND status IN ('PENDING', 'APPROVED')
		)
	`
	var exists bool
	if err := r.pool.QueryRow(ctx, query, companyID, employeeID).Scan(&exists); err != nil {
		return false, fmt.Errorf("check active offboarding request: %w", err)
	}
	return exists, nil
}

func (r *OffboardingRepository) ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]domain.OffboardingRequest, error) {
	query := `SELECT ` + offboardingSelectColumns + offboardingSelectFrom + `
		WHERE o.company_id = $1 AND o.employee_id = $2
		ORDER BY o.created_at DESC
	`
	rows, err := r.pool.Query(ctx, query, companyID, employeeID)
	if err != nil {
		return nil, fmt.Errorf("list my offboarding requests: %w", err)
	}
	defer rows.Close()

	return collectOffboardingRequests(rows)
}

func (r *OffboardingRepository) ListQueue(
	ctx context.Context,
	companyID uuid.UUID,
	reviewerEmployeeID uuid.UUID,
	isHC bool,
	filter domain.OffboardingFilter,
) ([]domain.OffboardingRequest, error) {
	clauses := []string{"o.company_id = $1"}
	args := []any{companyID}

	if !isHC {
		args = append(args, reviewerEmployeeID)
		clauses = append(clauses, fmt.Sprintf("e.reports_to_id = $%d", len(args)))
	}

	if status := strings.TrimSpace(filter.Status); status != "" {
		args = append(args, status)
		clauses = append(clauses, fmt.Sprintf("o.status = $%d", len(args)))
	}

	query := `SELECT ` + offboardingSelectColumns + offboardingSelectFrom + `
		WHERE ` + strings.Join(clauses, " AND ") + `
		ORDER BY CASE WHEN o.status = 'PENDING' THEN 0 WHEN o.status = 'APPROVED' THEN 1 ELSE 2 END, o.created_at DESC
	`

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list offboarding queue: %w", err)
	}
	defer rows.Close()

	return collectOffboardingRequests(rows)
}

func (r *OffboardingRepository) UpdateReview(
	ctx context.Context,
	companyID uuid.UUID,
	requestID uuid.UUID,
	status string,
	reviewedBy *uuid.UUID,
	reviewNote *string,
) (*domain.OffboardingRequest, error) {
	const query = `
		UPDATE offboarding_requests
		SET status = $3,
			reviewed_by = $4,
			review_note = $5,
			reviewed_at = CASE WHEN $6 THEN NOW() ELSE reviewed_at END,
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
	`
	setReviewedAt := status == domain.OffboardingStatusApproved || status == domain.OffboardingStatusRejected
	tag, err := r.pool.Exec(ctx, query, companyID, requestID, status, reviewedBy, reviewNote, setReviewedAt)
	if err != nil {
		return nil, fmt.Errorf("update offboarding review: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrOffboardingNotFound
	}
	return r.GetByID(ctx, companyID, requestID)
}

func (r *OffboardingRepository) UpdateClearance(
	ctx context.Context,
	companyID uuid.UUID,
	requestID uuid.UUID,
	items []domain.ClearanceItem,
) (*domain.OffboardingRequest, error) {
	itemsJSON, err := marshalClearanceItems(items)
	if err != nil {
		return nil, err
	}

	const query = `
		UPDATE offboarding_requests
		SET clearance_items = $3::jsonb,
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
	`
	tag, err := r.pool.Exec(ctx, query, companyID, requestID, string(itemsJSON))
	if err != nil {
		return nil, fmt.Errorf("update offboarding clearance: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrOffboardingNotFound
	}
	return r.GetByID(ctx, companyID, requestID)
}

func (r *OffboardingRepository) CompleteTx(ctx context.Context, companyID, requestID uuid.UUID) (*domain.OffboardingRequest, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin complete offboarding tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var employeeID uuid.UUID
	var status string
	err = tx.QueryRow(ctx, `
		SELECT employee_id, status
		FROM offboarding_requests
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, requestID).Scan(&employeeID, &status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrOffboardingNotFound
		}
		return nil, fmt.Errorf("lock offboarding request: %w", err)
	}

	if status != domain.OffboardingStatusApproved {
		return nil, domain.ErrOffboardingNotApproved
	}

	if _, err := tx.Exec(ctx, `
		UPDATE offboarding_requests
		SET status = $3,
			completed_at = NOW(),
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
	`, companyID, requestID, domain.OffboardingStatusCompleted); err != nil {
		return nil, fmt.Errorf("mark offboarding completed: %w", err)
	}

	var userID uuid.UUID
	err = tx.QueryRow(ctx, `
		UPDATE employees
		SET status = $3,
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
		RETURNING user_id
	`, companyID, employeeID, domain.EmployeeStatusResigned).Scan(&userID)
	if err != nil {
		return nil, fmt.Errorf("deactivate offboarded employee: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE refresh_tokens
		SET revoked = TRUE
		WHERE user_id = $1 AND revoked = FALSE
	`, userID); err != nil {
		return nil, fmt.Errorf("revoke user refresh tokens: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit complete offboarding tx: %w", err)
	}

	return r.GetByID(ctx, companyID, requestID)
}

func marshalClearanceItems(items []domain.ClearanceItem) ([]byte, error) {
	if items == nil {
		items = []domain.ClearanceItem{}
	}
	raw, err := json.Marshal(items)
	if err != nil {
		return nil, fmt.Errorf("marshal clearance items: %w", err)
	}
	return raw, nil
}

func scanOffboardingRequest(row pgx.Row) (*domain.OffboardingRequest, error) {
	var item domain.OffboardingRequest
	var rawClearance []byte
	err := row.Scan(
		&item.ID,
		&item.CompanyID,
		&item.EmployeeID,
		&item.EmployeeName,
		&item.EmployeeNIK,
		&item.EmployeeUserID,
		&item.EmployeeReportsToID,
		&item.DepartmentName,
		&item.PositionName,
		&item.ResignationDate,
		&item.LastWorkingDay,
		&item.Reason,
		&item.Status,
		&item.ReviewNote,
		&item.ReviewedBy,
		&item.ReviewerName,
		&item.ReviewedAt,
		&rawClearance,
		&item.CompletedAt,
		&item.CreatedAt,
		&item.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}

	if len(rawClearance) > 0 {
		if err := json.Unmarshal(rawClearance, &item.ClearanceItems); err != nil {
			return nil, fmt.Errorf("unmarshal clearance items: %w", err)
		}
	}
	if item.ClearanceItems == nil {
		item.ClearanceItems = []domain.ClearanceItem{}
	}
	return &item, nil
}

func collectOffboardingRequests(rows pgx.Rows) ([]domain.OffboardingRequest, error) {
	items := make([]domain.OffboardingRequest, 0)
	for rows.Next() {
		item, err := scanOffboardingRequest(rows)
		if err != nil {
			return nil, fmt.Errorf("scan offboarding request: %w", err)
		}
		items = append(items, *item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate offboarding requests: %w", err)
	}
	return items, nil
}
