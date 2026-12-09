package domain

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	// perpres 64/2020 caps bpjs kesehatan monthly wage basis at rp 12.000.000
	BpjsKesMaxWage  = 12_000_000.0
	BpjsKesEmpRate  = 0.01 // 1% borne by employee per perpres 64/2020
	BpjsKesCompRate = 0.04 // 4% borne by employer per perpres 64/2020 and taxed as income object

	// jht has no statutory wage cap (pp 46/2015)
	BpjsJhtEmpRate  = 0.02  // 2% borne by employee
	BpjsJhtCompRate = 0.037 // 3.7% borne by employer

	// official bpjs ketenagakerjaan jaminan pensiun wage cap for 2025/2026 period (pp 45/2015 annual adjustment)
	BpjsJpMaxWage  = 10_547_400.0
	BpjsJpEmpRate  = 0.01 // 1% borne by employee up to BpjsJpMaxWage
	BpjsJpCompRate = 0.02 // 2% borne by employer up to BpjsJpMaxWage

	// jkk (lowest risk tier 0.24%) and jkm (0.30%) are fully employer-paid and included in pph 21 taxable gross
	BpjsJkkRate = 0.0024
	BpjsJkmRate = 0.0030
)

// BpjsCappedBases applies the kesehatan (perpres 64/2020) and jp (pp 45/2015) wage caps to the fixed monthly wage.
func BpjsCappedBases(fixedMonthlyWage float64) (kesBasis, jpBasis float64) {
	return math.Min(fixedMonthlyWage, BpjsKesMaxWage), math.Min(fixedMonthlyWage, BpjsJpMaxWage)
}

const (
	TERCategoryA = "A"
	TERCategoryB = "B"
	TERCategoryC = "C"
)

const (
	PayrollStatusDraft        = "DRAFT"
	PayrollStatusCalculated   = "CALCULATED"
	PayrollStatusReviewedByHC = "REVIEWED_BY_HC"
	PayrollStatusFinalized    = "FINALIZED"
)

var (
	ErrInvalidPTKPStatus          = errors.New("invalid ptkp status")
	ErrInvalidPayrollInput        = errors.New("invalid payroll calculation input")
	ErrTERRateNotFound            = errors.New("matching pph21 ter rate bracket not found")
	ErrPayrollPeriodNotFound      = errors.New("payroll period not found")
	ErrPayrollPeriodAlreadyExists = errors.New("payroll period already exists for this month and year")
	ErrPayrollPeriodLocked        = errors.New("finalized payroll period cannot be modified")
	ErrPayrollInvalidTransition   = errors.New("invalid payroll period status transition")
	ErrPayslipNotFound            = errors.New("payslip not found")
	ErrPayslipPDFNotFound         = errors.New("payslip pdf has not been generated yet")
)

type Pph21TerRate struct {
	ID             uuid.UUID `json:"id"`
	Category       string    `json:"category"`
	GrossMin       float64   `json:"gross_min"`
	GrossMax       float64   `json:"gross_max"`
	RatePercentage float64   `json:"rate_percentage"`
}

type PayrollPeriod struct {
	ID          uuid.UUID  `json:"id"`
	CompanyID   uuid.UUID  `json:"company_id"`
	PeriodMonth int        `json:"period_month"`
	PeriodYear  int        `json:"period_year"`
	TotalGross  float64    `json:"total_gross"`
	TotalNet    float64    `json:"total_net"`
	Status      string     `json:"status"`
	FinalizedAt *time.Time `json:"finalized_at"`
	CreatedAt   time.Time  `json:"created_at"`
}

type Payslip struct {
	ID              uuid.UUID `json:"id"`
	CompanyID       uuid.UUID `json:"company_id"`
	PayrollPeriodID uuid.UUID `json:"payroll_period_id"`
	EmployeeID      uuid.UUID `json:"employee_id"`
	EmployeeNIK     string    `json:"employee_nik,omitempty"`
	EmployeeName    string    `json:"employee_name,omitempty"`
	BasicSalary     float64   `json:"basic_salary"`
	Allowance       float64   `json:"allowance"`
	WorkingDays     int       `json:"working_days"`
	AlphaCount      int       `json:"alpha_count"`
	AlphaCut        float64   `json:"alpha_cut"`
	BpjsKesCut      float64   `json:"bpjs_kes_cut"`
	BpjsTkCut       float64   `json:"bpjs_tk_cut"`
	Pph21TerCut     float64   `json:"pph21_ter_cut"`
	TakeHomePay     float64   `json:"take_home_pay"`
	PayslipPDFURL   *string   `json:"payslip_pdf_url"`
	CreatedAt       time.Time `json:"created_at"`
	// formula snapshot; nil only for slips calculated before migration 000014
	TaxableGross *float64 `json:"taxable_gross"`
	TERCategory  *string  `json:"ter_category"`
	TERRate      *float64 `json:"ter_rate"`
	PTKPStatus   *string  `json:"ptkp_status"`
	BpjsKesBasis *float64 `json:"bpjs_kes_basis"`
	BpjsJpBasis  *float64 `json:"bpjs_jp_basis"`
}

