package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type VerificationRepository struct {
	pool *pgxpool.Pool
}

func NewVerificationRepository(pool *pgxpool.Pool) *VerificationRepository {
	return &VerificationRepository{pool: pool}
}

func (r *VerificationRepository) VerifyByCode(ctx context.Context, code string) (*domain.DocumentVerificationResult, error) {
	var (
		companyName   string
		recipientName string
		issuedAt      *time.Time
		periodMonth   int
		periodYear    int
	)

	err := r.pool.QueryRow(ctx, `
		SELECT
			c.name,
			e.full_name,
			COALESCE(pp.finalized_at, p.created_at),
			pp.period_month,
			pp.period_year
		FROM payslips p
		INNER JOIN payroll_periods pp
			ON pp.id = p.payroll_period_id AND pp.company_id = p.company_id
		INNER JOIN companies c
			ON c.id = p.company_id
		INNER JOIN employees e
			ON e.id = p.employee_id AND e.company_id = p.company_id
		WHERE p.verification_code = $1
		  AND pp.status = $2
		LIMIT 1
	`, code, domain.PayrollStatusFinalized).Scan(
		&companyName,
		&recipientName,
		&issuedAt,
		&periodMonth,
		&periodYear,
	)
	if err == nil {
		monthName := fmt.Sprintf("Month %d", periodMonth)
		if periodMonth >= 1 && periodMonth <= 12 {
			monthName = time.Month(periodMonth).String()
		}
		periodLabel := fmt.Sprintf("%s %d", monthName, periodYear)
		return &domain.DocumentVerificationResult{
			Valid:         true,
			DocumentType:  domain.DocumentTypePayslip,
			CompanyName:   companyName,
			RecipientName: recipientName,
			IssuedAt:      issuedAt,
			PeriodLabel:   &periodLabel,
		}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("verify payslip code: %w", err)
	}

	var positionTitle *string
	err = r.pool.QueryRow(ctx, `
		SELECT
			c.name,
			a.full_name,
			COALESCE(a.offered_at, a.updated_at),
			COALESCE(NULLIF(BTRIM(a.offered_position_title), ''), NULLIF(BTRIM(mr.job_title), ''), pos.name)
		FROM applicants a
		INNER JOIN companies c
			ON c.id = a.company_id
		LEFT JOIN manpower_requests mr
			ON mr.id = a.manpower_request_id AND mr.company_id = a.company_id
		LEFT JOIN positions pos
			ON pos.id = mr.position_id AND pos.company_id = a.company_id
		WHERE a.verification_code = $1
		LIMIT 1
	`, code).Scan(
		&companyName,
		&recipientName,
		&issuedAt,
		&positionTitle,
	)
	if err == nil {
		return &domain.DocumentVerificationResult{
			Valid:         true,
			DocumentType:  domain.DocumentTypeOfferingLetter,
			CompanyName:   companyName,
			RecipientName: recipientName,
			IssuedAt:      issuedAt,
			PositionTitle: positionTitle,
		}, nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, domain.ErrVerificationCodeNotFound
	}
	return nil, fmt.Errorf("verify offering letter code: %w", err)
}
