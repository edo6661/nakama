package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type RecruitmentRepository struct {
	pool *pgxpool.Pool
}

var _ domain.RecruitmentRepository = (*RecruitmentRepository)(nil)

func NewRecruitmentRepository(pool *pgxpool.Pool) *RecruitmentRepository {
	return &RecruitmentRepository{pool: pool}
}

func (r *RecruitmentRepository) GetCompanyByCode(ctx context.Context, code string) (*domain.Company, error) {
	const query = `
		SELECT id, name, code, logo_url, address, tax_id, signatory_name, signatory_title, brand_color, created_at, updated_at
		FROM companies
		WHERE LOWER(code) = LOWER($1)
		LIMIT 1
	`

	var c domain.Company
	if err := r.pool.QueryRow(ctx, query, strings.TrimSpace(code)).Scan(
		&c.ID,
		&c.Name,
		&c.Code,
		&c.LogoURL,
		&c.Address,
		&c.TaxID,
		&c.SignatoryName,
		&c.SignatoryTitle,
		&c.BrandColor,
		&c.CreatedAt,
		&c.UpdatedAt,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCompanyNotFound
		}
		return nil, fmt.Errorf("get company by code: %w", err)
	}
	return &c, nil
}

func (r *RecruitmentRepository) GetManpowerApprovalPolicy(ctx context.Context, companyID uuid.UUID) (string, error) {
	if companyID == uuid.Nil {
		return "", domain.ErrTenantContextRequired
	}

	var policy string
	err := r.pool.QueryRow(ctx, `
		SELECT COALESCE(manpower_approval_policy, 'DIRECT_MANAGER')
		FROM company_settings
		WHERE company_id = $1
		LIMIT 1
	`, companyID).Scan(&policy)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ManpowerPolicyDirectManager, nil
		}
		return "", fmt.Errorf("get manpower approval policy: %w", err)
	}
	return policy, nil
}

func (r *RecruitmentRepository) PositionExistsInCompany(ctx context.Context, companyID, positionID uuid.UUID) (bool, error) {
	if companyID == uuid.Nil {
		return false, domain.ErrTenantContextRequired
	}

	var exists bool
	if err := r.pool.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM positions WHERE company_id = $1 AND id = $2)
	`, companyID, positionID).Scan(&exists); err != nil {
		return false, fmt.Errorf("check position exists: %w", err)
	}
	return exists, nil
}

const manpowerRequestSelectBase = `
	SELECT
		mr.id,
		mr.company_id,
		mr.requested_by,
		req_emp.full_name,
		req_emp.reports_to_id,
		mgr_emp.full_name,
		mr.position_id,
		p.name,
		p.department_id,
		d.name,
		mr.headcount,
		mr.reason,
		mr.job_title,
		mr.job_description,
		mr.is_published,
		mr.status,
		mr.approved_by,
		app_emp.full_name,
		mr.action_at,
		mr.review_note,
		COALESCE((SELECT COUNT(*) FROM applicants a WHERE a.company_id = mr.company_id AND a.manpower_request_id = mr.id), 0) AS applicant_count,
		COALESCE((SELECT COUNT(*) FROM applicants a WHERE a.company_id = mr.company_id AND a.manpower_request_id = mr.id AND a.stage = 'HIRED'), 0) AS hired_count,
		mr.created_at
	FROM manpower_requests mr
	INNER JOIN employees req_emp ON req_emp.id = mr.requested_by AND req_emp.company_id = mr.company_id
	INNER JOIN positions p ON p.id = mr.position_id AND p.company_id = mr.company_id
	INNER JOIN departments d ON d.id = p.department_id AND d.company_id = mr.company_id
	LEFT JOIN employees mgr_emp ON mgr_emp.id = req_emp.reports_to_id AND mgr_emp.company_id = mr.company_id
	LEFT JOIN employees app_emp ON app_emp.id = mr.approved_by AND app_emp.company_id = mr.company_id
