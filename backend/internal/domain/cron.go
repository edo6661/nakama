package domain

import (
	"context"
	"time"

	"github.com/google/uuid"
)

const (
	CronJobDailyAutoAlpha = "daily_auto_alpha"
	CronStatusSuccess     = "SUCCESS"
	CronStatusFailed      = "FAILED"
)

// CronLog captures one tenant-scoped execution of a background job.
type CronLog struct {
	ID               uuid.UUID `json:"id"`
	CompanyID        uuid.UUID `json:"company_id"`
	JobName          string    `json:"job_name"`
	Status           string    `json:"status"`
	RecordsProcessed int       `json:"records_processed"`
	ErrorMessage     *string   `json:"error_message"`
	ExecutedAt       time.Time `json:"executed_at"`
}

type CronRepository interface {
	ListAllCompanyIDs(ctx context.Context) ([]uuid.UUID, error)
	MarkAlphaForCompany(ctx context.Context, companyID uuid.UUID, targetDate time.Time) (int, error)
	InsertCronLog(ctx context.Context, log *CronLog) (*CronLog, error)
	ListCronLogs(ctx context.Context, companyID uuid.UUID, limit int) ([]CronLog, error)
}

type CronUsecase interface {
	RunDailyAlphaGlobal(ctx context.Context, targetDate time.Time) error
	RunDailyAlphaForCompany(ctx context.Context, companyID uuid.UUID, targetDate time.Time) (*CronLog, error)
	ListCronLogs(ctx context.Context, companyID uuid.UUID, limit int) ([]CronLog, error)
}
