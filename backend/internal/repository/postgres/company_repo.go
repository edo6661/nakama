package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	defaultCompanyLimit = 20
	maxCompanyLimit     = 100
)

type CompanyRepository struct {
	pool *pgxpool.Pool
}

var _ domain.CompanyRepository = (*CompanyRepository)(nil)

func NewCompanyRepository(pool *pgxpool.Pool) *CompanyRepository {
	return &CompanyRepository{pool: pool}
}

func (r *CompanyRepository) ListCompanies(ctx context.Context, search string, limit, offset int) ([]domain.CompanyDetail, int64, error) {
	if limit <= 0 {
		limit = defaultCompanyLimit
	} else if limit > maxCompanyLimit {
		limit = maxCompanyLimit
	}
	if offset < 0 {
		offset = 0
	}

	whereClause := ""
	args := make([]any, 0, 3)
	if trimmed := strings.TrimSpace(search); trimmed != "" {
		whereClause = `WHERE (c.name ILIKE $1 ESCAPE '\' OR c.code ILIKE $1 ESCAPE '\')`
		args = append(args, "%"+escapeILIKE(trimmed)+"%")
	}

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM companies c %s", whereClause)
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count companies: %w", err)
	}

	argOffset := len(args) + 1
	listQuery := fmt.Sprintf(`
		SELECT
			c.id,
			c.name,
			c.code,
			c.logo_url,
			c.address,
			c.tax_id,
			c.signatory_name,
			c.signatory_title,
			c.brand_color,
			COUNT(uc.id) AS user_count,
			c.created_at,
			c.updated_at,
			COALESCE(cs.id, '00000000-0000-0000-0000-000000000000'::uuid),
			COALESCE(cs.company_id, c.id),
			COALESCE(cs.work_days_per_week, 5),
			COALESCE(cs.face_similarity_threshold, 0.80)::float8,
			COALESCE(cs.payroll_cutoff_day, 25),
			COALESCE(cs.manpower_approval_policy, 'DIRECT_MANAGER'),
			COALESCE(cs.created_at, c.created_at),
			COALESCE(cs.updated_at, c.updated_at)
		FROM companies c
		LEFT JOIN company_settings cs ON cs.company_id = c.id
		LEFT JOIN user_companies uc ON uc.company_id = c.id
		%s
		GROUP BY
			c.id, c.name, c.code, c.logo_url, c.address, c.tax_id,
			c.signatory_name, c.signatory_title, c.brand_color, c.created_at, c.updated_at,
			cs.id, cs.company_id, cs.work_days_per_week, cs.face_similarity_threshold,
			cs.payroll_cutoff_day, cs.manpower_approval_policy, cs.created_at, cs.updated_at
		ORDER BY c.created_at DESC
		LIMIT $%d OFFSET $%d
	`, whereClause, argOffset, argOffset+1)

	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := r.pool.Query(ctx, listQuery, queryArgs...)
	if err != nil {
		return nil, 0, fmt.Errorf("list companies: %w", err)
	}
	defer rows.Close()

	items := make([]domain.CompanyDetail, 0)
	for rows.Next() {
		var detail domain.CompanyDetail
		if err := rows.Scan(
			&detail.ID,
			&detail.Name,
			&detail.Code,
			&detail.LogoURL,
			&detail.Address,
			&detail.TaxID,
			&detail.SignatoryName,
			&detail.SignatoryTitle,
			&detail.BrandColor,
			&detail.UserCount,
			&detail.CreatedAt,
			&detail.UpdatedAt,
			&detail.Settings.ID,
			&detail.Settings.CompanyID,
			&detail.Settings.WorkDaysPerWeek,
			&detail.Settings.FaceSimilarityThreshold,
			&detail.Settings.PayrollCutoffDay,
			&detail.Settings.ManpowerApprovalPolicy,
			&detail.Settings.CreatedAt,
			&detail.Settings.UpdatedAt,
		); err != nil {
			return nil, 0, fmt.Errorf("scan company detail: %w", err)
		}
		items = append(items, detail)
	}

	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate companies: %w", err)
	}

	return items, total, nil
}