`

func (r *RecruitmentRepository) ListManpowerRequests(
	ctx context.Context,
	companyID uuid.UUID,
	filter domain.ManpowerRequestFilter,
) ([]domain.ManpowerRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	conditions := []string{"mr.company_id = $1"}
	args := []any{companyID}
	if status := strings.ToUpper(strings.TrimSpace(filter.Status)); status != "" {
		args = append(args, status)
		conditions = append(conditions, fmt.Sprintf("mr.status = $%d", len(args)))
	}

	query := manpowerRequestSelectBase +
		" WHERE " + strings.Join(conditions, " AND ") +
		" ORDER BY mr.created_at DESC"

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list manpower requests: %w", err)
	}
	defer rows.Close()

	return scanManpowerRequests(rows)
}

func (r *RecruitmentRepository) GetManpowerRequestByID(
	ctx context.Context,
	companyID, requestID uuid.UUID,
) (*domain.ManpowerRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	query := manpowerRequestSelectBase + " WHERE mr.company_id = $1 AND mr.id = $2 LIMIT 1"
	rows, err := r.pool.Query(ctx, query, companyID, requestID)
	if err != nil {
		return nil, fmt.Errorf("get manpower request: %w", err)
	}
	defer rows.Close()

	items, err := scanManpowerRequests(rows)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, domain.ErrManpowerRequestNotFound
	}
	return &items[0], nil
}

func (r *RecruitmentRepository) CreateManpowerRequest(
	ctx context.Context,
	req *domain.ManpowerRequest,
) (*domain.ManpowerRequest, error) {
	if req.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var id uuid.UUID
	err := r.pool.QueryRow(ctx, `
		INSERT INTO manpower_requests (
			company_id, requested_by, position_id, headcount, reason,
			job_title, job_description, is_published, status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)
		RETURNING id
	`,
		req.CompanyID,
		req.RequestedBy,
		req.PositionID,
		req.Headcount,
		req.Reason,
		req.JobTitle,
		req.JobDescription,
		domain.ManpowerStatusPending,
	).Scan(&id)
	if err != nil {
		if mapped := mapRecruitmentPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create manpower request: %w", err)
	}

	return r.GetManpowerRequestByID(ctx, req.CompanyID, id)
}

func (r *RecruitmentRepository) ReviewManpowerRequest(
	ctx context.Context,
	companyID, requestID, approverEmployeeID uuid.UUID,
	status string,
	reviewNote *string,
) (*domain.ManpowerRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var approvedBy *uuid.UUID
	if approverEmployeeID != uuid.Nil {
		id := approverEmployeeID
		approvedBy = &id
	}

	// note is only kept for rejections
	var note *string
	if status == domain.ManpowerStatusRejected {
		note = reviewNote
	}

	var updatedID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		UPDATE manpower_requests
		SET status = $1, approved_by = $2, review_note = $5, action_at = NOW()
		WHERE company_id = $3 AND id = $4 AND status = 'PENDING'
		RETURNING id
	`, status, approvedBy, companyID, requestID, note).Scan(&updatedID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			var exists bool
			if checkErr := r.pool.QueryRow(ctx, `
				SELECT EXISTS (SELECT 1 FROM manpower_requests WHERE company_id = $1 AND id = $2)
			`, companyID, requestID).Scan(&exists); checkErr != nil {
				return nil, fmt.Errorf("check manpower request existence: %w", checkErr)
			}
			if !exists {
				return nil, domain.ErrManpowerRequestNotFound
			}
			return nil, domain.ErrManpowerAlreadyReviewed
		}
		return nil, fmt.Errorf("review manpower request: %w", err)
	}

	return r.GetManpowerRequestByID(ctx, companyID, updatedID)
}

