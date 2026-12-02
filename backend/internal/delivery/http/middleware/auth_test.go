package middleware

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

const testJWTSecret = "test-access-secret-key"

func makeTestJWT(t *testing.T, secret string, userID uuid.UUID, companyID *uuid.UUID, role string, isSuperAdmin bool, exp time.Time) string {
	t.Helper()

	token := makeTestJWTWithType(t, secret, userID, companyID, role, isSuperAdmin, "", exp)
	return token
}

func makeTestJWTWithType(t *testing.T, secret string, userID uuid.UUID, companyID *uuid.UUID, role string, isSuperAdmin bool, tokenType string, exp time.Time) string {
	t.Helper()

	var companyStr *string
	if companyID != nil {
		s := companyID.String()
		companyStr = &s
	}

	claims := accessJWTClaims{
		UserID:       userID.String(),
		CompanyID:    companyStr,
		Role:         role,
		IsSuperAdmin: isSuperAdmin,
		TokenType:    tokenType,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   userID.String(),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
			ExpiresAt: jwt.NewNumericDate(exp),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString([]byte(secret))
	if err != nil {
		t.Fatalf("failed to sign test jwt: %v", err)
	}
	return signed
}

func decodeEnvelope(t *testing.T, rec *httptest.ResponseRecorder) response.Envelope[any] {
	t.Helper()
	var env response.Envelope[any]
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("failed to decode envelope: %v (body=%s)", err, rec.Body.String())
	}
	return env
}

func TestAuthenticate_RejectsMissingAndInvalidTokens(t *testing.T) {
	handler := Authenticate(testJWTSecret)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	userID := uuid.New()
	companyID := uuid.New()

	cases := []struct {
		name       string
		authHeader string
	}{
		{name: "missing header", authHeader: ""},
		{name: "wrong scheme", authHeader: "Basic abc123"},
		{name: "empty bearer token", authHeader: "Bearer   "},
		{name: "malformed jwt", authHeader: "Bearer not-a-jwt"},
		{
			name:       "wrong secret",
			authHeader: "Bearer " + makeTestJWT(t, "wrong-secret", userID, &companyID, domain.RoleHC, false, time.Now().Add(time.Minute)),
		},
		{
			name:       "expired jwt",
			authHeader: "Bearer " + makeTestJWT(t, testJWTSecret, userID, &companyID, domain.RoleHC, false, time.Now().Add(-time.Minute)),
		},
		{
			name:       "empty role claim",
			authHeader: "Bearer " + makeTestJWT(t, testJWTSecret, userID, &companyID, "", false, time.Now().Add(time.Minute)),
		},
		{
			name:       "super admin role without super admin flag",
			authHeader: "Bearer " + makeTestJWT(t, testJWTSecret, userID, nil, domain.RoleSuperAdmin, false, time.Now().Add(time.Minute)),
		},
		{
			name:       "refresh token rejected on access endpoints",
			authHeader: "Bearer " + makeTestJWTWithType(t, testJWTSecret, userID, &companyID, domain.RoleHC, false, "refresh", time.Now().Add(time.Minute)),
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/v1/protected", nil)
			if tc.authHeader != "" {
				req.Header.Set("Authorization", tc.authHeader)
			}
			rec := httptest.NewRecorder()

			handler.ServeHTTP(rec, req)

			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("expected status 401, got %d", rec.Code)
			}
			env := decodeEnvelope(t, rec)
			if env.Success {
				t.Fatalf("expected success=false")
			}
			if env.Error == nil || env.Error.Code != "UNAUTHORIZED" {
				t.Fatalf("expected error code UNAUTHORIZED, got %+v", env.Error)
			}
		})
	}
}

func TestRequireTenant_RejectsSuperAdminWithoutCompany(t *testing.T) {
	superAdminID := uuid.New()
	token := makeTestJWT(t, testJWTSecret, superAdminID, nil, domain.RoleSuperAdmin, true, time.Now().Add(time.Minute))

	chain := Authenticate(testJWTSecret)(RequireTenant()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	req := httptest.NewRequest(http.MethodGet, "/api/v1/employees", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()

	chain.ServeHTTP(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected status 403, got %d", rec.Code)
	}
	env := decodeEnvelope(t, rec)
	if env.Error == nil || env.Error.Code != "TENANT_CONTEXT_REQUIRED" {
		t.Fatalf("expected TENANT_CONTEXT_REQUIRED, got %+v", env.Error)
	}
}

func TestAuthenticateAndRequireTenant_InjectsCompanyIDIntoContext(t *testing.T) {
	userID := uuid.New()
	companyID := uuid.New()
	token := makeTestJWT(t, testJWTSecret, userID, &companyID, domain.RoleHC, false, time.Now().Add(time.Minute))

	var capturedClaims *domain.AuthClaims
	var capturedCompanyID uuid.UUID

	chain := Authenticate(testJWTSecret)(RequireTenant()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims, ok := domain.GetAuthContext(r.Context())
		if !ok {
			t.Fatalf("expected auth claims in context")
		}
		cid, err := domain.MustCompanyID(r.Context())
		if err != nil {
			t.Fatalf("expected MustCompanyID to succeed, got %v", err)
		}
		capturedClaims = claims
		capturedCompanyID = cid
		w.WriteHeader(http.StatusOK)
	})))

	req := httptest.NewRequest(http.MethodGet, "/api/v1/employees", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()

	chain.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}
	if capturedClaims == nil || capturedClaims.UserID != userID {
		t.Fatalf("expected userID %s, got %+v", userID, capturedClaims)
	}
	if capturedCompanyID != companyID {
		t.Fatalf("expected companyID %s, got %s", companyID, capturedCompanyID)
	}
	if capturedClaims.Role != domain.RoleHC {
		t.Fatalf("expected role %s, got %s", domain.RoleHC, capturedClaims.Role)
	}
}

