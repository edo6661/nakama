package domain

import (
	"context"
	"errors"
	"time"
)

const (
	DocumentTypePayslip        = "PAYSLIP"
	DocumentTypeOfferingLetter = "OFFERING_LETTER"
)

var (
	ErrVerificationCodeNotFound = errors.New("verification code not found")
	ErrInvalidVerificationCode  = errors.New("invalid verification code")
)

// DocumentVerificationResult contains strictly non-sensitive metadata for public QR verification.
type DocumentVerificationResult struct {
	Valid         bool       `json:"valid"`
	DocumentType  string     `json:"document_type"`
	CompanyName   string     `json:"company_name"`
	RecipientName string     `json:"recipient_name"`
	IssuedAt      *time.Time `json:"issued_at"`
	PeriodLabel   *string    `json:"period_label,omitempty"`
	PositionTitle *string    `json:"position_title,omitempty"`
}

type VerificationRepository interface {
	VerifyByCode(ctx context.Context, code string) (*DocumentVerificationResult, error)
}

type VerificationUsecase interface {
	VerifyByCode(ctx context.Context, code string) (*DocumentVerificationResult, error)
}
