package domain

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

const (
	RoleSuperAdmin = "SUPER_ADMIN"
	RoleAdmin      = "ADMIN"
	RoleHC         = "HC"
	RoleEmployee   = "KARYAWAN"
)

var (
	ErrInvalidCredentials    = errors.New("invalid email or password")
	ErrNoCompanyMembership   = errors.New("user is not assigned to any company")
	ErrCompanyAccessDenied   = errors.New("user does not have access to the requested company")
	ErrInvalidRefreshToken   = errors.New("refresh token is invalid, expired, or revoked")
	ErrUserNotFound          = errors.New("user not found")
	ErrTenantContextRequired = errors.New("active tenant company_id is required")
	ErrEmployeeOffboarded    = errors.New("employee account is resigned or terminated")
)

type User struct {
	ID           uuid.UUID
	Email        string
	PasswordHash string
	IsSuperAdmin bool
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

type UserCompany struct {
	ID          uuid.UUID
	UserID      uuid.UUID
	CompanyID   uuid.UUID
	CompanyName string
	CompanyCode string
	Role        string
	CreatedAt   time.Time
}

type RefreshToken struct {
	ID        uuid.UUID
	UserID    uuid.UUID
	TokenHash string
	ExpiresAt time.Time
	Revoked   bool
	CreatedAt time.Time
}

// auth claims stored in jwt and request context for downstream tenant isolation
type AuthClaims struct {
	UserID       uuid.UUID
	CompanyID    *uuid.UUID
	Role         string
	IsSuperAdmin bool
}

type CompanySummary struct {
	CompanyID   uuid.UUID `json:"company_id"`
	CompanyName string    `json:"company_name"`
	CompanyCode string    `json:"company_code"`
	Role        string    `json:"role"`
}

type AuthUserProfile struct {
	ID              uuid.UUID        `json:"id"`
	Email           string           `json:"email"`
	IsSuperAdmin    bool             `json:"is_super_admin"`
	ActiveCompanyID *uuid.UUID       `json:"active_company_id"`
	ActiveRole      string           `json:"active_role"`
	Companies       []CompanySummary `json:"companies"`
}

type AuthTokenPair struct {
	AccessToken  string          `json:"access_token"`
	RefreshToken string          `json:"refresh_token"`
	ExpiresIn    int64           `json:"expires_in"`
	User         AuthUserProfile `json:"user"`
}

type authContextKey struct{}

// WithAuthContext attaches validated auth claims without exposing transport types to inner layers
func WithAuthContext(ctx context.Context, claims *AuthClaims) context.Context {
	if claims == nil {
		return ctx
	}
	return context.WithValue(ctx, authContextKey{}, claims)
}

func GetAuthContext(ctx context.Context) (*AuthClaims, bool) {
	claims, ok := ctx.Value(authContextKey{}).(*AuthClaims)
	if !ok || claims == nil {
		return nil, false
	}
	return claims, true
}

// MustCompanyID enforces non-nil tenant scope before executing company-scoped queries
func MustCompanyID(ctx context.Context) (uuid.UUID, error) {
	claims, ok := GetAuthContext(ctx)
	if !ok || claims.CompanyID == nil || *claims.CompanyID == uuid.Nil {
		return uuid.Nil, ErrTenantContextRequired
	}
	return *claims.CompanyID, nil
}

type AuthRepository interface {
	FindUserByEmail(ctx context.Context, email string) (*User, error)
	FindUserByID(ctx context.Context, userID uuid.UUID) (*User, error)
	GetUserCompanies(ctx context.Context, userID uuid.UUID) ([]UserCompany, error)
	SaveRefreshToken(ctx context.Context, token *RefreshToken) error
	FindRefreshTokenByHash(ctx context.Context, hash string) (*RefreshToken, error)
	RevokeRefreshToken(ctx context.Context, id uuid.UUID) error
	RevokeAllUserTokens(ctx context.Context, userID uuid.UUID) error
	GetEmployeeStatusByUserCompany(ctx context.Context, userID, companyID uuid.UUID) (string, error)
}

type AuthUsecase interface {
	Login(ctx context.Context, email, password string, optionalCompanyID *uuid.UUID) (*AuthTokenPair, error)
	RefreshToken(ctx context.Context, rawToken string) (*AuthTokenPair, error)
	SwitchCompany(ctx context.Context, userID, targetCompanyID uuid.UUID) (*AuthTokenPair, error)
	Logout(ctx context.Context, rawToken string) error
	GetMe(ctx context.Context, authCtx *AuthClaims) (*AuthUserProfile, error)
}