type PayrollCalculationInput struct {
	EmployeeID     uuid.UUID `json:"employee_id"`
	BasicSalary    float64   `json:"basic_salary"`
	FixedAllowance float64   `json:"fixed_allowance"`
	PTKPStatus     string    `json:"ptkp_status"`
	WorkingDays    int       `json:"working_days"`
	AlphaCount     int       `json:"alpha_count"`
}

type PayrollCalculationResult struct {
	BasicSalary         float64 `json:"basic_salary"`
	FixedAllowance      float64 `json:"fixed_allowance"`
	AlphaCut            float64 `json:"alpha_cut"`
	BpjsKesEmployeeCut  float64 `json:"bpjs_kes_employee_cut"`
	BpjsKesCompanyShare float64 `json:"bpjs_kes_company_share"`
	BpjsTkEmployeeCut   float64 `json:"bpjs_tk_employee_cut"`
	BpjsJhtCompanyShare float64 `json:"bpjs_jht_company_share"`
	BpjsJpCompanyShare  float64 `json:"bpjs_jp_company_share"`
	BpjsJkkCompanyShare float64 `json:"bpjs_jkk_company_share"`
	BpjsJkmCompanyShare float64 `json:"bpjs_jkm_company_share"`
	TaxableGross        float64 `json:"taxable_gross"`
	TERCategory         string  `json:"ter_category"`
	TERRate             float64 `json:"ter_rate"`
	Pph21TerCut         float64 `json:"pph21_ter_cut"`
	TakeHomePay         float64 `json:"take_home_pay"`
}

// map ptkp status to pp 58/2023 monthly ter category (A, B, or C)
func MapPTKPToTERCategory(ptkp string) (string, error) {
	normalized := strings.ToUpper(strings.TrimSpace(ptkp))
	switch normalized {
	case "TK/0", "TK/1", "K/0":
		return TERCategoryA, nil
	case "TK/2", "TK/3", "K/1", "K/2":
		return TERCategoryB, nil
	case "K/3":
		return TERCategoryC, nil
	default:
		return "", fmt.Errorf("%w: %q", ErrInvalidPTKPStatus, ptkp)
	}
}

