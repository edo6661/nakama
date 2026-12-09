package usecase

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const kpiTimezone = "Asia/Jakarta"

type KPIUsecase struct {
	repo         domain.KPIRepository
	employeeRepo domain.EmployeeRepository
	audit        domain.AuditService
	notifier     domain.NotificationService
	wibLoc       *time.Location
}

var _ domain.KPIUsecase = (*KPIUsecase)(nil)

func NewKPIUsecase(
	repo domain.KPIRepository,
	employeeRepo domain.EmployeeRepository,
	audit domain.AuditService,
	notifier domain.NotificationService,
) *KPIUsecase {
	loc, err := time.LoadLocation(kpiTimezone)
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &KPIUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		audit:        audit,
		notifier:     notifier,
		wibLoc:       loc,
	}
}

func (u *KPIUsecase) GetMyKPIs(ctx context.Context, quarter, year *int) (*domain.KPISummary, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	q, y, err := u.resolvePeriod(quarter, year)
	if err != nil {
		return nil, err
	}

	items, err := u.repo.ListKPIs(ctx, companyID, me.ID, q, y)
	if err != nil {
		return nil, err
	}
	return buildKPISummary(items, q, y), nil
}

func (u *KPIUsecase) GetTeamKPIs(
	ctx context.Context,
	employeeID uuid.UUID,
	quarter, year *int,
) (*domain.KPISummary, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	if employeeID == uuid.Nil {
		return nil, validationErr(map[string]string{"employee_id": "required"})
	}

	q, y, err := u.resolvePeriod(quarter, year)
	if err != nil {
		return nil, err
	}

	targetEmp, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, employeeID, false)
	if err != nil {
		return nil, err
	}

	if err := u.authorizeManagerOrHC(ctx, companyID, claims, targetEmp.ID, targetEmp.ReportsToID, true); err != nil {
		return nil, err
	}

	items, err := u.repo.ListKPIs(ctx, companyID, employeeID, q, y)
	if err != nil {
		return nil, err
	}
	return buildKPISummary(items, q, y), nil
}

func (u *KPIUsecase) GetPendingTeamKPIReviews(ctx context.Context) ([]domain.KPI, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	isHC := claims.Role == domain.RoleHC
	var excludeEmpID *uuid.UUID
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		if !errors.Is(err, domain.ErrEmployeeNotFound) {
			return nil, err
		}
		if !isHC {
			return make([]domain.KPI, 0), nil
		}
	} else {
		excludeEmpID = &me.ID
	}

	return u.repo.ListPendingTeamKPIReviews(ctx, companyID, excludeEmpID, isHC)
}

func (u *KPIUsecase) CreateKPI(ctx context.Context, input domain.CreateKPIInput) (*domain.KPI, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	fields := make(map[string]string)
	if input.EmployeeID == uuid.Nil {
		fields["employee_id"] = "required"
	}
	if input.Quarter < 1 || input.Quarter > 4 {
		fields["quarter"] = "must be between 1 and 4"
	}
	if input.Year < 2000 || input.Year > 2100 {
		fields["year"] = "must be between 2000 and 2100"
	}
	title := validateRequiredName(input.Title, "title", 200, fields)
	if input.WeightPercentage < 1 || input.WeightPercentage > 100 {
		fields["weight_percentage"] = "must be between 1 and 100"
	}
	targetMetric := strings.TrimSpace(input.TargetMetric)
	if targetMetric == "" {
		fields["target_metric"] = "required"
	} else if utf8.RuneCountInString(targetMetric) > 2000 {
		fields["target_metric"] = "must be at most 2000 characters"
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	targetEmp, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, input.EmployeeID, false)
	if err != nil {
		return nil, err
	}

	if err := u.authorizeManagerOrHC(ctx, companyID, claims, targetEmp.ID, targetEmp.ReportsToID, false); err != nil {
		return nil, err
	}

	// enforce max 100% quarterly weight budget per employee
	existingWeight, err := u.repo.GetTotalWeight(ctx, companyID, input.EmployeeID, input.Quarter, input.Year)
	if err != nil {
		return nil, err
	}
	if existingWeight+input.WeightPercentage > 100 {
		remaining := max(100-existingWeight, 0)
		return nil, &domain.ValidationError{
			Message: fmt.Sprintf("Total KPI weight cannot exceed 100%% (current: %d%%, remaining: %d%%)", existingWeight, remaining),
			Fields: map[string]string{
				"weight_percentage": fmt.Sprintf("exceeds remaining quarterly weight of %d%%", remaining),
			},
		}
	}

	created, err := u.repo.CreateKPI(ctx, &domain.KPI{
		CompanyID:        companyID,
		EmployeeID:       input.EmployeeID,
		Quarter:          input.Quarter,
		Year:             input.Year,
		Title:            title,
		WeightPercentage: input.WeightPercentage,
		TargetMetric:     targetMetric,
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_KPI", "kpis", created.ID, map[string]any{
		"employee_id":       created.EmployeeID.String(),
		"quarter":           created.Quarter,
		"year":              created.Year,
		"weight_percentage": created.WeightPercentage,
	})

	notifyEmployeeByID(
		ctx,
		u.notifier,
		u.employeeRepo,
		companyID,
		created.EmployeeID,
		"New Quarterly KPI Assigned",
		fmt.Sprintf("A new KPI (%s, %d%%) was added for Q%d %d.", created.Title, created.WeightPercentage, created.Quarter, created.Year),
		domain.NotificationTypeKPITargetCreated,
		"/kpi",
	)

	return created, nil
}

