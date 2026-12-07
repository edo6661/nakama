package middleware

import (
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type accessJWTClaims struct {
	UserID       string  `json:"user_id"`
	CompanyID    *string `json:"company_id,omitempty"`
	Role         string  `json:"role"`
	IsSuperAdmin bool    `json:"is_super_admin"`
	TokenType    string  `json:"typ,omitempty"`
	jwt.RegisteredClaims
}

// Authenticate validates Bearer JWT and injects AuthClaims into request context
func Authenticate(jwtSecret string) func(http.Handler) http.Handler {
	secret := []byte(jwtSecret)

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			rawToken, ok := extractBearerToken(r.Header.Get("Authorization"))
			if !ok {
				response.Error(w, http.StatusUnauthorized, "Missing or invalid authorization header", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			var parsed accessJWTClaims
			token, err := jwt.ParseWithClaims(rawToken, &parsed, func(t *jwt.Token) (any, error) {
				if _, validAlg := t.Method.(*jwt.SigningMethodHMAC); !validAlg {
					return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
				}
				return secret, nil
			}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
			if err != nil || !token.Valid {
				response.Error(w, http.StatusUnauthorized, "Invalid or expired access token", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}
			if parsed.TokenType != "" && parsed.TokenType != "access" {
				response.Error(w, http.StatusUnauthorized, "Invalid access token type", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			userID, err := uuid.Parse(parsed.UserID)
			if err != nil || userID == uuid.Nil {
				response.Error(w, http.StatusUnauthorized, "Invalid token user identity", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			var companyID *uuid.UUID
			if parsed.CompanyID != nil && strings.TrimSpace(*parsed.CompanyID) != "" {
				cid, err := uuid.Parse(*parsed.CompanyID)
				if err != nil || cid == uuid.Nil {
					response.Error(w, http.StatusUnauthorized, "Invalid token tenant identity", &response.ErrorDetail{
						Code: "UNAUTHORIZED",
					})
					return
				}
				companyID = &cid
			}

			role := strings.TrimSpace(parsed.Role)
			if role == "" || (role == domain.RoleSuperAdmin && !parsed.IsSuperAdmin) {
				response.Error(w, http.StatusUnauthorized, "Invalid token role claim", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			claims := &domain.AuthClaims{
				UserID:       userID,
				CompanyID:    companyID,
				Role:         role,
				IsSuperAdmin: parsed.IsSuperAdmin,
			}

			ctx := domain.WithAuthContext(r.Context(), claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// RequireTenant blocks global tokens (e.g. super admin without active company) from business routes
func RequireTenant() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := domain.GetAuthContext(r.Context())
			if !ok {
				response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			if claims.CompanyID == nil || *claims.CompanyID == uuid.Nil {
				response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
					Code: "TENANT_CONTEXT_REQUIRED",
				})
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// RequireSuperAdmin restricts global platform routes exclusively to super admin accounts
func RequireSuperAdmin() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := domain.GetAuthContext(r.Context())
			if !ok {
				response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			if !claims.IsSuperAdmin {
				response.Error(w, http.StatusForbidden, "Super admin privilege is required", &response.ErrorDetail{
					Code: "SUPER_ADMIN_REQUIRED",
				})
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// RequireAdminOrSuperAdmin restricts routes to company Admin or platform Super Admin accounts
func RequireAdminOrSuperAdmin() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := domain.GetAuthContext(r.Context())
			if !ok {
				response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			if !claims.IsSuperAdmin && claims.Role != domain.RoleAdmin {
				response.Error(w, http.StatusForbidden, "Insufficient role permissions", &response.ErrorDetail{
					Code: "FORBIDDEN_ROLE",
				})
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func RequireRoles(allowedRoles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := domain.GetAuthContext(r.Context())
			if !ok {
				response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			if !slices.Contains(allowedRoles, claims.Role) {
				response.Error(w, http.StatusForbidden, "Insufficient role permissions", &response.ErrorDetail{
					Code: "FORBIDDEN_ROLE",
				})
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// ForbidAdminOnPayroll enforces the strict boundary forbidding company admins from payroll data
func ForbidAdminOnPayroll() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := domain.GetAuthContext(r.Context())
			if !ok {
				response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
					Code: "UNAUTHORIZED",
				})
				return
			}

			if claims.Role == domain.RoleAdmin {
				response.Error(w, http.StatusForbidden, "Company admins are not allowed to access payroll", &response.ErrorDetail{
					Code: "PAYROLL_ACCESS_DENIED",
				})
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func extractBearerToken(header string) (string, bool) {
	if header == "" {
		return "", false
	}
	parts := strings.SplitN(header, " ", 2)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return "", false
	}
	token := strings.TrimSpace(parts[1])
	if token == "" {
		return "", false
	}
	return token, true
}