func TestRequireSuperAdmin_RejectsNonSuperAdmin(t *testing.T) {
	companyID := uuid.New()
	adminToken := makeTestJWT(t, testJWTSecret, uuid.New(), &companyID, domain.RoleAdmin, false, time.Now().Add(time.Minute))
	superAdminToken := makeTestJWT(t, testJWTSecret, uuid.New(), nil, domain.RoleSuperAdmin, true, time.Now().Add(time.Minute))

	chain := Authenticate(testJWTSecret)(RequireSuperAdmin()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	t.Run("company admin rejected", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/superadmin/companies", nil)
		req.Header.Set("Authorization", "Bearer "+adminToken)
		rec := httptest.NewRecorder()

		chain.ServeHTTP(rec, req)

		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected status 403, got %d", rec.Code)
		}
		env := decodeEnvelope(t, rec)
		if env.Error == nil || env.Error.Code != "SUPER_ADMIN_REQUIRED" {
			t.Fatalf("expected SUPER_ADMIN_REQUIRED, got %+v", env.Error)
		}
	})

	t.Run("super admin allowed", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/superadmin/companies", nil)
		req.Header.Set("Authorization", "Bearer "+superAdminToken)
		rec := httptest.NewRecorder()

		chain.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected status 200, got %d", rec.Code)
		}
	})
}

func TestRequireRolesAndForbidAdminOnPayroll_BlocksAdminFromPayrollRoutes(t *testing.T) {
	companyID := uuid.New()
	adminToken := makeTestJWT(t, testJWTSecret, uuid.New(), &companyID, domain.RoleAdmin, false, time.Now().Add(time.Minute))
	hcToken := makeTestJWT(t, testJWTSecret, uuid.New(), &companyID, domain.RoleHC, false, time.Now().Add(time.Minute))
	employeeToken := makeTestJWT(t, testJWTSecret, uuid.New(), &companyID, domain.RoleEmployee, false, time.Now().Add(time.Minute))

	payrollHandler := Authenticate(testJWTSecret)(
		RequireTenant()(
			ForbidAdminOnPayroll()(
				RequireRoles(domain.RoleHC, domain.RoleEmployee)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					w.WriteHeader(http.StatusOK)
				})),
			),
		),
	)

	t.Run("admin role forbidden on payroll", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/payroll/periods", nil)
		req.Header.Set("Authorization", "Bearer "+adminToken)
		rec := httptest.NewRecorder()

		payrollHandler.ServeHTTP(rec, req)

		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected status 403 for ADMIN on payroll, got %d", rec.Code)
		}
		env := decodeEnvelope(t, rec)
		if env.Error == nil || env.Error.Code != "PAYROLL_ACCESS_DENIED" {
			t.Fatalf("expected PAYROLL_ACCESS_DENIED, got %+v", env.Error)
		}
	})

	t.Run("admin role forbidden by RequireRoles alone", func(t *testing.T) {
		rolesOnlyHandler := Authenticate(testJWTSecret)(
			RequireTenant()(
				RequireRoles(domain.RoleHC, domain.RoleEmployee)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					w.WriteHeader(http.StatusOK)
				})),
			),
		)

		req := httptest.NewRequest(http.MethodGet, "/api/v1/payroll/periods", nil)
		req.Header.Set("Authorization", "Bearer "+adminToken)
		rec := httptest.NewRecorder()

		rolesOnlyHandler.ServeHTTP(rec, req)

		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected status 403, got %d", rec.Code)
		}
		env := decodeEnvelope(t, rec)
		if env.Error == nil || env.Error.Code != "FORBIDDEN_ROLE" {
			t.Fatalf("expected FORBIDDEN_ROLE, got %+v", env.Error)
		}
	})

	t.Run("hc role allowed on payroll", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/payroll/periods", nil)
		req.Header.Set("Authorization", "Bearer "+hcToken)
		rec := httptest.NewRecorder()

		payrollHandler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected status 200 for HC on payroll, got %d", rec.Code)
		}
	})

	t.Run("employee role allowed on payslip route", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/payroll/my-payslips", nil)
		req.Header.Set("Authorization", "Bearer "+employeeToken)
		rec := httptest.NewRecorder()

		payrollHandler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected status 200 for KARYAWAN on payroll, got %d", rec.Code)
		}
	})
}

