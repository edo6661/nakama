package handler

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type VerifyHandler struct {
	usecase domain.VerificationUsecase
}

func NewVerifyHandler(usecase domain.VerificationUsecase) *VerifyHandler {
	return &VerifyHandler{usecase: usecase}
}

func (h *VerifyHandler) VerifyDocument(w http.ResponseWriter, r *http.Request) {
	code := chi.URLParam(r, "code")
	res, err := h.usecase.VerifyByCode(r.Context(), code)
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrInvalidVerificationCode):
			response.Error(w, http.StatusBadRequest, "Invalid verification code", &response.ErrorDetail{
				Code: "INVALID_VERIFICATION_CODE",
			})
		case errors.Is(err, domain.ErrVerificationCodeNotFound):
			response.Error(w, http.StatusNotFound, "Document verification code not found", &response.ErrorDetail{
				Code: "VERIFICATION_CODE_NOT_FOUND",
			})
		default:
			response.Error(w, http.StatusInternalServerError, "Failed to verify document", &response.ErrorDetail{
				Code: "INTERNAL_ERROR",
			})
		}
		return
	}

	response.Success(w, http.StatusOK, "Document verified", res)
}