func (r *CompanyRepository) GetCompanyByID(ctx context.Context, id uuid.UUID) (*domain.CompanyDetail, error) {
	const query = `
		SELECT
			c.id,
			c.name,
			c.code,
			c.logo_url,
			c.address,
			c.tax_id,
			c.signatory_name,
			c.signatory_title,
			c.brand_color,
			COUNT(uc.id) AS user_count,
			c.created_at,
			c.updated_at,
			COALESCE(cs.id, '00000000-0000-0000-0000-000000000000'::uuid),
			COALESCE(cs.company_id, c.id),
			COALESCE(cs.work_days_per_week, 5),
			COALESCE(cs.face_similarity_threshold, 0.80)::float8,
			COALESCE(cs.payroll_cutoff_day, 25),
			COALESCE(cs.manpower_approval_policy, 'DIRECT_MANAGER'),
			COALESCE(cs.created_at, c.created_at),
			COALESCE(cs.updated_at, c.updated_at)
		FROM companies c
		LEFT JOIN company_settings cs ON cs.company_id = c.id
		LEFT JOIN user_companies uc ON uc.company_id = c.id
		WHERE c.id = $1
		GROUP BY
			c.id, c.name, c.code, c.logo_url, c.address, c.tax_id,
			c.signatory_name, c.signatory_title, c.brand_color, c.created_at, c.updated_at,
			cs.id, cs.company_id, cs.work_days_per_week, cs.face_similarity_threshold,
			cs.payroll_cutoff_day, cs.manpower_approval_policy, cs.created_at, cs.updated_at
		LIMIT 1
	`

	var detail domain.CompanyDetail
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&detail.ID,
		&detail.Name,
		&detail.Code,
		&detail.LogoURL,
		&detail.Address,
		&detail.TaxID,
		&detail.SignatoryName,
		&detail.SignatoryTitle,
		&detail.BrandColor,
		&detail.UserCount,
		&detail.CreatedAt,
		&detail.UpdatedAt,
		&detail.Settings.ID,
		&detail.Settings.CompanyID,
		&detail.Settings.WorkDaysPerWeek,
		&detail.Settings.FaceSimilarityThreshold,
		&detail.Settings.PayrollCutoffDay,
		&detail.Settings.ManpowerApprovalPolicy,
		&detail.Settings.CreatedAt,
		&detail.Settings.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCompanyNotFound
		}
		return nil, fmt.Errorf("get company by id: %w", err)
	}

	return &detail, nil
}

