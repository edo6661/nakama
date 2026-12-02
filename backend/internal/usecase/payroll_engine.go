package usecase

import (
	"fmt"
	"math"
	"strings"

	"github.com/nakama-hris/backend/internal/domain"
)

// CalculateEmployeePayslip computes full-month take-home pay, bpjs contributions, and pp 58/2023 pph 21 ter.
func CalculateEmployeePayslip(input domain.PayrollCalculationInput, terRates []domain.Pph21TerRate) (domain.PayrollCalculationResult, error) {
	if err := validatePayrollInput(input); err != nil {
		return domain.PayrollCalculationResult{}, err
	}

	terCategory, err := domain.MapPTKPToTERCategory(input.PTKPStatus)
	if err != nil {
		return domain.PayrollCalculationResult{}, err
	}

	alphaCut := math.Round((input.BasicSalary / float64(input.WorkingDays)) * float64(input.AlphaCount))
	// absence deduction cannot exceed 100% of monthly basic salary
	if alphaCut > input.BasicSalary {
		alphaCut = input.BasicSalary
	}

	// bpjs contributions use fixed monthly wage (basic salary + fixed allowance) before attendance deductions
	bpjsBase := input.BasicSalary + input.FixedAllowance
	bpjsKesBasis := math.Min(bpjsBase, domain.BpjsKesMaxWage)
	bpjsJpBasis := math.Min(bpjsBase, domain.BpjsJpMaxWage)

	bpjsKesEmployeeCut := math.Round(bpjsKesBasis * domain.BpjsKesEmpRate)
	bpjsTkEmployeeCut := math.Round(bpjsBase*domain.BpjsJhtEmpRate + bpjsJpBasis*domain.BpjsJpEmpRate)

	bpjsKesCompRaw := bpjsKesBasis * domain.BpjsKesCompRate
	bpjsJkkRaw := bpjsBase * domain.BpjsJkkRate
	bpjsJkmRaw := bpjsBase * domain.BpjsJkmRate

	// under indonesian pph 21 rules, employer-paid bpjs kesehatan (4%), jkk (0.24%), and jkm (0.30%)
	// are taxable benefit objects added to gross income, while jht and jp employer shares are excluded;
	// round to nearest rupiah for deterministic bracket matching against pp 58/2023 ter thresholds
	taxableGross := math.Round((input.BasicSalary + input.FixedAllowance - alphaCut) + bpjsKesCompRaw + bpjsJkkRaw + bpjsJkmRaw)
	if taxableGross < 0 {
		taxableGross = 0
	}

	terRate, found := findMatchingTERRate(terCategory, taxableGross, terRates)
	if !found {
		return domain.PayrollCalculationResult{}, fmt.Errorf("%w: category %s gross %.2f", domain.ErrTERRateNotFound, terCategory, taxableGross)
	}

	// pph 21 withholding rounds down to whole rupiah per indonesian tax withholding practice
	pph21TerCut := math.Floor(taxableGross * terRate)
	takeHomePay := input.BasicSalary + input.FixedAllowance - alphaCut - bpjsKesEmployeeCut - bpjsTkEmployeeCut - pph21TerCut
	if takeHomePay < 0 {
		takeHomePay = 0
	}

	return domain.PayrollCalculationResult{
		BasicSalary:         input.BasicSalary,
		FixedAllowance:      input.FixedAllowance,
		AlphaCut:            alphaCut,
		BpjsKesEmployeeCut:  bpjsKesEmployeeCut,
		BpjsKesCompanyShare: math.Round(bpjsKesCompRaw),
		BpjsTkEmployeeCut:   bpjsTkEmployeeCut,
		BpjsJhtCompanyShare: math.Round(bpjsBase * domain.BpjsJhtCompRate),
		BpjsJpCompanyShare:  math.Round(bpjsJpBasis * domain.BpjsJpCompRate),
		BpjsJkkCompanyShare: math.Round(bpjsJkkRaw),
		BpjsJkmCompanyShare: math.Round(bpjsJkmRaw),
		TaxableGross:        taxableGross,
		TERCategory:         terCategory,
		TERRate:             terRate,
		Pph21TerCut:         pph21TerCut,
		TakeHomePay:         takeHomePay,
	}, nil
}

func validatePayrollInput(input domain.PayrollCalculationInput) error {
	if input.WorkingDays <= 0 {
		return fmt.Errorf("%w: working_days must be greater than 0", domain.ErrInvalidPayrollInput)
	}
	if !isFiniteNonNegative(input.BasicSalary) {
		return fmt.Errorf("%w: basic_salary must be finite and >= 0", domain.ErrInvalidPayrollInput)
	}
	if !isFiniteNonNegative(input.FixedAllowance) {
		return fmt.Errorf("%w: fixed_allowance must be finite and >= 0", domain.ErrInvalidPayrollInput)
	}
	if input.AlphaCount < 0 {
		return fmt.Errorf("%w: alpha_count must be >= 0", domain.ErrInvalidPayrollInput)
	}
	return nil
}

func isFiniteNonNegative(v float64) bool {
	return !math.IsNaN(v) && !math.IsInf(v, 0) && v >= 0
}

func findMatchingTERRate(category string, taxableGross float64, terRates []domain.Pph21TerRate) (float64, bool) {
	cat := strings.ToUpper(strings.TrimSpace(category))
	for _, r := range terRates {
		if strings.ToUpper(strings.TrimSpace(r.Category)) == cat &&
			r.GrossMin <= taxableGross && taxableGross <= r.GrossMax {
			return r.RatePercentage, true
		}
	}
	return 0, false
}
