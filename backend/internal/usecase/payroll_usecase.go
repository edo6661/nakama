package usecase

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	payrollTimezone     = "Asia/Jakarta"
	presignedPayslipTTL = 15 * time.Minute
)

type PayrollUsecase struct {
	repo         domain.PayrollRepository
	employeeRepo domain.EmployeeRepository
	storage      domain.StorageService
	audit        domain.AuditService
	notifier     domain.NotificationService
	pdfGen       *PayslipPDFGenerator
	wibLoc       *time.Location
}

var _ domain.PayrollUsecase = (*PayrollUsecase)(nil)

func NewPayrollUsecase(
	repo domain.PayrollRepository,
	employeeRepo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
	notifier domain.NotificationService,
	pdfGen *PayslipPDFGenerator,
) *PayrollUsecase {
	loc, err := time.LoadLocation(payrollTimezone)
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	if pdfGen == nil {
		pdfGen = NewPayslipPDFGenerator()
	}
	return &PayrollUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		storage:      storage,
		audit:        audit,
		notifier:     notifier,
		pdfGen:       pdfGen,
		wibLoc:       loc,
	}
}

func (u *PayrollUsecase) CreatePeriod(ctx context.Context, month, year int) (*domain.PayrollPeriod, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	if month < 1 || month > 12 {
		fields["period_month"] = "must be between 1 and 12"
	}
	if year < 2000 || year > 2100 {
		fields["period_year"] = "must be between 2000 and 2100"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	period, err := u.repo.CreatePeriod(ctx, companyID, month, year)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_PAYROLL_PERIOD", "payroll_periods", period.ID, map[string]any{
		"period_month": period.PeriodMonth,
		"period_year":  period.PeriodYear,
	})
	return period, nil
}

func (u *PayrollUsecase) ListPeriods(ctx context.Context) ([]domain.PayrollPeriod, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListPeriods(ctx, companyID)
}

func (u *PayrollUsecase) GetPeriodDetail(ctx context.Context, periodID uuid.UUID) (*domain.PayrollPeriodDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if periodID == uuid.Nil {
		return nil, domain.ErrPayrollPeriodNotFound
	}

	period, err := u.repo.GetPeriodByID(ctx, companyID, periodID)
	if err != nil {
		return nil, err
	}

	payslips, err := u.repo.GetPayslipsByPeriod(ctx, companyID, periodID)
	if err != nil {
		return nil, err
	}

	return &domain.PayrollPeriodDetail{
		Period:   *period,
		Payslips: payslips,
	}, nil
}

func (u *PayrollUsecase) DeleteDraftPeriod(ctx context.Context, periodID uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if periodID == uuid.Nil {
		return domain.ErrPayrollPeriodNotFound
	}

	// snapshot label before hard delete; the period row is gone afterwards
	var payload map[string]any
	if period, lookupErr := u.repo.GetPeriodByID(ctx, companyID, periodID); lookupErr == nil && period != nil {
		payload = map[string]any{
			"period_label": fmt.Sprintf("%04d-%02d", period.PeriodYear, period.PeriodMonth),
			"period_month": period.PeriodMonth,
			"period_year":  period.PeriodYear,
			"status":       period.Status,
		}
	}

	if err := u.repo.DeleteDraftPeriod(ctx, companyID, periodID); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_PAYROLL_PERIOD", "payroll_periods", periodID, payload)
	return nil
}