func (u *KPIUsecase) UpdateKPI(
	ctx context.Context,
	kpiID uuid.UUID,
	input domain.UpdateKPIInput,
) (*domain.KPI, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if kpiID == uuid.Nil {
		return nil, domain.ErrKPINotFound
	}

	fields := make(map[string]string)
	title := validateRequiredName(input.Title, "title", 200, fields)
	if input.WeightPercentage < 1 || input.WeightPercentage > 100 {
		fields["weight_percentage"] = "must be between 1 and 100"
	}
	targetMetric := strings.TrimSpace(input.TargetMetric)
	if targetMetric == "" {
		fields["target_metric"] = "required"
	} else if utf8.RuneCountInString(targetMetric) > 2000 {
		fields["target_metric"] = "must be at most 2000 characters"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	kpi, err := u.repo.GetKPIByID(ctx, companyID, kpiID)
	if err != nil {
		return nil, err
	}

	if err := u.authorizeManagerOrHC(ctx, companyID, claims, kpi.EmployeeID, kpi.EmployeeReportsToID, false); err != nil {
		return nil, err
	}

	// exclude current item's old weight when checking 100% quarterly cap
	existingWeight, err := u.repo.GetTotalWeight(ctx, companyID, kpi.EmployeeID, kpi.Quarter, kpi.Year)
	if err != nil {
		return nil, err
	}
	otherWeight := max(existingWeight-kpi.WeightPercentage, 0)
	if otherWeight+input.WeightPercentage > 100 {
		remaining := max(100-otherWeight, 0)
		return nil, &domain.ValidationError{
			Message: fmt.Sprintf("Total KPI weight cannot exceed 100%% (other KPIs: %d%%, available: %d%%)", otherWeight, remaining),
			Fields: map[string]string{
				"weight_percentage": fmt.Sprintf("exceeds available quarterly weight of %d%%", remaining),
			},
		}
	}

	updated, err := u.repo.UpdateKPI(ctx, companyID, kpiID, title, input.WeightPercentage, targetMetric)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_KPI", "kpis", updated.ID, map[string]any{
		"employee_id":       updated.EmployeeID.String(),
		"quarter":           updated.Quarter,
		"year":              updated.Year,
		"weight_percentage": updated.WeightPercentage,
	})

	return updated, nil
}

func (u *KPIUsecase) UpdateKPIActual(
	ctx context.Context,
	kpiID uuid.UUID,
	input domain.UpdateKPIActualInput,
) (*domain.KPI, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if kpiID == uuid.Nil {
		return nil, domain.ErrKPINotFound
	}

	actualMetric := strings.TrimSpace(input.ActualMetric)
	fields := make(map[string]string)
	if actualMetric == "" {
		fields["actual_metric"] = "required"
	} else if utf8.RuneCountInString(actualMetric) > 2000 {
		fields["actual_metric"] = "must be at most 2000 characters"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}
	if me.Status != domain.EmployeeStatusActive {
		return nil, domain.ErrEmployeeInactive
	}

	kpi, err := u.repo.GetKPIByID(ctx, companyID, kpiID)
	if err != nil {
		return nil, err
	}
	if kpi.EmployeeID != me.ID {
		return nil, domain.ErrKPINotOwner
	}

	updated, err := u.repo.UpdateKPIActual(ctx, companyID, kpiID, actualMetric)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_KPI_ACTUAL", "kpis", updated.ID, map[string]any{
		"quarter": updated.Quarter,
		"year":    updated.Year,
	})
	return updated, nil
}

