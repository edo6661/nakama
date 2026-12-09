package domain

import (
	"context"
	"errors"
	"math"
	"time"

	"github.com/google/uuid"
)

var (
	ErrKPINotFound       = errors.New("kpi not found")
	ErrKPIWeightExceeded = errors.New("total kpi weight for this quarter cannot exceed 100%")
	ErrKPINotOwner       = errors.New("only the kpi owner can update actual realization")
	ErrKPINotAllowed     = errors.New("only HC or direct manager can manage or review this kpi")
)

type KPI struct {
	ID                  uuid.UUID  `json:"id"`
	CompanyID           uuid.UUID  `json:"company_id"`
	EmployeeID          uuid.UUID  `json:"employee_id"`
	EmployeeName        string     `json:"employee_name,omitempty"`
	EmployeeNIK         string     `json:"employee_nik,omitempty"`
	EmployeeReportsToID *uuid.UUID `json:"-"`
	Quarter             int        `json:"quarter"`
	Year                int        `json:"year"`
	Title               string     `json:"title"`
	WeightPercentage    int        `json:"weight_percentage"`
	TargetMetric        string     `json:"target_metric"`
	ActualMetric        *string    `json:"actual_metric"`
	Score               float64    `json:"score"`
	Feedback            *string    `json:"feedback"`
	CreatedAt           time.Time  `json:"created_at"`
}

type KPISummary struct {
	Quarter             int     `json:"quarter"`
	Year                int     `json:"year"`
	Items               []KPI   `json:"items"`
	TotalWeight         int     `json:"total_weight"`
	RemainingWeight     int     `json:"remaining_weight"`
	WeightedScore       float64 `json:"weighted_score"`
	PerformanceCategory string  `json:"performance_category"`
}

type CreateKPIInput struct {
	EmployeeID       uuid.UUID
	Quarter          int
	Year             int
	Title            string
	WeightPercentage int
	TargetMetric     string
}

type UpdateKPIInput struct {
	Title            string
	WeightPercentage int
	TargetMetric     string
}

type UpdateKPIActualInput struct {
	ActualMetric string
}

type ReviewKPIInput struct {
	Score    float64
	Feedback *string
}

type KPIRepository interface {
	ListKPIs(ctx context.Context, companyID, employeeID uuid.UUID, quarter, year int) ([]KPI, error)
	ListPendingTeamKPIReviews(ctx context.Context, companyID uuid.UUID, managerEmployeeID *uuid.UUID, isHC bool) ([]KPI, error)
	GetTotalWeight(ctx context.Context, companyID, employeeID uuid.UUID, quarter, year int) (int, error)
	GetKPIByID(ctx context.Context, companyID, kpiID uuid.UUID) (*KPI, error)
	CreateKPI(ctx context.Context, kpi *KPI) (*KPI, error)
	UpdateKPI(ctx context.Context, companyID, kpiID uuid.UUID, title string, weightPercentage int, targetMetric string) (*KPI, error)
	UpdateKPIActual(ctx context.Context, companyID, kpiID uuid.UUID, actualMetric string) (*KPI, error)
	ReviewKPI(ctx context.Context, companyID, kpiID uuid.UUID, score float64, feedback *string) (*KPI, error)
	DeleteKPI(ctx context.Context, companyID, kpiID uuid.UUID) error
}

type KPIUsecase interface {
	GetMyKPIs(ctx context.Context, quarter, year *int) (*KPISummary, error)
	GetTeamKPIs(ctx context.Context, employeeID uuid.UUID, quarter, year *int) (*KPISummary, error)
	GetPendingTeamKPIReviews(ctx context.Context) ([]KPI, error)
	CreateKPI(ctx context.Context, input CreateKPIInput) (*KPI, error)
	UpdateKPI(ctx context.Context, kpiID uuid.UUID, input UpdateKPIInput) (*KPI, error)
	UpdateKPIActual(ctx context.Context, kpiID uuid.UUID, input UpdateKPIActualInput) (*KPI, error)
	ReviewKPI(ctx context.Context, kpiID uuid.UUID, input ReviewKPIInput) (*KPI, error)
	DeleteKPI(ctx context.Context, kpiID uuid.UUID) error
}

// ComputeWeightedScore sums score * (weight_percentage / 100) rounded to 2 decimals.
func ComputeWeightedScore(items []KPI) (int, float64) {
	totalWeight := 0
	weightedSum := 0.0
	for _, item := range items {
		totalWeight += item.WeightPercentage
		weightedSum += item.Score * float64(item.WeightPercentage) / 100.0
	}
	return totalWeight, math.Round(weightedSum*100) / 100
}

func ClassifyKPIPerformance(weightedScore float64, totalWeight int) string {
	if totalWeight <= 0 {
		return "No Targets"
	}
	switch {
	case weightedScore >= 90:
		return "Exceeds Expectations"
	case weightedScore >= 75:
		return "Meets Expectations"
	case weightedScore >= 60:
		return "Needs Improvement"
	default:
		return "Below Expectations"
	}
}