func (r *RecruitmentRepository) UpdateManpowerPublish(
	ctx context.Context,
	companyID, requestID uuid.UUID,
	isPublished bool,
	jobTitle, jobDescription *string,
) (*domain.ManpowerRequest, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var updatedID uuid.UUID
	err := r.pool.QueryRow(ctx, `
		UPDATE manpower_requests
		SET
			is_published = $3,
			job_title = COALESCE($4, job_title),
			job_description = COALESCE($5, job_description)
		WHERE company_id = $1 AND id = $2 AND status = 'APPROVED'
		RETURNING id
	`, companyID, requestID, isPublished, jobTitle, jobDescription).Scan(&updatedID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			var exists bool
			if checkErr := r.pool.QueryRow(ctx, `
				SELECT EXISTS (SELECT 1 FROM manpower_requests WHERE company_id = $1 AND id = $2)
			`, companyID, requestID).Scan(&exists); checkErr != nil {
				return nil, fmt.Errorf("check manpower request existence: %w", checkErr)
			}
			if !exists {
				return nil, domain.ErrManpowerRequestNotFound
			}
			return nil, domain.ErrManpowerNotApproved
		}
		return nil, fmt.Errorf("update manpower publish state: %w", err)
	}

	return r.GetManpowerRequestByID(ctx, companyID, updatedID)
}

const publicVacancySelectBase = `
	SELECT
		mr.id,
		mr.position_id,
		p.name,
		d.name,
		COALESCE(NULLIF(BTRIM(mr.job_title), ''), p.name) AS job_title,
		mr.job_description,
		mr.headcount,
		COALESCE((SELECT COUNT(*) FROM applicants a WHERE a.company_id = mr.company_id AND a.manpower_request_id = mr.id), 0) AS applicant_count,
		COALESCE((SELECT COUNT(*) FROM applicants a WHERE a.company_id = mr.company_id AND a.manpower_request_id = mr.id AND a.stage = 'HIRED'), 0) AS hired_count,
		mr.created_at
	FROM manpower_requests mr
	INNER JOIN positions p ON p.id = mr.position_id AND p.company_id = mr.company_id
	INNER JOIN departments d ON d.id = p.department_id AND d.company_id = mr.company_id
	WHERE mr.company_id = $1
	  AND mr.status = 'APPROVED'
	  AND mr.is_published = TRUE
`

func (r *RecruitmentRepository) ListPublicVacancies(ctx context.Context, companyID uuid.UUID) ([]domain.PublicVacancy, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, publicVacancySelectBase+" ORDER BY mr.created_at DESC", companyID)
	if err != nil {
		return nil, fmt.Errorf("list public vacancies: %w", err)
	}
	defer rows.Close()

	return scanPublicVacancies(rows)
}

func (r *RecruitmentRepository) GetPublishedVacancyByID(ctx context.Context, companyID, requestID uuid.UUID) (*domain.PublicVacancy, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	rows, err := r.pool.Query(ctx, publicVacancySelectBase+" AND mr.id = $2 LIMIT 1", companyID, requestID)
	if err != nil {
		return nil, fmt.Errorf("get published vacancy: %w", err)
	}
	defer rows.Close()

	items, err := scanPublicVacancies(rows)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, domain.ErrVacancyNotAvailable
	}
	return &items[0], nil
}

const applicantSelectBase = `
	SELECT
		a.id,
		a.company_id,
		a.manpower_request_id,
		COALESCE(NULLIF(BTRIM(mr.job_title), ''), p.name) AS job_title,
		p.name AS position_name,
		a.full_name,
		a.email,
		a.phone,
		a.resume_url,
		a.stage,
		a.notes,
		a.offering_letter_url,
		a.verification_code,
		a.offered_position_title,
		a.offered_basic_salary::float8,
		a.offered_fixed_allowance::float8,
		TO_CHAR(a.offered_start_date, 'YYYY-MM-DD'),
		TO_CHAR(a.offering_confirmation_deadline, 'YYYY-MM-DD'),
		a.offering_notes,
		a.offered_at,
		a.headline,
		a.location,
		a.linkedin_url,
		a.github_url,
		a.portfolio_url,
		a.years_experience::float8,
		a.skills,
		a.summary,
		a.education,
		a.experience,
		a.profile_source,
		a.converted_employee_id,
		a.converted_at,
		a.created_at,
		a.updated_at
	FROM applicants a
	LEFT JOIN manpower_requests mr ON mr.id = a.manpower_request_id AND mr.company_id = a.company_id
	LEFT JOIN positions p ON p.id = mr.position_id AND p.company_id = a.company_id
`

