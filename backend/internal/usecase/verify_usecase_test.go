package usecase

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"time"

	"github.com/nakama-hris/backend/internal/domain"
)

type stubVerificationRepo struct {
	res *domain.DocumentVerificationResult
	err error
}

func (s *stubVerificationRepo) VerifyByCode(_ context.Context, _ string) (*domain.DocumentVerificationResult, error) {
	return s.res, s.err
}

func TestVerificationUsecase_VerifyByCode(t *testing.T) {
	now := time.Date(2026, 11, 30, 17, 30, 0, 0, time.UTC)
	period := "November 2026"
	uc := NewVerificationUsecase(&stubVerificationRepo{
		res: &domain.DocumentVerificationResult{
			Valid:         true,
			DocumentType:  domain.DocumentTypePayslip,
			CompanyName:   "PT Nakama Teknologi Indonesia",
			RecipientName: "Budi Santoso",
			IssuedAt:      &now,
			PeriodLabel:   &period,
		},
	})

	if _, err := uc.VerifyByCode(context.Background(), "   "); !errors.Is(err, domain.ErrInvalidVerificationCode) {
		t.Fatalf("expected ErrInvalidVerificationCode for empty code, got %v", err)
	}
	if _, err := uc.VerifyByCode(context.Background(), "bad/code"); !errors.Is(err, domain.ErrInvalidVerificationCode) {
		t.Fatalf("expected ErrInvalidVerificationCode for unsafe chars, got %v", err)
	}

	res, err := uc.VerifyByCode(context.Background(), "550e8400-e29b-41d4-a716-446655440000")
	if err != nil {
		t.Fatalf("expected nil error, got %v", err)
	}
	if !res.Valid || res.DocumentType != domain.DocumentTypePayslip || res.CompanyName == "" {
		t.Fatalf("unexpected verification result: %+v", res)
	}
}

func TestPDFGeneratorsWithQRCode(t *testing.T) {
	code := "550e8400-e29b-41d4-a716-446655440000"
	now := time.Date(2026, 11, 30, 17, 30, 0, 0, time.UTC)

	payslipGen := NewPayslipPDFGenerator("https://hris.example.com")
	payslipBytes, err := payslipGen.Generate(domain.PayslipDetail{
		CompanyName:      "PT Nakama Teknologi Indonesia",
		PeriodMonth:      11,
		PeriodYear:       2026,
		EmployeeNIK:      "NKM-001",
		EmployeeName:     "Budi Santoso",
		DepartmentName:   "Engineering",
		PositionName:     "Software Engineer",
		PTKPStatus:       "TK/0",
		WorkingDays:      22,
		BasicSalary:      10000000,
		Allowance:        2000000,
		TakeHomePay:      11000000,
		VerificationCode: &code,
	}, now)
	if err != nil {
		t.Fatalf("payslip pdf generate error: %v", err)
	}
	if !bytes.HasPrefix(payslipBytes, []byte("%PDF-")) {
		t.Fatalf("expected valid PDF header for payslip")
	}

	offeringGen := NewOfferingPDFGenerator("https://hris.example.com")
	offeringBytes, err := offeringGen.Generate(OfferingLetterData{
		CompanyName:          "PT Nakama Teknologi Indonesia",
		CompanyCode:          "NAKAMA",
		ApplicantName:        "Maya Kusuma",
		ApplicantEmail:       "maya@example.com",
		PositionTitle:        "Senior Full-Stack Engineer",
		StartDate:            "2026-12-15",
		BasicSalary:          15000000,
		FixedAllowance:       2500000,
		ConfirmationDeadline: "2026-12-08",
		IssuedAt:             now,
		VerificationCode:     &code,
	})
	if err != nil {
		t.Fatalf("offering pdf generate error: %v", err)
	}
	if !bytes.HasPrefix(offeringBytes, []byte("%PDF-")) {
		t.Fatalf("expected valid PDF header for offering letter")
	}
}