func (u *PayrollUsecase) CalculatePeriod(ctx context.Context, periodID uuid.UUID) (*domain.PayrollPeriodDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if periodID == uuid.Nil {
		return nil, domain.ErrPayrollPeriodNotFound
	}

	period, err := u.repo.GetPeriodByID(ctx, companyID, periodID)
	if err != nil {
		return nil, err
	}

	if period.Status == domain.PayrollStatusFinalized {
		return nil, domain.ErrPayrollPeriodLocked
	}
	if period.Status != domain.PayrollStatusDraft &&
		period.Status != domain.PayrollStatusCalculated &&
		period.Status != domain.PayrollStatusReviewedByHC {
		return nil, domain.ErrPayrollInvalidTransition
	}

	// reuse scope 15 working-days calculator for full calendar month [1st .. last day]
	startDate := time.Date(period.PeriodYear, time.Month(period.PeriodMonth), 1, 0, 0, 0, 0, u.wibLoc)
	endDate := startDate.AddDate(0, 1, -1)

	workDaysPerWeek, holidays, err := u.repo.GetCompanyWorkDaysAndHolidays(
		ctx,
		companyID,
		domain.FormatLeaveDate(startDate),
		domain.FormatLeaveDate(endDate),
	)
	if err != nil {
		return nil, err
	}

	effectiveWorkingDays, err := domain.CalculateEffectiveWorkingDays(startDate, endDate, workDaysPerWeek, holidays)
	if err != nil {
		return nil, mapWorkingDaysError(err)
	}

	terRates, err := u.repo.ListTERRates(ctx)
	if err != nil {
		return nil, err
	}

	inputs, err := u.repo.GetEmployeePayrollInputs(ctx, companyID, period.PeriodMonth, period.PeriodYear)
	if err != nil {
		return nil, err
	}

	payslips := make([]domain.Payslip, 0, len(inputs))
	var totalGross, totalNet float64

	for _, emp := range inputs {
		input := domain.PayrollCalculationInput{
			EmployeeID:     emp.EmployeeID,
			BasicSalary:    emp.BasicSalary,
			FixedAllowance: emp.FixedAllowance,
			PTKPStatus:     emp.PTKPStatus,
			WorkingDays:    effectiveWorkingDays,
			AlphaCount:     emp.AlphaCount,
		}
		res, calcErr := CalculateEmployeePayslip(input, terRates)
		if calcErr != nil {
			return nil, fmt.Errorf("calculate payslip for %s (%s): %w", emp.FullName, emp.NIK, calcErr)
		}

		totalGross += res.BasicSalary + res.FixedAllowance
		totalNet += res.TakeHomePay

		payslips = append(payslips, NewCalculatedPayslip(companyID, period.ID, input, res))
	}

	updatedPeriod, err := u.repo.SaveCalculatedPayslipsTx(ctx, companyID, period.ID, payslips, totalGross, totalNet)
	if err != nil {
		return nil, err
	}

	details, err := u.repo.GetPayslipsByPeriod(ctx, companyID, period.ID)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CALCULATE_PAYROLL_PERIOD", "payroll_periods", updatedPeriod.ID, map[string]any{
		"period_month":   updatedPeriod.PeriodMonth,
		"period_year":    updatedPeriod.PeriodYear,
		"working_days":   effectiveWorkingDays,
		"employee_count": len(details),
		"total_gross":    updatedPeriod.TotalGross,
		"total_net":      updatedPeriod.TotalNet,
	})

	return &domain.PayrollPeriodDetail{
		Period:   *updatedPeriod,
		Payslips: details,
	}, nil
}

// NewCalculatedPayslip maps engine output to a payslip row, freezing the formula inputs shown in the breakdown.
func NewCalculatedPayslip(
	companyID, periodID uuid.UUID,
	input domain.PayrollCalculationInput,
	res domain.PayrollCalculationResult,
) domain.Payslip {
	kesBasis, jpBasis := domain.BpjsCappedBases(res.BasicSalary + res.FixedAllowance)
	taxableGross := res.TaxableGross
	terCategory := res.TERCategory
	terRate := res.TERRate
	ptkp := strings.ToUpper(strings.TrimSpace(input.PTKPStatus))

	return domain.Payslip{
		CompanyID:       companyID,
		PayrollPeriodID: periodID,
		EmployeeID:      input.EmployeeID,
		BasicSalary:     res.BasicSalary,
		Allowance:       res.FixedAllowance,
		WorkingDays:     input.WorkingDays,
		AlphaCount:      input.AlphaCount,
		AlphaCut:        res.AlphaCut,
		BpjsKesCut:      res.BpjsKesEmployeeCut,
		BpjsTkCut:       res.BpjsTkEmployeeCut,
		Pph21TerCut:     res.Pph21TerCut,
		TakeHomePay:     res.TakeHomePay,
		TaxableGross:    &taxableGross,
		TERCategory:     &terCategory,
		TERRate:         &terRate,
		PTKPStatus:      &ptkp,
		BpjsKesBasis:    &kesBasis,
		BpjsJpBasis:     &jpBasis,
	}
}