func (u *KPIUsecase) ReviewKPI(
	ctx context.Context,
	kpiID uuid.UUID,
	input domain.ReviewKPIInput,
) (*domain.KPI, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if kpiID == uuid.Nil {
		return nil, domain.ErrKPINotFound
	}

	fields := make(map[string]string)
	if math.IsNaN(input.Score) || math.IsInf(input.Score, 0) || input.Score < 0 || input.Score > 100 {
		fields["score"] = "must be between 0 and 100"
	}
	feedback := validateOptionalString(input.Feedback, "feedback", 2000, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	kpi, err := u.repo.GetKPIByID(ctx, companyID, kpiID)
	if err != nil {
		return nil, err
	}

	if err := u.authorizeManagerOrHC(ctx, companyID, claims, kpi.EmployeeID, kpi.EmployeeReportsToID, false); err != nil {
		return nil, err
	}

	roundedScore := math.Round(input.Score*100) / 100
	reviewed, err := u.repo.ReviewKPI(ctx, companyID, kpiID, roundedScore, feedback)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "REVIEW_KPI", "kpis", reviewed.ID, map[string]any{
		"employee_id": reviewed.EmployeeID.String(),
		"score":       reviewed.Score,
		"quarter":     reviewed.Quarter,
		"year":        reviewed.Year,
	})

	notifyEmployeeByID(
		ctx,
		u.notifier,
		u.employeeRepo,
		companyID,
		reviewed.EmployeeID,
		"KPI Review Completed",
		fmt.Sprintf("Your Q%d %d KPI (%s) has been scored %.2f.", reviewed.Quarter, reviewed.Year, reviewed.Title, reviewed.Score),
		domain.NotificationTypeKPIReviewed,
		"/kpi",
	)

	return reviewed, nil
}

func (u *KPIUsecase) DeleteKPI(ctx context.Context, kpiID uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return domain.ErrUserNotFound
	}
	if kpiID == uuid.Nil {
		return domain.ErrKPINotFound
	}

	kpi, err := u.repo.GetKPIByID(ctx, companyID, kpiID)
	if err != nil {
		return err
	}

	if err := u.authorizeManagerOrHC(ctx, companyID, claims, kpi.EmployeeID, kpi.EmployeeReportsToID, false); err != nil {
		return err
	}

	if err := u.repo.DeleteKPI(ctx, companyID, kpiID); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_KPI", "kpis", kpiID, map[string]any{
		"employee_id":   kpi.EmployeeID.String(),
		"employee_name": kpi.EmployeeName,
		"title":         kpi.Title,
		"quarter":       kpi.Quarter,
		"year":          kpi.Year,
	})
	return nil
}

func (u *KPIUsecase) authorizeManagerOrHC(
	ctx context.Context,
	companyID uuid.UUID,
	claims *domain.AuthClaims,
	targetEmployeeID uuid.UUID,
	targetReportsToID *uuid.UUID,
	allowSelf bool,
) error {
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil && !errors.Is(err, domain.ErrEmployeeNotFound) {
		return err
	}
	// prevent self-management and self-scoring even for HC users with an employee profile
	if !allowSelf && me != nil && me.ID == targetEmployeeID {
		return domain.ErrKPINotAllowed
	}

	if claims.Role == domain.RoleHC {
		return nil
	}
	if me == nil {
		return domain.ErrKPINotAllowed
	}

	if targetReportsToID != nil && *targetReportsToID == me.ID {
		return nil
	}
	return domain.ErrKPINotAllowed
}

func (u *KPIUsecase) resolvePeriod(quarter, year *int) (int, int, error) {
	now := time.Now().In(u.wibLoc)
	q := (int(now.Month())-1)/3 + 1
	y := now.Year()

	fields := make(map[string]string)
	if quarter != nil {
		q = *quarter
		if q < 1 || q > 4 {
			fields["quarter"] = "must be between 1 and 4"
		}
	}
	if year != nil {
		y = *year
		if y < 2000 || y > 2100 {
			fields["year"] = "must be between 2000 and 2100"
		}
	}
	if len(fields) > 0 {
		return 0, 0, validationErr(fields)
	}
	return q, y, nil
}

func buildKPISummary(items []domain.KPI, quarter, year int) *domain.KPISummary {
	totalWeight, weightedScore := domain.ComputeWeightedScore(items)
	remainingWeight := max(100-totalWeight, 0)
	return &domain.KPISummary{
		Quarter:             quarter,
		Year:                year,
		Items:               items,
		TotalWeight:         totalWeight,
		RemainingWeight:     remainingWeight,
		WeightedScore:       weightedScore,
		PerformanceCategory: domain.ClassifyKPIPerformance(weightedScore, totalWeight),
	}
}

func (u *KPIUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}