func (r *RecruitmentRepository) ListApplicants(
	ctx context.Context,
	companyID uuid.UUID,
	filter domain.ApplicantFilter,
) (*domain.ApplicantListResult, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	baseConditions := []string{"a.company_id = $1"}
	baseArgs := []any{companyID}

	if filter.ManpowerRequestID != nil && *filter.ManpowerRequestID != uuid.Nil {
		baseArgs = append(baseArgs, *filter.ManpowerRequestID)
		baseConditions = append(baseConditions, fmt.Sprintf("a.manpower_request_id = $%d", len(baseArgs)))
	}
	if stage := strings.ToUpper(strings.TrimSpace(filter.Stage)); stage != "" {
		baseArgs = append(baseArgs, stage)
		baseConditions = append(baseConditions, fmt.Sprintf("a.stage = $%d", len(baseArgs)))
	}
	if search := strings.TrimSpace(filter.Search); search != "" {
		baseArgs = append(baseArgs, "%"+search+"%")
		baseConditions = append(baseConditions, fmt.Sprintf("(a.full_name ILIKE $%d OR a.email ILIKE $%d OR a.phone ILIKE $%d)", len(baseArgs), len(baseArgs), len(baseArgs)))
	}

	listConditions := append([]string(nil), baseConditions...)
	listArgs := append([]any(nil), baseArgs...)

	showAll := filter.Converted == domain.ApplicantConvertedAll || strings.TrimSpace(filter.Search) != ""
	var hiddenCount int
	if !showAll {
		countArgs := append([]any(nil), baseArgs...)
		countArgs = append(countArgs, domain.OnboardedGraceDays)
		cutoffExpr := fmt.Sprintf("a.converted_employee_id IS NOT NULL AND a.converted_at IS NOT NULL AND a.converted_at < NOW() - make_interval(days => $%d)", len(countArgs))
		countQuery := "SELECT COUNT(*) FROM applicants a WHERE " + strings.Join(append(append([]string(nil), baseConditions...), cutoffExpr), " AND ")
		if err := r.pool.QueryRow(ctx, countQuery, countArgs...).Scan(&hiddenCount); err != nil {
			return nil, fmt.Errorf("count hidden onboarded applicants: %w", err)
		}

		listArgs = append(listArgs, domain.OnboardedGraceDays)
		listConditions = append(listConditions, fmt.Sprintf("NOT (a.converted_employee_id IS NOT NULL AND a.converted_at IS NOT NULL AND a.converted_at < NOW() - make_interval(days => $%d))", len(listArgs)))
	}

	query := applicantSelectBase +
		" WHERE " + strings.Join(listConditions, " AND ") +
		" ORDER BY a.created_at DESC"

	rows, err := r.pool.Query(ctx, query, listArgs...)
	if err != nil {
		return nil, fmt.Errorf("list applicants: %w", err)
	}
	defer rows.Close()

	items, err := scanApplicants(rows)
	if err != nil {
		return nil, err
	}
	return &domain.ApplicantListResult{
		Items:                items,
		HiddenOnboardedCount: hiddenCount,
	}, nil
}

func (r *RecruitmentRepository) GetApplicantByID(ctx context.Context, companyID, applicantID uuid.UUID) (*domain.Applicant, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	query := applicantSelectBase + " WHERE a.company_id = $1 AND a.id = $2 LIMIT 1"
	rows, err := r.pool.Query(ctx, query, companyID, applicantID)
	if err != nil {
		return nil, fmt.Errorf("get applicant: %w", err)
	}
	defer rows.Close()

	items, err := scanApplicants(rows)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, domain.ErrApplicantNotFound
	}
	return &items[0], nil
}

