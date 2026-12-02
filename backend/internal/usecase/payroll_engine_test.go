package usecase

import (
	"errors"
	"math"
	"testing"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

func testPP58TERRates() []domain.Pph21TerRate {
	return []domain.Pph21TerRate{
		// kategori A
		{Category: "A", GrossMin: 0.00, GrossMax: 5_400_000.00, RatePercentage: 0.0000},
		{Category: "A", GrossMin: 5_400_000.01, GrossMax: 5_650_000.00, RatePercentage: 0.0025},
		{Category: "A", GrossMin: 9_650_000.01, GrossMax: 10_050_000.00, RatePercentage: 0.0200},
		// kategori B
		{Category: "B", GrossMin: 0.00, GrossMax: 6_200_000.00, RatePercentage: 0.0000},
		{Category: "B", GrossMin: 11_250_000.01, GrossMax: 11_600_000.00, RatePercentage: 0.0250},
		{Category: "B", GrossMin: 11_600_000.01, GrossMax: 12_600_000.00, RatePercentage: 0.0300},
		// kategori C
		{Category: "C", GrossMin: 0.00, GrossMax: 6_600_000.00, RatePercentage: 0.0000},
		{Category: "C", GrossMin: 28_100_000.01, GrossMax: 30_100_000.00, RatePercentage: 0.1100},
		{Category: "C", GrossMin: 30_100_000.01, GrossMax: 32_600_000.00, RatePercentage: 0.1200},
		{Category: "C", GrossMin: 1_419_000_000.01, GrossMax: 999_999_999_999.99, RatePercentage: 0.3400},
	}
}

func TestMapPTKPToTERCategory(t *testing.T) {
	tests := []struct {
		name    string
		ptkp    string
		want    string
		wantErr error
	}{
		{name: "TK/0 maps to A", ptkp: "TK/0", want: "A"},
		{name: "TK/1 maps to A", ptkp: "TK/1", want: "A"},
		{name: "K/0 maps to A", ptkp: "K/0", want: "A"},
		{name: "TK/2 maps to B", ptkp: "TK/2", want: "B"},
		{name: "TK/3 maps to B", ptkp: "TK/3", want: "B"},
		{name: "K/1 maps to B", ptkp: "K/1", want: "B"},
		{name: "K/2 maps to B", ptkp: "K/2", want: "B"},
		{name: "K/3 maps to C", ptkp: "K/3", want: "C"},
		{name: "trimmed lowercase PTKP is normalized", ptkp: " k/1 ", want: "B"},
		{name: "invalid PTKP TK/4 rejected", ptkp: "TK/4", wantErr: domain.ErrInvalidPTKPStatus},
		{name: "empty PTKP rejected", ptkp: "", wantErr: domain.ErrInvalidPTKPStatus},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := domain.MapPTKPToTERCategory(tc.ptkp)
			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("expected error %v, got %v", tc.wantErr, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.want {
				t.Fatalf("expected category %q, got %q", tc.want, got)
			}
		})
	}
}

