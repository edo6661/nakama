package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

type jwtClaims struct {
	UserID       string  `json:"user_id"`
	CompanyID    *string `json:"company_id,omitempty"`
	Role         string  `json:"role"`
	IsSuperAdmin bool    `json:"is_super_admin"`
	TokenType    string  `json:"typ,omitempty"`
	jwt.RegisteredClaims
}

type AuthUsecase struct {
	repo             domain.AuthRepository
	jwtAccessSecret  []byte
	jwtRefreshSecret []byte
	accessTTL        time.Duration
	refreshTTL       time.Duration
}

var _ domain.AuthUsecase = (*AuthUsecase)(nil)

func NewAuthUsecase(
	repo domain.AuthRepository,
	jwtAccessSecret string,
	jwtRefreshSecret string,
	accessTTL time.Duration,
	refreshTTL time.Duration,
) *AuthUsecase {
	return &AuthUsecase{
		repo:             repo,
		jwtAccessSecret:  []byte(jwtAccessSecret),
		jwtRefreshSecret: []byte(jwtRefreshSecret),
		accessTTL:        accessTTL,
		refreshTTL:       refreshTTL,
	}
}

func (u *AuthUsecase) Login(ctx context.Context, email, password string, optionalCompanyID *uuid.UUID) (*domain.AuthTokenPair, error) {
	normalizedEmail := strings.TrimSpace(strings.ToLower(email))
	if normalizedEmail == "" || password == "" {
		return nil, domain.ErrInvalidCredentials
	}

	user, err := u.repo.FindUserByEmail(ctx, normalizedEmail)
	if err != nil {
		if errors.Is(err, domain.ErrUserNotFound) {
			return nil, domain.ErrInvalidCredentials
		}
		return nil, err
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)); err != nil {
		return nil, domain.ErrInvalidCredentials
	}

	companies, err := u.repo.GetUserCompanies(ctx, user.ID)
	if err != nil {
		return nil, err
	}

	var activeCompanyID *uuid.UUID
	var activeRole string

	if user.IsSuperAdmin && optionalCompanyID == nil {
		// super admin operates globally with null company_id unless explicitly scoped
		activeCompanyID = nil
		activeRole = domain.RoleSuperAdmin
	} else {
		if len(companies) == 0 {
			return nil, domain.ErrNoCompanyMembership
		}
		selected, ok := selectCompany(companies, optionalCompanyID)
		if !ok {
			return nil, domain.ErrCompanyAccessDenied
		}
		cid := selected.CompanyID
		activeCompanyID = &cid
		activeRole = selected.Role
	}

	if err := u.ensureActiveEmployeeMembership(ctx, user.ID, activeCompanyID); err != nil {
		return nil, err
	}

	return u.issueTokenPair(ctx, user, companies, activeCompanyID, activeRole)
}

func (u *AuthUsecase) RefreshToken(ctx context.Context, rawToken string) (*domain.AuthTokenPair, error) {
	trimmed := strings.TrimSpace(rawToken)
	if trimmed == "" {
		return nil, domain.ErrInvalidRefreshToken
	}

	parsedClaims, err := u.parseRefreshJWT(trimmed)
	if err != nil {
		return nil, domain.ErrInvalidRefreshToken
	}

	tokenHash := hashToken(trimmed)
	stored, err := u.repo.FindRefreshTokenByHash(ctx, tokenHash)
	if err != nil {
		return nil, domain.ErrInvalidRefreshToken
	}

	if stored.Revoked {
		// revoke active sessions on token reuse to contain potential token theft
		_ = u.repo.RevokeAllUserTokens(ctx, stored.UserID)
		return nil, domain.ErrInvalidRefreshToken
	}

	if time.Now().After(stored.ExpiresAt) || stored.UserID != parsedClaims.UserID {
		return nil, domain.ErrInvalidRefreshToken
	}

	user, err := u.repo.FindUserByID(ctx, stored.UserID)
	if err != nil {
		return nil, err
	}

	companies, err := u.repo.GetUserCompanies(ctx, user.ID)
	if err != nil {
		return nil, err
	}

	var activeCompanyID *uuid.UUID
	var activeRole string

	if parsedClaims.CompanyID == nil {
		if user.IsSuperAdmin {
			activeCompanyID = nil
			activeRole = domain.RoleSuperAdmin
		} else if len(companies) > 0 {
			cid := companies[0].CompanyID
			activeCompanyID = &cid
			activeRole = companies[0].Role
		} else {
			return nil, domain.ErrNoCompanyMembership
		}
	} else {
		selected, ok := selectCompany(companies, parsedClaims.CompanyID)
		if !ok {
			return nil, domain.ErrCompanyAccessDenied
		}
		cid := selected.CompanyID
		activeCompanyID = &cid
		activeRole = selected.Role
	}

	if err := u.ensureActiveEmployeeMembership(ctx, user.ID, activeCompanyID); err != nil {
		return nil, err
	}

	// revoke only after confirming user and company membership remain valid
	if err := u.repo.RevokeRefreshToken(ctx, stored.ID); err != nil {
		return nil, domain.ErrInvalidRefreshToken
	}

	return u.issueTokenPair(ctx, user, companies, activeCompanyID, activeRole)
}