func (r *RecruitmentRepository) CreateApplicant(ctx context.Context, applicant *domain.Applicant) (*domain.Applicant, error) {
	if applicant.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var (
		headline        *string
		location        *string
		linkedInURL     *string
		gitHubURL       *string
		portfolioURL    *string
		yearsExperience *float64
		skills          []string
		summary         *string
		educationJSON   []byte
		experienceJSON  []byte
		profileSource   *string
	)
	if p := applicant.Profile; p != nil {
		headline = p.Headline
		location = p.Location
		linkedInURL = p.LinkedInURL
		gitHubURL = p.GitHubURL
		portfolioURL = p.PortfolioURL
		yearsExperience = p.YearsExperience
		if len(p.Skills) > 0 {
			skills = p.Skills
		}
		summary = p.Summary
		if len(p.Education) > 0 {
			encoded, err := json.Marshal(p.Education)
			if err != nil {
				return nil, fmt.Errorf("encode applicant education: %w", err)
			}
			educationJSON = encoded
		}
		if len(p.Experience) > 0 {
			encoded, err := json.Marshal(p.Experience)
			if err != nil {
				return nil, fmt.Errorf("encode applicant experience: %w", err)
			}
			experienceJSON = encoded
		}
		profileSource = p.Source
	}

	var id uuid.UUID
	err := r.pool.QueryRow(ctx, `
		INSERT INTO applicants (
			company_id, manpower_request_id, full_name, email, phone, resume_url, stage, notes,
			headline, location, linkedin_url, github_url, portfolio_url, years_experience,
			skills, summary, education, experience, profile_source
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::jsonb, $18::jsonb, $19)
		RETURNING id
	`,
		applicant.CompanyID,
		applicant.ManpowerRequestID,
		applicant.FullName,
		applicant.Email,
		applicant.Phone,
		applicant.ResumeURL,
		domain.StageApplied,
		applicant.Notes,
		headline,
		location,
		linkedInURL,
		gitHubURL,
		portfolioURL,
		yearsExperience,
		skills,
		summary,
		educationJSON,
		experienceJSON,
		profileSource,
	).Scan(&id)
	if err != nil {
		if mapped := mapRecruitmentPgError(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("create applicant: %w", err)
	}

	return r.GetApplicantByID(ctx, applicant.CompanyID, id)
}

func (r *RecruitmentRepository) UpdateApplicantStage(
	ctx context.Context,
	companyID, applicantID uuid.UUID,
	stage string,
	notes *string,
) (*domain.Applicant, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var id uuid.UUID
	err := r.pool.QueryRow(ctx, `
		UPDATE applicants
		SET
			stage = $3,
			notes = COALESCE($4, notes),
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
		RETURNING id
	`, companyID, applicantID, stage, notes).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrApplicantNotFound
		}
		return nil, fmt.Errorf("update applicant stage: %w", err)
	}

	return r.GetApplicantByID(ctx, companyID, id)
}

func (r *RecruitmentRepository) SaveOfferingLetter(
	ctx context.Context,
	companyID, applicantID uuid.UUID,
	input domain.SaveOfferingLetterInput,
) (*domain.Applicant, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	var id uuid.UUID
	err := r.pool.QueryRow(ctx, `
		UPDATE applicants
		SET
			offering_letter_url = $3,
			verification_code = $12,
			offered_position_title = $4,
			offered_basic_salary = $5,
			offered_fixed_allowance = $6,
			offered_start_date = $7::date,
			offering_confirmation_deadline = $8::date,
			offering_notes = $9,
			offered_at = $10,
			stage = CASE
				WHEN $11::boolean AND stage IN ('APPLIED', 'SCREENING', 'INTERVIEW') THEN 'OFFERING'
				ELSE stage
			END,
			updated_at = NOW()
		WHERE company_id = $1 AND id = $2
		RETURNING id
	`,
		companyID,
		applicantID,
		input.OfferingKey,
		input.PositionTitle,
		input.BasicSalary,
		input.FixedAllowance,
		input.StartDate,
		input.ConfirmationDeadline,
		input.Notes,
		input.GeneratedAt,
		input.PromoteToOffering,
		input.VerificationCode,
	).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrApplicantNotFound
		}
		return nil, fmt.Errorf("save applicant offering letter: %w", err)
	}

	return r.GetApplicantByID(ctx, companyID, id)
}

