package usecase

import (
	"context"
	"strings"

	"github.com/nakama-hris/backend/internal/domain"
)

type VerificationUsecase struct {
	repo domain.VerificationRepository
}

func NewVerificationUsecase(repo domain.VerificationRepository) *VerificationUsecase {
	return &VerificationUsecase{repo: repo}
}

func (u *VerificationUsecase) VerifyByCode(ctx context.Context, code string) (*domain.DocumentVerificationResult, error) {
	trimmed := strings.TrimSpace(code)
	if trimmed == "" || len(trimmed) > 64 || !isSafeVerificationCode(trimmed) {
		return nil, domain.ErrInvalidVerificationCode
	}
	return u.repo.VerifyByCode(ctx, trimmed)
}

func isSafeVerificationCode(code string) bool {
	for _, r := range code {
		isLower := r >= 'a' && r <= 'z'
		isUpper := r >= 'A' && r <= 'Z'
		isDigit := r >= '0' && r <= '9'
		if !isLower && !isUpper && !isDigit && r != '-' && r != '_' {
			return false
		}
	}
	return true
}