type PayslipDetail struct {
	ID                uuid.UUID  `json:"id"`
	CompanyID         uuid.UUID  `json:"company_id"`
	PayrollPeriodID   uuid.UUID  `json:"payroll_period_id"`
	EmployeeID        uuid.UUID  `json:"employee_id"`
	UserID                uuid.UUID  `json:"-"`
	CompanyName           string     `json:"company_name,omitempty"`
	CompanyLogoURL        *string    `json:"-"`
	CompanyAddress        *string    `json:"company_address,omitempty"`
	CompanyTaxID          *string    `json:"company_tax_id,omitempty"`
	CompanySignatoryName  *string    `json:"company_signatory_name,omitempty"`
	CompanySignatoryTitle *string    `json:"company_signatory_title,omitempty"`
	CompanyBrandColor     *string    `json:"company_brand_color,omitempty"`
	CompanyLogoBytes      []byte     `json:"-"`
	CompanyLogoType       string     `json:"-"`
	PeriodMonth       int        `json:"period_month,omitempty"`
	PeriodYear        int        `json:"period_year,omitempty"`
	PeriodStatus      string     `json:"period_status,omitempty"`
	FinalizedAt       *time.Time `json:"finalized_at,omitempty"`
	EmployeeNIK       string     `json:"employee_nik"`
	EmployeeName      string     `json:"employee_name"`
	DepartmentName    string     `json:"department_name,omitempty"`
	PositionName      string     `json:"position_name,omitempty"`
	PTKPStatus        string     `json:"ptkp_status,omitempty"`
	BankName          *string    `json:"bank_name,omitempty"`
	BankAccountNumber *string    `json:"bank_account_number,omitempty"`
	NPWP              *string    `json:"npwp,omitempty"`
	BasicSalary       float64    `json:"basic_salary"`
	Allowance         float64    `json:"allowance"`
	WorkingDays       int        `json:"working_days"`
	AlphaCount        int        `json:"alpha_count"`
	AlphaCut          float64    `json:"alpha_cut"`
	BpjsKesCut        float64    `json:"bpjs_kes_cut"`
	BpjsTkCut         float64    `json:"bpjs_tk_cut"`
	Pph21TerCut       float64    `json:"pph21_ter_cut"`
	TakeHomePay       float64    `json:"take_home_pay"`
	PayslipPDFURL     *string    `json:"payslip_pdf_url"`
	VerificationCode  *string    `json:"verification_code,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
	// formula snapshot (ptkp_status above prefers the snapshot too); null for pre-snapshot slips
	TaxableGross *float64 `json:"taxable_gross"`
	TERCategory  *string  `json:"ter_category"`
	TERRate      *float64 `json:"ter_rate"`
	BpjsKesBasis *float64 `json:"bpjs_kes_basis"`
	BpjsJpBasis  *float64 `json:"bpjs_jp_basis"`
}

type PayrollPeriodDetail struct {
	Period   PayrollPeriod   `json:"period"`
	Payslips []PayslipDetail `json:"payslips"`
}

type PayslipDownloadURL struct {
	URL       string `json:"url"`
	ExpiresIn int64  `json:"expires_in"`
}

type EmployeePayrollInput struct {
	EmployeeID     uuid.UUID
	UserID         uuid.UUID
	NIK            string
	FullName       string
	BasicSalary    float64
	FixedAllowance float64
	PTKPStatus     string
	AlphaCount     int
}

type PayrollRepository interface {
	ListTERRates(ctx context.Context) ([]Pph21TerRate, error)
	CreatePeriod(ctx context.Context, companyID uuid.UUID, month, year int) (*PayrollPeriod, error)
	GetPeriodByID(ctx context.Context, companyID, periodID uuid.UUID) (*PayrollPeriod, error)
	ListPeriods(ctx context.Context, companyID uuid.UUID) ([]PayrollPeriod, error)
	DeleteDraftPeriod(ctx context.Context, companyID, periodID uuid.UUID) error
	GetCompanyWorkDaysAndHolidays(ctx context.Context, companyID uuid.UUID, startDate, endDate string) (int, []time.Time, error)
	GetEmployeePayrollInputs(ctx context.Context, companyID uuid.UUID, month, year int) ([]EmployeePayrollInput, error)
	SaveCalculatedPayslipsTx(ctx context.Context, companyID, periodID uuid.UUID, payslips []Payslip, totalGross, totalNet float64) (*PayrollPeriod, error)
	GetPayslipsByPeriod(ctx context.Context, companyID, periodID uuid.UUID) ([]PayslipDetail, error)
	MarkPeriodReviewed(ctx context.Context, companyID, periodID uuid.UUID) (*PayrollPeriod, error)
	FinalizePeriodTx(ctx context.Context, companyID, periodID uuid.UUID, finalizedAt time.Time, pdfURLMap, verificationCodeMap map[uuid.UUID]string) (*PayrollPeriod, error)
	GetPayslipByID(ctx context.Context, companyID, periodID, payslipID uuid.UUID) (*PayslipDetail, error)
	ListMyPayslips(ctx context.Context, companyID, employeeID uuid.UUID) ([]PayslipDetail, error)
	GetMyPayslipByID(ctx context.Context, companyID, employeeID, payslipID uuid.UUID) (*PayslipDetail, error)
}

type PayrollUsecase interface {
	CreatePeriod(ctx context.Context, month, year int) (*PayrollPeriod, error)
	ListPeriods(ctx context.Context) ([]PayrollPeriod, error)
	GetPeriodDetail(ctx context.Context, periodID uuid.UUID) (*PayrollPeriodDetail, error)
	DeleteDraftPeriod(ctx context.Context, periodID uuid.UUID) error
	CalculatePeriod(ctx context.Context, periodID uuid.UUID) (*PayrollPeriodDetail, error)
	ReviewPeriod(ctx context.Context, periodID uuid.UUID) (*PayrollPeriod, error)
	FinalizePeriod(ctx context.Context, periodID uuid.UUID) (*PayrollPeriod, error)
	GetPayslipDownloadURL(ctx context.Context, periodID, payslipID uuid.UUID) (*PayslipDownloadURL, error)
	ListMyPayslips(ctx context.Context) ([]PayslipDetail, error)
	GetMyPayslipByID(ctx context.Context, payslipID uuid.UUID) (*PayslipDetail, error)
	GetMyPayslipDownloadURL(ctx context.Context, payslipID uuid.UUID) (*PayslipDownloadURL, error)
}