func (r *RecruitmentRepository) ConvertApplicantToEmployeeTx(
	ctx context.Context,
	companyID, applicantID uuid.UUID,
	input domain.ConvertToEmployeeInput,
	passwordHash string,
	periodYear int,
) (*domain.Applicant, uuid.UUID, bool, error) {
	if companyID == uuid.Nil {
		return nil, uuid.Nil, false, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, uuid.Nil, false, fmt.Errorf("begin convert applicant tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var fullName, email, phone, stage string
	var convertedEmpID *uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT full_name, email, phone, stage, converted_employee_id
		FROM applicants
		WHERE company_id = $1 AND id = $2
		FOR UPDATE
	`, companyID, applicantID).Scan(&fullName, &email, &phone, &stage, &convertedEmpID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, uuid.Nil, false, domain.ErrApplicantNotFound
		}
		return nil, uuid.Nil, false, fmt.Errorf("lock applicant for conversion: %w", err)
	}

	if convertedEmpID != nil && *convertedEmpID != uuid.Nil {
		return nil, uuid.Nil, false, domain.ErrApplicantAlreadyConverted
	}
	if stage != domain.StageHired {
		return nil, uuid.Nil, false, domain.ErrApplicantNotHired
	}

	targetEmail := email
	if strings.TrimSpace(input.Email) != "" {
		targetEmail = input.Email
	}
	normalizedEmail := strings.TrimSpace(strings.ToLower(targetEmail))
	var userID uuid.UUID
	var accountCreated bool

	err = tx.QueryRow(ctx, `
		SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1
	`, normalizedEmail).Scan(&userID)
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			return nil, uuid.Nil, false, fmt.Errorf("lookup user by applicant email: %w", err)
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO users (email, password_hash, is_super_admin)
			VALUES ($1, $2, FALSE)
			RETURNING id
		`, normalizedEmail, passwordHash).Scan(&userID); err != nil {
			if mapped := mapRecruitmentPgError(err); mapped != nil {
				return nil, uuid.Nil, false, mapped
			}
			return nil, uuid.Nil, false, fmt.Errorf("create user account for onboarded applicant: %w", err)
		}
		accountCreated = true
	} else {
		var alreadyEmployee bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM employees WHERE user_id = $1
			)
		`, userID).Scan(&alreadyEmployee); err != nil {
			return nil, uuid.Nil, false, fmt.Errorf("check existing employee profile: %w", err)
		}
		if alreadyEmployee {
			return nil, uuid.Nil, false, domain.ErrEmployeeUserConflict
		}
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO user_companies (user_id, company_id, role)
		VALUES ($1, $2, $3)
		ON CONFLICT (user_id, company_id, role) DO NOTHING
	`, userID, companyID, domain.RoleEmployee); err != nil {
		return nil, uuid.Nil, false, fmt.Errorf("assign KARYAWAN role to company: %w", err)
	}

	var newEmployeeID uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO employees (
			company_id, user_id, nik, full_name, phone, join_date,
			employment_status, reports_to_id, branch_id, department_id, position_id, shift_id, status
		)
		VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12, $13)
		RETURNING id
	`,
		companyID,
		userID,
		input.NIK,
		fullName,
		&phone,
		input.JoinDate,
		input.EmploymentStatus,
		input.ReportsToID,
		input.BranchID,
		input.DepartmentID,
		input.PositionID,
		input.ShiftID,
		domain.EmployeeStatusActive,
	).Scan(&newEmployeeID)
	if err != nil {
		if mapped := mapRecruitmentPgError(err); mapped != nil {
			return nil, uuid.Nil, false, mapped
		}
		return nil, uuid.Nil, false, fmt.Errorf("insert converted employee: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO employee_bank_tax (company_id, employee_id, ptkp_status)
		VALUES ($1, $2, $3)
	`, companyID, newEmployeeID, input.PtkpStatus); err != nil {
		return nil, uuid.Nil, false, fmt.Errorf("insert converted employee bank tax: %w", err)
	}

	var basicSalary, fixedAllowance float64
	if input.BasicSalary != nil {
		basicSalary = *input.BasicSalary
	}
	if input.FixedAllowance != nil {
		fixedAllowance = *input.FixedAllowance
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO employee_salaries (company_id, employee_id, basic_salary, fixed_allowance)
		VALUES ($1, $2, $3, $4)
	`, companyID, newEmployeeID, basicSalary, fixedAllowance); err != nil {
		return nil, uuid.Nil, false, fmt.Errorf("insert converted employee salary: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO leave_balances (company_id, employee_id, leave_type_id, period_year, balance, used)
		SELECT $1, $2, lt.id, $3, lt.default_quota, 0
		FROM leave_types lt
		WHERE lt.company_id = $1
		ON CONFLICT (employee_id, leave_type_id, period_year) DO NOTHING
	`, companyID, newEmployeeID, periodYear); err != nil {
		return nil, uuid.Nil, false, fmt.Errorf("initialize leave balances for onboarded employee: %w", err)
	}

	// seed default day-one onboarding tasks inside the same conversion transaction
	for _, tmpl := range domain.DefaultOnboardingTaskTemplates() {
		if _, err := tx.Exec(ctx, `
			INSERT INTO onboarding_tasks (company_id, employee_id, title, description, sort_order)
			VALUES ($1, $2, $3, $4, $5)
		`, companyID, newEmployeeID, tmpl.Title, tmpl.Description, tmpl.SortOrder); err != nil {
			return nil, uuid.Nil, false, fmt.Errorf("seed onboarding tasks for onboarded employee: %w", err)
		}
	}

	if _, err := tx.Exec(ctx, `
		UPDATE applicants
		SET converted_employee_id = $3, converted_at = NOW(), updated_at = NOW()
		WHERE company_id = $1 AND id = $2
	`, companyID, applicantID, newEmployeeID); err != nil {
		return nil, uuid.Nil, false, fmt.Errorf("mark applicant converted: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, uuid.Nil, false, fmt.Errorf("commit convert applicant tx: %w", err)
	}

	updatedApplicant, err := r.GetApplicantByID(ctx, companyID, applicantID)
	if err != nil {
		return nil, uuid.Nil, false, err
	}
	return updatedApplicant, newEmployeeID, accountCreated, nil
}