func (u *AuthUsecase) SwitchCompany(ctx context.Context, userID, targetCompanyID uuid.UUID) (*domain.AuthTokenPair, error) {
	user, err := u.repo.FindUserByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	companies, err := u.repo.GetUserCompanies(ctx, user.ID)
	if err != nil {
		return nil, err
	}

	selected, ok := selectCompany(companies, &targetCompanyID)
	if !ok {
		return nil, domain.ErrCompanyAccessDenied
	}

	cid := selected.CompanyID
	if err := u.ensureActiveEmployeeMembership(ctx, user.ID, &cid); err != nil {
		return nil, err
	}
	return u.issueTokenPair(ctx, user, companies, &cid, selected.Role)
}

func (u *AuthUsecase) ensureActiveEmployeeMembership(ctx context.Context, userID uuid.UUID, companyID *uuid.UUID) error {
	if companyID == nil || *companyID == uuid.Nil {
		return nil
	}
	status, err := u.repo.GetEmployeeStatusByUserCompany(ctx, userID, *companyID)
	if err != nil {
		return err
	}
	if status == domain.EmployeeStatusResigned || status == domain.EmployeeStatusTerminated {
		return domain.ErrEmployeeOffboarded
	}
	return nil
}

func (u *AuthUsecase) Logout(ctx context.Context, rawToken string) error {
	trimmed := strings.TrimSpace(rawToken)
	if trimmed == "" {
		return nil
	}

	stored, err := u.repo.FindRefreshTokenByHash(ctx, hashToken(trimmed))
	if err != nil {
		if errors.Is(err, domain.ErrInvalidRefreshToken) {
			return nil
		}
		return err
	}

	if stored.Revoked {
		return nil
	}

	if err := u.repo.RevokeRefreshToken(ctx, stored.ID); err != nil && !errors.Is(err, domain.ErrInvalidRefreshToken) {
		return err
	}

	return nil
}

func (u *AuthUsecase) GetMe(ctx context.Context, authCtx *domain.AuthClaims) (*domain.AuthUserProfile, error) {
	if authCtx == nil {
		return nil, domain.ErrUserNotFound
	}

	user, err := u.repo.FindUserByID(ctx, authCtx.UserID)
	if err != nil {
		return nil, err
	}

	companies, err := u.repo.GetUserCompanies(ctx, user.ID)
	if err != nil {
		return nil, err
	}

	activeCompanyID := authCtx.CompanyID
	activeRole := authCtx.Role
	if activeCompanyID != nil && *activeCompanyID != uuid.Nil {
		selected, ok := selectCompany(companies, activeCompanyID)
		if !ok {
			if !user.IsSuperAdmin {
				return nil, domain.ErrCompanyAccessDenied
			}
		} else {
			activeRole = selected.Role
		}
	}

	return &domain.AuthUserProfile{
		ID:              user.ID,
		Email:           user.Email,
		IsSuperAdmin:    user.IsSuperAdmin,
		ActiveCompanyID: activeCompanyID,
		ActiveRole:      activeRole,
		Companies:       toCompanySummaries(companies),
	}, nil
}

