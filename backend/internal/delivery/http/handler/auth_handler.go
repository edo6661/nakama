package handler

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type AuthHandler struct {
	authUsecase domain.AuthUsecase
}

func NewAuthHandler(authUsecase domain.AuthUsecase) *AuthHandler {
	return &AuthHandler{authUsecase: authUsecase}
}

type loginRequest struct {
	Email     string  `json:"email"`
	Password  string  `json:"password"`
	CompanyID *string `json:"company_id,omitempty"`
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type logoutRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type switchCompanyRequest struct {
	CompanyID string `json:"company_id"`
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	validationFields := make(map[string]string)
	if strings.TrimSpace(req.Email) == "" {
		validationFields["email"] = "required"
	}
	if req.Password == "" {
		validationFields["password"] = "required"
	}
	if len(validationFields) > 0 {
		response.Error(w, http.StatusBadRequest, "Email and password are required", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: validationFields,
		})
		return
	}

	var optionalCompanyID *uuid.UUID
	if req.CompanyID != nil && strings.TrimSpace(*req.CompanyID) != "" {
		cid, err := uuid.Parse(strings.TrimSpace(*req.CompanyID))
		if err != nil || cid == uuid.Nil {
			response.Error(w, http.StatusBadRequest, "Invalid company_id format", &response.ErrorDetail{
				Code: "VALIDATION_ERROR",
				Fields: map[string]string{
					"company_id": "must be a valid UUID",
				},
			})
			return
		}
		optionalCompanyID = &cid
	}

	res, err := h.authUsecase.Login(r.Context(), req.Email, req.Password, optionalCompanyID)
	if err != nil {
		h.handleAuthError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Login successful", res)
}

func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	var req refreshRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	if strings.TrimSpace(req.RefreshToken) == "" {
		response.Error(w, http.StatusBadRequest, "refresh_token is required", &response.ErrorDetail{
			Code: "VALIDATION_ERROR",
			Fields: map[string]string{
				"refresh_token": "required",
			},
		})
		return
	}

	res, err := h.authUsecase.RefreshToken(r.Context(), req.RefreshToken)
	if err != nil {
		h.handleAuthError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Token refreshed successfully", res)
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	var req logoutRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil && !errors.Is(err, io.EOF) {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	if err := h.authUsecase.Logout(r.Context(), req.RefreshToken); err != nil {
		h.handleAuthError(w, err)
		return
	}

	response.SuccessMessage(w, http.StatusOK, "Logout successful")
}

func (h *AuthHandler) SwitchCompany(w http.ResponseWriter, r *http.Request) {
	claims, ok := domain.GetAuthContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
			Code: "UNAUTHORIZED",
		})
		return
	}

	var req switchCompanyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	targetCompanyID, err := uuid.Parse(strings.TrimSpace(req.CompanyID))
	if err != nil || targetCompanyID == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Valid company_id is required", &response.ErrorDetail{
			Code: "VALIDATION_ERROR",
			Fields: map[string]string{
				"company_id": "must be a valid UUID",
			},
		})
		return
	}

	res, err := h.authUsecase.SwitchCompany(r.Context(), claims.UserID, targetCompanyID)
	if err != nil {
		h.handleAuthError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Company switched successfully", res)
}

func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	claims, ok := domain.GetAuthContext(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "Authentication required", &response.ErrorDetail{
			Code: "UNAUTHORIZED",
		})
		return
	}

	profile, err := h.authUsecase.GetMe(r.Context(), claims)
	if err != nil {
		h.handleAuthError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "User profile fetched", profile)
}

func (h *AuthHandler) handleAuthError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidCredentials):
		response.Error(w, http.StatusUnauthorized, "Invalid email or password", &response.ErrorDetail{
			Code: "INVALID_CREDENTIALS",
		})
	case errors.Is(err, domain.ErrInvalidRefreshToken):
		response.Error(w, http.StatusUnauthorized, "Invalid or expired refresh token", &response.ErrorDetail{
			Code: "INVALID_REFRESH_TOKEN",
		})
	case errors.Is(err, domain.ErrNoCompanyMembership):
		response.Error(w, http.StatusForbidden, "User is not assigned to any company", &response.ErrorDetail{
			Code: "NO_COMPANY_MEMBERSHIP",
		})
	case errors.Is(err, domain.ErrCompanyAccessDenied):
		response.Error(w, http.StatusForbidden, "User does not have access to the requested company", &response.ErrorDetail{
			Code: "COMPANY_ACCESS_DENIED",
		})
	case errors.Is(err, domain.ErrEmployeeOffboarded):
		response.Error(w, http.StatusForbidden, "Employee account has been deactivated", &response.ErrorDetail{
			Code: "EMPLOYEE_OFFBOARDED",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusUnauthorized, "User account not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}