func (u *PayrollUsecase) ReviewPeriod(ctx context.Context, periodID uuid.UUID) (*domain.PayrollPeriod, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if periodID == uuid.Nil {
		return nil, domain.ErrPayrollPeriodNotFound
	}

	updated, err := u.repo.MarkPeriodReviewed(ctx, companyID, periodID)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "REVIEW_PAYROLL_PERIOD", "payroll_periods", updated.ID, map[string]any{
		"period_month": updated.PeriodMonth,
		"period_year":  updated.PeriodYear,
		"status":       updated.Status,
	})
	return updated, nil
}

func (u *PayrollUsecase) FinalizePeriod(ctx context.Context, periodID uuid.UUID) (*domain.PayrollPeriod, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if periodID == uuid.Nil {
		return nil, domain.ErrPayrollPeriodNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	period, err := u.repo.GetPeriodByID(ctx, companyID, periodID)
	if err != nil {
		return nil, err
	}
	if period.Status == domain.PayrollStatusFinalized {
		return nil, domain.ErrPayrollPeriodLocked
	}
	if period.Status != domain.PayrollStatusReviewedByHC {
		return nil, domain.ErrPayrollInvalidTransition
	}

	payslips, err := u.repo.GetPayslipsByPeriod(ctx, companyID, periodID)
	if err != nil {
		return nil, err
	}

	issuedAt := time.Now().In(u.wibLoc)
	pdfURLMap := make(map[uuid.UUID]string, len(payslips))
	verificationCodeMap := make(map[uuid.UUID]string, len(payslips))
	uploadedKeys := make([]string, 0, len(payslips))

	var logoBytes []byte
	var logoType string
	if len(payslips) > 0 {
		logoBytes, logoType = fetchPDFLogo(ctx, u.storage, payslips[0].CompanyLogoURL)
	}

	for _, ps := range payslips {
		code := ""
		if ps.VerificationCode != nil && strings.TrimSpace(*ps.VerificationCode) != "" {
			code = strings.TrimSpace(*ps.VerificationCode)
		} else {
			code = generateVerificationCode()
		}
		ps.VerificationCode = &code
		verificationCodeMap[ps.ID] = code

		ps.CompanyLogoBytes = logoBytes
		ps.CompanyLogoType = logoType
		pdfBytes, genErr := u.pdfGen.Generate(ps, issuedAt)
		if genErr != nil {
			u.cleanupUploadedKeys(ctx, uploadedKeys)
			return nil, fmt.Errorf("generate pdf for payslip %s: %w", ps.ID, genErr)
		}

		key := u.storage.BuildObjectKey(companyID, domain.FolderPayslip, "pdf")
		uploadedKey, uploadErr := u.storage.Upload(
			ctx,
			key,
			bytes.NewReader(pdfBytes),
			"application/pdf",
			int64(len(pdfBytes)),
		)
		if uploadErr != nil {
			u.cleanupUploadedKeys(ctx, uploadedKeys)
			return nil, fmt.Errorf("upload payslip pdf %s: %w", ps.ID, uploadErr)
		}

		uploadedKeys = append(uploadedKeys, uploadedKey)
		pdfURLMap[ps.ID] = uploadedKey
	}

	finalized, err := u.repo.FinalizePeriodTx(ctx, companyID, periodID, issuedAt, pdfURLMap, verificationCodeMap)
	if err != nil {
		u.cleanupUploadedKeys(ctx, uploadedKeys)
		return nil, err
	}

	// notify each employee in-app; notification errors are non-fatal after immutable commit
	if u.notifier != nil {
		link := "/payroll/my-payslips"
		monthName := englishMonthName(finalized.PeriodMonth)
		for _, ps := range payslips {
			if ps.UserID == uuid.Nil {
				continue
			}
			_, _ = u.notifier.Notify(ctx, domain.CreateNotificationInput{
				CompanyID: companyID,
				UserID:    ps.UserID,
				Title:     "Payslip Published",
				Message:   fmt.Sprintf("Your payslip for %s %d has been finalized and is ready to view.", monthName, finalized.PeriodYear),
				Type:      domain.NotificationTypePayslipPublished,
				LinkPath:  &link,
			})
		}
	}

	u.recordAudit(ctx, "FINALIZE_PAYROLL_PERIOD", "payroll_periods", finalized.ID, map[string]any{
		"period_month":  finalized.PeriodMonth,
		"period_year":   finalized.PeriodYear,
		"payslip_count": len(payslips),
		"total_gross":   finalized.TotalGross,
		"total_net":     finalized.TotalNet,
		"finalized_at":  issuedAt.Format(time.RFC3339),
	})

	return finalized, nil
}

func (u *PayrollUsecase) GetPayslipDownloadURL(ctx context.Context, periodID, payslipID uuid.UUID) (*domain.PayslipDownloadURL, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if periodID == uuid.Nil {
		return nil, domain.ErrPayrollPeriodNotFound
	}
	if payslipID == uuid.Nil {
		return nil, domain.ErrPayslipNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	ps, err := u.repo.GetPayslipByID(ctx, companyID, periodID, payslipID)
	if err != nil {
		return nil, err
	}
	if ps.PayslipPDFURL == nil || strings.TrimSpace(*ps.PayslipPDFURL) == "" {
		return nil, domain.ErrPayslipPDFNotFound
	}

	url, err := u.storage.GetPresignedURL(ctx, *ps.PayslipPDFURL, presignedPayslipTTL)
	if err != nil {
		return nil, fmt.Errorf("presign payslip pdf: %w", err)
	}

	return &domain.PayslipDownloadURL{
		URL:       url,
		ExpiresIn: int64(presignedPayslipTTL.Seconds()),
	}, nil
}

func (u *PayrollUsecase) ListMyPayslips(ctx context.Context) ([]domain.PayslipDetail, error) {
	companyID, me, err := u.requireEmployeeProfile(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListMyPayslips(ctx, companyID, me.ID)
}

func (u *PayrollUsecase) GetMyPayslipByID(ctx context.Context, payslipID uuid.UUID) (*domain.PayslipDetail, error) {
	companyID, me, err := u.requireEmployeeProfile(ctx)
	if err != nil {
		return nil, err
	}
	if payslipID == uuid.Nil {
		return nil, domain.ErrPayslipNotFound
	}
	return u.repo.GetMyPayslipByID(ctx, companyID, me.ID, payslipID)
}

func (u *PayrollUsecase) GetMyPayslipDownloadURL(ctx context.Context, payslipID uuid.UUID) (*domain.PayslipDownloadURL, error) {
	companyID, me, err := u.requireEmployeeProfile(ctx)
	if err != nil {
		return nil, err
	}
	if payslipID == uuid.Nil {
		return nil, domain.ErrPayslipNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	ps, err := u.repo.GetMyPayslipByID(ctx, companyID, me.ID, payslipID)
	if err != nil {
		return nil, err
	}
	if ps.PayslipPDFURL == nil || strings.TrimSpace(*ps.PayslipPDFURL) == "" {
		return nil, domain.ErrPayslipPDFNotFound
	}

	url, err := u.storage.GetPresignedURL(ctx, *ps.PayslipPDFURL, presignedPayslipTTL)
	if err != nil {
		return nil, fmt.Errorf("presign my payslip pdf: %w", err)
	}

	return &domain.PayslipDownloadURL{
		URL:       url,
		ExpiresIn: int64(presignedPayslipTTL.Seconds()),
	}, nil
}

func (u *PayrollUsecase) requireEmployeeProfile(ctx context.Context) (uuid.UUID, *domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return uuid.Nil, nil, domain.ErrUserNotFound
	}
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return uuid.Nil, nil, err
	}
	return companyID, me, nil
}

func (u *PayrollUsecase) cleanupUploadedKeys(ctx context.Context, keys []string) {
	if u.storage == nil || len(keys) == 0 {
		return
	}
	for _, k := range keys {
		_ = u.storage.Delete(ctx, k)
	}
}

func (u *PayrollUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}