func TestCalculateEmployeePayslip(t *testing.T) {
	rates := testPP58TERRates()
	empID := uuid.New()

	tests := []struct {
		name     string
		input    domain.PayrollCalculationInput
		terRates []domain.Pph21TerRate
		want     domain.PayrollCalculationResult
		wantErr  error
	}{
		{
			name: "low income below PTKP 0% TER bracket",
			input: domain.PayrollCalculationInput{
				EmployeeID:     empID,
				BasicSalary:    4_500_000,
				FixedAllowance: 0,
				PTKPStatus:     "TK/0",
				WorkingDays:    22,
				AlphaCount:     0,
			},
			terRates: rates,
			want: domain.PayrollCalculationResult{
				BasicSalary:         4_500_000,
				FixedAllowance:      0,
				AlphaCut:            0,
				BpjsKesEmployeeCut:  45_000,
				BpjsKesCompanyShare: 180_000,
				BpjsTkEmployeeCut:   135_000, // 2% jht (90.000) + 1% jp (45.000)
				BpjsJhtCompanyShare: 166_500,
				BpjsJpCompanyShare:  90_000,
				BpjsJkkCompanyShare: 10_800,
				BpjsJkmCompanyShare: 13_500,
				TaxableGross:        4_704_300,
				TERCategory:         "A",
				TERRate:             0.0000,
				Pph21TerCut:         0,
				TakeHomePay:         4_320_000,
			},
		},
		{
			name: "middle income with alpha deduction and TER category B",
			input: domain.PayrollCalculationInput{
				EmployeeID:     empID,
				BasicSalary:    10_000_000,
				FixedAllowance: 2_000_000,
				PTKPStatus:     "K/1",
				WorkingDays:    22,
				AlphaCount:     2,
			},
			terRates: rates,
			want: domain.PayrollCalculationResult{
				BasicSalary:         10_000_000,
				FixedAllowance:      2_000_000,
				AlphaCut:            909_091, // round(10_000_000 / 22 * 2)
				BpjsKesEmployeeCut:  120_000, // 1% * 12_000_000
				BpjsKesCompanyShare: 480_000, // 4% * 12_000_000
				BpjsTkEmployeeCut:   345_474, // 2% * 12_000_000 (240_000) + 1% * BpjsJpMaxWage 10_547_400 (105_474)
				BpjsJhtCompanyShare: 444_000,
				BpjsJpCompanyShare:  210_948,
				BpjsJkkCompanyShare: 28_800,
				BpjsJkmCompanyShare: 36_000,
				TaxableGross:        11_635_709, // (12_000_000 - 909_091) + 480_000 + 28_800 + 36_000
				TERCategory:         "B",
				TERRate:             0.0300,
				Pph21TerCut:         349_071, // floor(11_635_709 * 0.03)
				TakeHomePay:         10_276_364,
			},
		},
		{
			name: "executive income above BPJS Kes and BPJS JP caps with TER category C",
			input: domain.PayrollCalculationInput{
				EmployeeID:     empID,
				BasicSalary:    30_000_000,
				FixedAllowance: 0,
				PTKPStatus:     "K/3",
				WorkingDays:    22,
				AlphaCount:     0,
			},
			terRates: rates,
			want: domain.PayrollCalculationResult{
				BasicSalary:         30_000_000,
				FixedAllowance:      0,
				AlphaCut:            0,
				BpjsKesEmployeeCut:  120_000, // capped at 1% * 12_000_000, not 300_000
				BpjsKesCompanyShare: 480_000, // capped at 4% * 12_000_000
				BpjsTkEmployeeCut:   705_474, // 2% * 30_000_000 (600_000) + 1% * BpjsJpMaxWage (105_474)
				BpjsJhtCompanyShare: 1_110_000,
				BpjsJpCompanyShare:  210_948,
				BpjsJkkCompanyShare: 72_000,
				BpjsJkmCompanyShare: 90_000,
				TaxableGross:        30_642_000,
				TERCategory:         "C",
				TERRate:             0.1200,
				Pph21TerCut:         3_677_040, // floor(30_642_000 * 0.12)
				TakeHomePay:         25_497_486,
			},
		},
		{
			name: "top bracket 34% TER category C with BPJS caps",
			input: domain.PayrollCalculationInput{
				EmployeeID:     empID,
				BasicSalary:    1_500_000_000,
				FixedAllowance: 0,
				PTKPStatus:     "K/3",
				WorkingDays:    22,
				AlphaCount:     0,
			},
			terRates: rates,
			want: domain.PayrollCalculationResult{
				BasicSalary:         1_500_000_000,
				FixedAllowance:      0,
				AlphaCut:            0,
				BpjsKesEmployeeCut:  120_000,
				BpjsKesCompanyShare: 480_000,
				BpjsTkEmployeeCut:   30_105_474, // 2% * 1.5B (30M) + 1% * 10_547_400 (105_474)
				BpjsJhtCompanyShare: 55_500_000,
				BpjsJpCompanyShare:  210_948,
				BpjsJkkCompanyShare: 3_600_000,
				BpjsJkmCompanyShare: 4_500_000,
				TaxableGross:        1_508_580_000, // 1.5B + 480_000 + 3_600_000 + 4_500_000
				TERCategory:         "C",
				TERRate:             0.3400,
				Pph21TerCut:         512_917_200, // floor(1_508_580_000 * 0.34)
				TakeHomePay:         956_857_326,
			},
		},
		{
			name: "zero basic salary with fixed allowance and alpha does not deduct allowance",
			input: domain.PayrollCalculationInput{
				EmployeeID:     empID,
				BasicSalary:    0,
				FixedAllowance: 5_200_000,
				PTKPStatus:     "TK/1",
				WorkingDays:    22,
				AlphaCount:     3,
			},
			terRates: rates,
			want: domain.PayrollCalculationResult{
				BasicSalary:         0,
				FixedAllowance:      5_200_000,
				AlphaCut:            0,
				BpjsKesEmployeeCut:  52_000,
				BpjsKesCompanyShare: 208_000,
				BpjsTkEmployeeCut:   156_000,
				BpjsJhtCompanyShare: 192_400,
				BpjsJpCompanyShare:  104_000,
				BpjsJkkCompanyShare: 12_480,
				BpjsJkmCompanyShare: 15_600,
				TaxableGross:        5_436_080, // crosses 5_400_000 due to employer bpjs kes + jkk + jkm -> 0.25%
				TERCategory:         "A",
				TERRate:             0.0025,
				Pph21TerCut:         13_590, // floor(5_436_080 * 0.0025) = floor(13590.2)
				TakeHomePay:         4_978_410,
			},
		},
		{
			name: "full month alpha caps alpha cut at basic salary and floors take home pay at zero",
			input: domain.PayrollCalculationInput{
				EmployeeID:     empID,
				BasicSalary:    5_000_000,
				FixedAllowance: 0,
				PTKPStatus:     "TK/0",
				WorkingDays:    22,
				AlphaCount:     25,
			},
			terRates: rates,
			want: domain.PayrollCalculationResult{
				BasicSalary:         5_000_000,
				FixedAllowance:      0,
				AlphaCut:            5_000_000,
				BpjsKesEmployeeCut:  50_000,
				BpjsKesCompanyShare: 200_000,
				BpjsTkEmployeeCut:   150_000,
				BpjsJhtCompanyShare: 185_000,
				BpjsJpCompanyShare:  100_000,
				BpjsJkkCompanyShare: 12_000,
				BpjsJkmCompanyShare: 15_000,
				TaxableGross:        227_000,
				TERCategory:         "A",
				TERRate:             0.0000,
				Pph21TerCut:         0,
				TakeHomePay:         0,
			},
		},
		{
			name: "error when working days is zero",
			input: domain.PayrollCalculationInput{
				EmployeeID:  empID,
				BasicSalary: 5_000_000,
				PTKPStatus:  "TK/0",
				WorkingDays: 0,
			},
			terRates: rates,
			wantErr:  domain.ErrInvalidPayrollInput,
		},
		{
			name: "error when working days is negative",
			input: domain.PayrollCalculationInput{
				EmployeeID:  empID,
				BasicSalary: 5_000_000,
				PTKPStatus:  "TK/0",
				WorkingDays: -5,
			},
			terRates: rates,
			wantErr:  domain.ErrInvalidPayrollInput,
		},
		{
			name: "error when basic salary is negative",
			input: domain.PayrollCalculationInput{
				EmployeeID:  empID,
				BasicSalary: -1,
				PTKPStatus:  "TK/0",
				WorkingDays: 22,
			},
			terRates: rates,
			wantErr:  domain.ErrInvalidPayrollInput,
		},
		{
			name: "error when basic salary is NaN",
			input: domain.PayrollCalculationInput{
				EmployeeID:  empID,
				BasicSalary: math.NaN(),
				PTKPStatus:  "TK/0",
				WorkingDays: 22,
			},
			terRates: rates,
			wantErr:  domain.ErrInvalidPayrollInput,
		},
		{
			name: "error when fixed allowance is negative",
			input: domain.PayrollCalculationInput{
				EmployeeID:     empID,
				BasicSalary:    5_000_000,
				FixedAllowance: -100,
				PTKPStatus:     "TK/0",
				WorkingDays:    22,
			},
			terRates: rates,
			wantErr:  domain.ErrInvalidPayrollInput,
		},
		{
			name: "error when alpha count is negative",
			input: domain.PayrollCalculationInput{
				EmployeeID:  empID,
				BasicSalary: 5_000_000,
				PTKPStatus:  "TK/0",
				WorkingDays: 22,
				AlphaCount:  -1,
			},
			terRates: rates,
			wantErr:  domain.ErrInvalidPayrollInput,
		},
		{
			name: "error when PTKP status is invalid",
			input: domain.PayrollCalculationInput{
				EmployeeID:  empID,
				BasicSalary: 5_000_000,
				PTKPStatus:  "INVALID",
				WorkingDays: 22,
			},
			terRates: rates,
			wantErr:  domain.ErrInvalidPTKPStatus,
		},
		{
			name: "error when matching TER rate is not found",
			input: domain.PayrollCalculationInput{
				EmployeeID:  empID,
				BasicSalary: 5_000_000,
				PTKPStatus:  "TK/0",
				WorkingDays: 22,
			},
			terRates: nil,
			wantErr:  domain.ErrTERRateNotFound,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := CalculateEmployeePayslip(tc.input, tc.terRates)
			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("expected error %v, got %v", tc.wantErr, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.want {
				t.Fatalf("mismatch:\ngot:  %+v\nwant: %+v", got, tc.want)
			}
		})
	}
}
