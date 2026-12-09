package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type AuthRepository struct {
	pool *pgxpool.Pool
}

var _ domain.AuthRepository = (*AuthRepository)(nil)

func NewAuthRepository(pool *pgxpool.Pool) *AuthRepository {
	return &AuthRepository{pool: pool}
}

func (r *AuthRepository) FindUserByEmail(ctx context.Context, email string) (*domain.User, error) {
	const query = `
		SELECT id, email, password_hash, is_super_admin, created_at, updated_at
		FROM users
		WHERE LOWER(email) = LOWER($1)
		LIMIT 1
	`
	var u domain.User
	err := r.pool.QueryRow(ctx, query, email).Scan(
		&u.ID,
		&u.Email,
		&u.PasswordHash,
		&u.IsSuperAdmin,
		&u.CreatedAt,
		&u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrUserNotFound
		}
		return nil, fmt.Errorf("find user by email: %w", err)
	}
	return &u, nil
}

func (r *AuthRepository) FindUserByID(ctx context.Context, userID uuid.UUID) (*domain.User, error) {
	const query = `
		SELECT id, email, password_hash, is_super_admin, created_at, updated_at
		FROM users
		WHERE id = $1
		LIMIT 1
	`
	var u domain.User
	err := r.pool.QueryRow(ctx, query, userID).Scan(
		&u.ID,
		&u.Email,
		&u.PasswordHash,
		&u.IsSuperAdmin,
		&u.CreatedAt,
		&u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrUserNotFound
		}
		return nil, fmt.Errorf("find user by id: %w", err)
	}
	return &u, nil
}

func (r *AuthRepository) GetUserCompanies(ctx context.Context, userID uuid.UUID) ([]domain.UserCompany, error) {
	const query = `
		SELECT uc.id, uc.user_id, uc.company_id, c.name, c.code, uc.role, uc.created_at
		FROM user_companies uc
		INNER JOIN companies c ON c.id = uc.company_id
		WHERE uc.user_id = $1
		ORDER BY c.name ASC, uc.created_at ASC
	`
	rows, err := r.pool.Query(ctx, query, userID)
	if err != nil {
		return nil, fmt.Errorf("get user companies: %w", err)
	}
	defer rows.Close()

	companies := make([]domain.UserCompany, 0)
	for rows.Next() {
		var uc domain.UserCompany
		if err := rows.Scan(
			&uc.ID,
			&uc.UserID,
			&uc.CompanyID,
			&uc.CompanyName,
			&uc.CompanyCode,
			&uc.Role,
			&uc.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan user company: %w", err)
		}
		companies = append(companies, uc)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate user companies: %w", err)
	}

	return companies, nil
}

func (r *AuthRepository) SaveRefreshToken(ctx context.Context, token *domain.RefreshToken) error {
	const query = `
		INSERT INTO refresh_tokens (user_id, token_hash, expires_at, revoked)
		VALUES ($1, $2, $3, $4)
		RETURNING id, created_at
	`
	err := r.pool.QueryRow(ctx, query,
		token.UserID,
		token.TokenHash,
		token.ExpiresAt,
		token.Revoked,
	).Scan(&token.ID, &token.CreatedAt)
	if err != nil {
		return fmt.Errorf("save refresh token: %w", err)
	}
	return nil
}

func (r *AuthRepository) FindRefreshTokenByHash(ctx context.Context, hash string) (*domain.RefreshToken, error) {
	const query = `
		SELECT id, user_id, token_hash, expires_at, revoked, created_at
		FROM refresh_tokens
		WHERE token_hash = $1
		LIMIT 1
	`
	var rt domain.RefreshToken
	err := r.pool.QueryRow(ctx, query, hash).Scan(
		&rt.ID,
		&rt.UserID,
		&rt.TokenHash,
		&rt.ExpiresAt,
		&rt.Revoked,
		&rt.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrInvalidRefreshToken
		}
		return nil, fmt.Errorf("find refresh token by hash: %w", err)
	}
	return &rt, nil
}

func (r *AuthRepository) RevokeRefreshToken(ctx context.Context, id uuid.UUID) error {
	const query = `
		UPDATE refresh_tokens
		SET revoked = TRUE
		WHERE id = $1 AND revoked = FALSE
	`
	tag, err := r.pool.Exec(ctx, query, id)
	if err != nil {
		return fmt.Errorf("revoke refresh token: %w", err)
	}
	// guard against concurrent token rotation races
	if tag.RowsAffected() == 0 {
		return domain.ErrInvalidRefreshToken
	}
	return nil
}

func (r *AuthRepository) RevokeAllUserTokens(ctx context.Context, userID uuid.UUID) error {
	const query = `
		UPDATE refresh_tokens
		SET revoked = TRUE
		WHERE user_id = $1 AND revoked = FALSE
	`
	if _, err := r.pool.Exec(ctx, query, userID); err != nil {
		return fmt.Errorf("revoke all user tokens: %w", err)
	}
	return nil
}

func (r *AuthRepository) GetEmployeeStatusByUserCompany(ctx context.Context, userID, companyID uuid.UUID) (string, error) {
	const query = `
		SELECT status
		FROM employees
		WHERE user_id = $1 AND company_id = $2
		LIMIT 1
	`
	var status string
	err := r.pool.QueryRow(ctx, query, userID, companyID).Scan(&status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", nil
		}
		return "", fmt.Errorf("get employee status by user company: %w", err)
	}
	return status, nil
}