func scanManpowerRequests(rows pgx.Rows) ([]domain.ManpowerRequest, error) {
	items := make([]domain.ManpowerRequest, 0)
	for rows.Next() {
		var m domain.ManpowerRequest
		if err := rows.Scan(
			&m.ID,
			&m.CompanyID,
			&m.RequestedBy,
			&m.RequestedByName,
			&m.RequesterManagerID,
			&m.RequesterManagerName,
			&m.PositionID,
			&m.PositionName,
			&m.DepartmentID,
			&m.DepartmentName,
			&m.Headcount,
			&m.Reason,
			&m.JobTitle,
			&m.JobDescription,
			&m.IsPublished,
			&m.Status,
			&m.ApprovedBy,
			&m.ApprovedByName,
			&m.ActionAt,
			&m.ReviewNote,
			&m.ApplicantCount,
			&m.HiredCount,
			&m.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan manpower request: %w", err)
		}
		items = append(items, m)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate manpower requests: %w", err)
	}
	return items, nil
}

func scanPublicVacancies(rows pgx.Rows) ([]domain.PublicVacancy, error) {
	items := make([]domain.PublicVacancy, 0)
	for rows.Next() {
		var v domain.PublicVacancy
		if err := rows.Scan(
			&v.ID,
			&v.PositionID,
			&v.PositionName,
			&v.DepartmentName,
			&v.JobTitle,
			&v.JobDescription,
			&v.Headcount,
			&v.ApplicantCount,
			&v.HiredCount,
			&v.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan public vacancy: %w", err)
		}
		v.RemainingQuota = max(v.Headcount-v.HiredCount, 0)
		items = append(items, v)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate public vacancies: %w", err)
	}
	return items, nil
}