func (r *CompanyRepository) CreateCompanyWithAdmin(
	ctx context.Context,
	company *domain.Company,
	settings *domain.CompanySettings,
	adminUser *domain.User,
	passwordHash string,
) (*domain.CompanyDetail, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin create company tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	const insertCompanyQuery = `
		INSERT INTO companies (name, code, logo_url)
		VALUES ($1, $2, $3)
		RETURNING id, created_at, updated_at
	`
	if err := tx.QueryRow(ctx, insertCompanyQuery,
		company.Name,
		company.Code,
		company.LogoURL,
	).Scan(&company.ID, &company.CreatedAt, &company.UpdatedAt); err != nil {
		if mapped := mapUniqueViolation(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("insert company: %w", err)
	}

	settings.CompanyID = company.ID
	const insertSettingsQuery = `
		INSERT INTO company_settings (
			company_id,
			work_days_per_week,
			face_similarity_threshold,
			payroll_cutoff_day,
			manpower_approval_policy
		)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, created_at, updated_at
	`
	if err := tx.QueryRow(ctx, insertSettingsQuery,
		settings.CompanyID,
		settings.WorkDaysPerWeek,
		settings.FaceSimilarityThreshold,
		settings.PayrollCutoffDay,
		settings.ManpowerApprovalPolicy,
	).Scan(&settings.ID, &settings.CreatedAt, &settings.UpdatedAt); err != nil {
		return nil, fmt.Errorf("insert company settings: %w", err)
	}

	// reject existing accounts to avoid silently linking another tenant's credentials
	var emailExists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE LOWER(email) = LOWER($1))`, adminUser.Email).Scan(&emailExists); err != nil {
		return nil, fmt.Errorf("check admin email uniqueness: %w", err)
	}
	if emailExists {
		return nil, domain.ErrUserEmailConflict
	}

	const insertUserQuery = `
		INSERT INTO users (email, password_hash, is_super_admin)
		VALUES ($1, $2, FALSE)
		RETURNING id, is_super_admin, created_at, updated_at
	`
	if err := tx.QueryRow(ctx, insertUserQuery,
		adminUser.Email,
		passwordHash,
	).Scan(&adminUser.ID, &adminUser.IsSuperAdmin, &adminUser.CreatedAt, &adminUser.UpdatedAt); err != nil {
		if mapped := mapUniqueViolation(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("insert initial admin user: %w", err)
	}
	adminUser.PasswordHash = passwordHash

	const insertUserCompanyQuery = `
		INSERT INTO user_companies (user_id, company_id, role)
		VALUES ($1, $2, $3)
	`
	if _, err := tx.Exec(ctx, insertUserCompanyQuery, adminUser.ID, company.ID, domain.RoleAdmin); err != nil {
		return nil, fmt.Errorf("assign admin user to company: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit create company tx: %w", err)
	}

	return &domain.CompanyDetail{
		ID:        company.ID,
		Name:      company.Name,
		Code:      company.Code,
		LogoURL:   company.LogoURL,
		UserCount: 1,
		CreatedAt: company.CreatedAt,
		UpdatedAt: company.UpdatedAt,
		Settings:  *settings,
	}, nil
}

func (r *CompanyRepository) UpdateCompanyAndSettings(
	ctx context.Context,
	company *domain.Company,
	settings *domain.CompanySettings,
) (*domain.CompanyDetail, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin update company tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	const updateCompanyQuery = `
		UPDATE companies
		SET name = $1, code = $2, logo_url = $3, updated_at = NOW()
		WHERE id = $4
		RETURNING created_at, updated_at
	`
	if err := tx.QueryRow(ctx, updateCompanyQuery,
		company.Name,
		company.Code,
		company.LogoURL,
		company.ID,
	).Scan(&company.CreatedAt, &company.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCompanyNotFound
		}
		if mapped := mapUniqueViolation(err); mapped != nil {
			return nil, mapped
		}
		return nil, fmt.Errorf("update company: %w", err)
	}

	const updateSettingsQuery = `
		INSERT INTO company_settings (
			company_id,
			work_days_per_week,
			face_similarity_threshold,
			payroll_cutoff_day,
			manpower_approval_policy
		)
		VALUES ($5, $1, $2, $3, $4)
		ON CONFLICT (company_id) DO UPDATE SET
			work_days_per_week = EXCLUDED.work_days_per_week,
			face_similarity_threshold = EXCLUDED.face_similarity_threshold,
			payroll_cutoff_day = EXCLUDED.payroll_cutoff_day,
			manpower_approval_policy = EXCLUDED.manpower_approval_policy,
			updated_at = NOW()
		RETURNING id, company_id, created_at, updated_at
	`
	if err := tx.QueryRow(ctx, updateSettingsQuery,
		settings.WorkDaysPerWeek,
		settings.FaceSimilarityThreshold,
		settings.PayrollCutoffDay,
		settings.ManpowerApprovalPolicy,
		company.ID,
	).Scan(&settings.ID, &settings.CompanyID, &settings.CreatedAt, &settings.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCompanyNotFound
		}
		return nil, fmt.Errorf("update company settings: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit update company tx: %w", err)
	}

	return r.GetCompanyByID(ctx, company.ID)
}

func (r *CompanyRepository) UpdateCompanyProfile(ctx context.Context, company *domain.Company) (*domain.CompanyDetail, error) {
	const query = `
		UPDATE companies
		SET name = $1,
			address = $2,
			tax_id = $3,
			signatory_name = $4,
			signatory_title = $5,
			brand_color = $6,
			updated_at = NOW()
		WHERE id = $7
	`
	tag, err := r.pool.Exec(ctx, query,
		company.Name,
		company.Address,
		company.TaxID,
		company.SignatoryName,
		company.SignatoryTitle,
		company.BrandColor,
		company.ID,
	)
	if err != nil {
		return nil, fmt.Errorf("update company profile: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil, domain.ErrCompanyNotFound
	}
	return r.GetCompanyByID(ctx, company.ID)
}

func (r *CompanyRepository) UpdateCompanyLogo(ctx context.Context, companyID uuid.UUID, logoKey *string) error {
	tag, err := r.pool.Exec(ctx, `
		UPDATE companies
		SET logo_url = $1, updated_at = NOW()
		WHERE id = $2
	`, logoKey, companyID)
	if err != nil {
		return fmt.Errorf("update company logo: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrCompanyNotFound
	}
	return nil
}

func (r *CompanyRepository) DeleteCompany(ctx context.Context, id uuid.UUID) error {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin delete company tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	rows, err := tx.Query(ctx, `
		SELECT DISTINCT uc.user_id
		FROM user_companies uc
		JOIN users u ON u.id = uc.user_id
		WHERE uc.company_id = $1 AND u.is_super_admin = FALSE
	`, id)
	if err != nil {
		return fmt.Errorf("collect company users: %w", err)
	}
	userIDs := make([]uuid.UUID, 0)
	for rows.Next() {
		var userID uuid.UUID
		if err := rows.Scan(&userID); err != nil {
			rows.Close()
			return fmt.Errorf("scan company user: %w", err)
		}
		userIDs = append(userIDs, userID)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate company users: %w", err)
	}

	// rely on ON DELETE CASCADE for all child tenant tables
	tag, err := tx.Exec(ctx, `DELETE FROM companies WHERE id = $1`, id)
	if err != nil {
		return fmt.Errorf("delete company: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrCompanyNotFound
	}

	// users has no company fk, so tenant-only logins would survive and block email reuse
	if len(userIDs) > 0 {
		if _, err := tx.Exec(ctx, `
			DELETE FROM users u
			WHERE u.id = ANY($1)
			  AND u.is_super_admin = FALSE
			  AND NOT EXISTS (SELECT 1 FROM user_companies uc WHERE uc.user_id = u.id)
		`, userIDs); err != nil {
			return fmt.Errorf("delete tenant-only users: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit delete company tx: %w", err)
	}
	return nil
}

func mapUniqueViolation(err error) error {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23505" {
		return nil
	}

	constraint := strings.ToLower(pgErr.ConstraintName)
	switch {
	case strings.Contains(constraint, "code"):
		return domain.ErrCompanyCodeConflict
	case strings.Contains(constraint, "email"):
		return domain.ErrUserEmailConflict
	default:
		return nil
	}
}

func escapeILIKE(raw string) string {
	replacer := strings.NewReplacer(
		`\`, `\\`,
		`%`, `\%`,
		`_`, `\_`,
	)
	return replacer.Replace(raw)
}