func (u *AuthUsecase) issueTokenPair(
	ctx context.Context,
	user *domain.User,
	companies []domain.UserCompany,
	activeCompanyID *uuid.UUID,
	activeRole string,
) (*domain.AuthTokenPair, error) {
	now := time.Now()
	accessExp := now.Add(u.accessTTL)
	refreshExp := now.Add(u.refreshTTL)

	accessToken, err := u.signJWT(user.ID, activeCompanyID, activeRole, user.IsSuperAdmin, "access", now, accessExp, u.jwtAccessSecret)
	if err != nil {
		return nil, fmt.Errorf("sign access token: %w", err)
	}

	rawRefreshToken, err := u.signJWT(user.ID, activeCompanyID, activeRole, user.IsSuperAdmin, "refresh", now, refreshExp, u.jwtRefreshSecret)
	if err != nil {
		return nil, fmt.Errorf("sign refresh token: %w", err)
	}

	rt := &domain.RefreshToken{
		UserID:    user.ID,
		TokenHash: hashToken(rawRefreshToken),
		ExpiresAt: refreshExp,
		Revoked:   false,
	}
	if err := u.repo.SaveRefreshToken(ctx, rt); err != nil {
		return nil, err
	}

	return &domain.AuthTokenPair{
		AccessToken:  accessToken,
		RefreshToken: rawRefreshToken,
		ExpiresIn:    int64(u.accessTTL.Seconds()),
		User: domain.AuthUserProfile{
			ID:              user.ID,
			Email:           user.Email,
			IsSuperAdmin:    user.IsSuperAdmin,
			ActiveCompanyID: activeCompanyID,
			ActiveRole:      activeRole,
			Companies:       toCompanySummaries(companies),
		},
	}, nil
}

func (u *AuthUsecase) signJWT(
	userID uuid.UUID,
	companyID *uuid.UUID,
	role string,
	isSuperAdmin bool,
	tokenType string,
	issuedAt time.Time,
	expiresAt time.Time,
	secret []byte,
) (string, error) {
	var companyStr *string
	if companyID != nil && *companyID != uuid.Nil {
		val := companyID.String()
		companyStr = &val
	}

	claims := jwtClaims{
		UserID:       userID.String(),
		CompanyID:    companyStr,
		Role:         role,
		IsSuperAdmin: isSuperAdmin,
		TokenType:    tokenType,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        uuid.NewString(),
			Subject:   userID.String(),
			IssuedAt:  jwt.NewNumericDate(issuedAt),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(secret)
}

func (u *AuthUsecase) parseRefreshJWT(rawToken string) (*domain.AuthClaims, error) {
	var parsed jwtClaims
	token, err := jwt.ParseWithClaims(rawToken, &parsed, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return u.jwtRefreshSecret, nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
	if err != nil || !token.Valid {
		return nil, domain.ErrInvalidRefreshToken
	}
	if parsed.TokenType != "" && parsed.TokenType != "refresh" {
		return nil, domain.ErrInvalidRefreshToken
	}

	userID, err := uuid.Parse(parsed.UserID)
	if err != nil {
		return nil, domain.ErrInvalidRefreshToken
	}

	var companyID *uuid.UUID
	if parsed.CompanyID != nil && strings.TrimSpace(*parsed.CompanyID) != "" {
		cid, err := uuid.Parse(*parsed.CompanyID)
		if err != nil || cid == uuid.Nil {
			return nil, domain.ErrInvalidRefreshToken
		}
		companyID = &cid
	}

	return &domain.AuthClaims{
		UserID:       userID,
		CompanyID:    companyID,
		Role:         parsed.Role,
		IsSuperAdmin: parsed.IsSuperAdmin,
	}, nil
}

func selectCompany(companies []domain.UserCompany, targetID *uuid.UUID) (domain.UserCompany, bool) {
	if len(companies) == 0 {
		return domain.UserCompany{}, false
	}
	if targetID == nil {
		return companies[0], true
	}
	for _, c := range companies {
		if c.CompanyID == *targetID {
			return c, true
		}
	}
	return domain.UserCompany{}, false
}

func toCompanySummaries(companies []domain.UserCompany) []domain.CompanySummary {
	summaries := make([]domain.CompanySummary, 0, len(companies))
	for _, c := range companies {
		summaries = append(summaries, domain.CompanySummary{
			CompanyID:   c.CompanyID,
			CompanyName: c.CompanyName,
			CompanyCode: c.CompanyCode,
			Role:        c.Role,
		})
	}
	return summaries
}

func hashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

