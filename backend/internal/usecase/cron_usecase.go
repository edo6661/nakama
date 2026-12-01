package usecase

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const cronTimezone = "Asia/Jakarta"

type CronUsecase struct {
	repo   domain.CronRepository
	wibLoc *time.Location
}

var _ domain.CronUsecase = (*CronUsecase)(nil)

func NewCronUsecase(repo domain.CronRepository) *CronUsecase {
	loc, err := time.LoadLocation(cronTimezone)
	if err != nil {
		// fallback to fixed utc+7 when tzdata is unavailable
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &CronUsecase{repo: repo, wibLoc: loc}
}

func (u *CronUsecase) RunDailyAlphaGlobal(ctx context.Context, targetDate time.Time) error {
	normalized := u.normalizeTargetDate(targetDate)

	companyIDs, err := u.repo.ListAllCompanyIDs(ctx)
	if err != nil {
		return fmt.Errorf("list companies for daily alpha: %w", err)
	}

	var firstErr error
	for _, companyID := range companyIDs {
		entry, err := u.runAndLogForCompany(ctx, companyID, normalized)
		if err != nil {
			log.Printf("daily alpha failed for company %s on %s: %v", companyID, normalized.Format("2006-01-02"), err)
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		if entry != nil && entry.Status == domain.CronStatusFailed {
			log.Printf(
				"daily alpha marked FAILED for company %s on %s (records=%d): %v",
				companyID,
				normalized.Format("2006-01-02"),
				entry.RecordsProcessed,
				derefString(entry.ErrorMessage),
			)
			if firstErr == nil {
				firstErr = fmt.Errorf("daily alpha failed for company %s", companyID)
			}
		}
	}
	return firstErr
}

func (u *CronUsecase) RunDailyAlphaForCompany(ctx context.Context, companyID uuid.UUID, targetDate time.Time) (*domain.CronLog, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	// return persisted cron_logs row even when mark status is FAILED so hc demo can inspect outcome
	return u.runAndLogForCompany(ctx, companyID, u.normalizeTargetDate(targetDate))
}

func (u *CronUsecase) ListCronLogs(ctx context.Context, companyID uuid.UUID, limit int) ([]domain.CronLog, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	return u.repo.ListCronLogs(ctx, companyID, limit)
}

func (u *CronUsecase) runAndLogForCompany(ctx context.Context, companyID uuid.UUID, targetDate time.Time) (*domain.CronLog, error) {
	executedAt := time.Now().In(u.wibLoc)
	processed, markErr := u.repo.MarkAlphaForCompany(ctx, companyID, targetDate)

	logEntry := &domain.CronLog{
		CompanyID:        companyID,
		JobName:          domain.CronJobDailyAutoAlpha,
		RecordsProcessed: processed,
		ExecutedAt:       executedAt,
	}

	if markErr != nil {
		msg := markErr.Error()
		logEntry.Status = domain.CronStatusFailed
		logEntry.ErrorMessage = &msg
		logEntry.RecordsProcessed = 0
	} else {
		logEntry.Status = domain.CronStatusSuccess
	}

	saved, insertErr := u.repo.InsertCronLog(ctx, logEntry)
	if insertErr != nil {
		if markErr != nil {
			return nil, fmt.Errorf("mark alpha failed (%v); also failed to persist cron log: %w", markErr, insertErr)
		}
		return nil, fmt.Errorf("persist cron log: %w", insertErr)
	}

	return saved, nil
}

func (u *CronUsecase) normalizeTargetDate(targetDate time.Time) time.Time {
	if targetDate.IsZero() {
		targetDate = time.Now().In(u.wibLoc)
	} else {
		targetDate = targetDate.In(u.wibLoc)
	}
	y, m, d := targetDate.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, u.wibLoc)
}

func derefString(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}