func scanApplicants(rows pgx.Rows) ([]domain.Applicant, error) {
	items := make([]domain.Applicant, 0)
	for rows.Next() {
		var a domain.Applicant
		var (
			offeredPositionTitle         *string
			offeredBasicSalary           *float64
			offeredFixedAllowance        *float64
			offeredStartDate             *string
			offeringConfirmationDeadline *string
			offeringNotes                *string
			offeredAt                    *time.Time
			headline                     *string
			location                     *string
			linkedInURL                  *string
			gitHubURL                    *string
			portfolioURL                 *string
			yearsExperience              *float64
			skills                       []string
			summary                      *string
			rawEducation                 []byte
			rawExperience                []byte
			profileSource                *string
		)
		if err := rows.Scan(
			&a.ID,
			&a.CompanyID,
			&a.ManpowerRequestID,
			&a.JobTitle,
			&a.PositionName,
			&a.FullName,
			&a.Email,
			&a.Phone,
			&a.ResumeURL,
			&a.Stage,
			&a.Notes,
			&a.OfferingLetterURL,
			&a.VerificationCode,
			&offeredPositionTitle,
			&offeredBasicSalary,
			&offeredFixedAllowance,
			&offeredStartDate,
			&offeringConfirmationDeadline,
			&offeringNotes,
			&offeredAt,
			&headline,
			&location,
			&linkedInURL,
			&gitHubURL,
			&portfolioURL,
			&yearsExperience,
			&skills,
			&summary,
			&rawEducation,
			&rawExperience,
			&profileSource,
			&a.ConvertedEmployeeID,
			&a.ConvertedAt,
			&a.CreatedAt,
			&a.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan applicant: %w", err)
		}
		education := make([]domain.CVEducationItem, 0)
		if len(rawEducation) > 0 {
			if err := json.Unmarshal(rawEducation, &education); err != nil {
				return nil, fmt.Errorf("decode applicant education: %w", err)
			}
		}
		experience := make([]domain.CVExperienceItem, 0)
		if len(rawExperience) > 0 {
			if err := json.Unmarshal(rawExperience, &experience); err != nil {
				return nil, fmt.Errorf("decode applicant experience: %w", err)
			}
		}
		if skills == nil {
			skills = make([]string, 0)
		}
		if profileSource != nil || headline != nil || location != nil || linkedInURL != nil ||
			gitHubURL != nil || portfolioURL != nil || yearsExperience != nil || summary != nil ||
			len(skills) > 0 || len(education) > 0 || len(experience) > 0 {
			a.Profile = &domain.ApplicantProfile{
				Headline:        headline,
				Location:        location,
				LinkedInURL:     linkedInURL,
				GitHubURL:       gitHubURL,
				PortfolioURL:    portfolioURL,
				YearsExperience: yearsExperience,
				Skills:          skills,
				Education:       education,
				Experience:      experience,
				Summary:         summary,
				Source:          profileSource,
			}
		}
		if offeredAt != nil && offeredPositionTitle != nil && offeredBasicSalary != nil && offeredStartDate != nil {
			fixedAllowance := 0.0
			if offeredFixedAllowance != nil {
				fixedAllowance = *offeredFixedAllowance
			}
			confirmationDeadline := ""
			if offeringConfirmationDeadline != nil {
				confirmationDeadline = *offeringConfirmationDeadline
			}
			a.Offer = &domain.ApplicantOffer{
				PositionTitle:        *offeredPositionTitle,
				BasicSalary:          *offeredBasicSalary,
				FixedAllowance:       fixedAllowance,
				StartDate:            *offeredStartDate,
				ConfirmationDeadline: confirmationDeadline,
				Notes:                offeringNotes,
				GeneratedAt:          *offeredAt,
			}
		}
		items = append(items, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate applicants: %w", err)
	}
	return items, nil
}

func mapRecruitmentPgError(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil
	}

	switch pgErr.Code {
	case "23505":
		constraint := strings.ToLower(pgErr.ConstraintName)
		switch {
		case strings.Contains(constraint, "nik"):
			return domain.ErrEmployeeNIKConflict
		case strings.Contains(constraint, "user_id"):
			return domain.ErrEmployeeUserConflict
		case strings.Contains(constraint, "email"):
			return domain.ErrUserEmailConflict
		default:
			return domain.ErrConflict
		}
	case "23503":
		return domain.ErrInUse
	default:
		return nil
	}
}
