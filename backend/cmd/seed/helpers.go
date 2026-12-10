package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

type seedCompanySummary struct {
	CompanyID          uuid.UUID
	CompanyName        string
	CompanyCode        string
	EmployeeCount      int
	AttendanceCount    int
	PayrollPeriodCount int
}

type companySettingsInput struct {
	WorkDaysPerWeek         int
	FaceSimilarityThreshold float64
	PayrollCutoffDay        int
	ManpowerApprovalPolicy  string
}

func checkAlreadySeeded(ctx context.Context, pool *pgxpool.Pool) (bool, string, error) {
	var exists bool
	if err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE email = 'superadmin@nakama.id')`).Scan(&exists); err != nil {
		return false, "", err
	}
	if exists {
		return true, "superadmin@nakama.id", nil
	}

	if err := pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM companies WHERE code = 'NAKAMA')`).Scan(&exists); err != nil {
		return false, "", err
	}
	if exists {
		return true, "company code NAKAMA", nil
	}

	return false, "", nil
}

func hasResetFlag(args []string) bool {
	for _, arg := range args {
		if arg == "--reset" || arg == "-reset" {
			return true
		}
	}
	return false
}

// wipe demo rows; keep migrate history + TER rate table from migrations
func resetDemoDatabase(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `
DO $$
DECLARE
  stmt text;
BEGIN
  SELECT 'TRUNCATE TABLE ' || string_agg(format('%I.%I', schemaname, tablename), ', ')
         || ' RESTART IDENTITY CASCADE'
    INTO stmt
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename NOT IN ('schema_migrations', 'pph21_ter_rates');
  IF stmt IS NOT NULL THEN
    EXECUTE stmt;
  END IF;
END $$;
`)
	return err
}

func loadTERRates(ctx context.Context, pool *pgxpool.Pool) ([]domain.Pph21TerRate, error) {
	rows, err := pool.Query(ctx, `
		SELECT
			id,
			category,
			gross_min::float8,
			gross_max::float8,
			rate_percentage::float8
		FROM pph21_ter_rates
		ORDER BY category ASC, gross_min ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	rates := make([]domain.Pph21TerRate, 0)
	for rows.Next() {
		var item domain.Pph21TerRate
		if err := rows.Scan(&item.ID, &item.Category, &item.GrossMin, &item.GrossMax, &item.RatePercentage); err != nil {
			return nil, err
		}
		rates = append(rates, item)
	}
	return rates, rows.Err()
}

type companyBrandingInput struct {
	Address        string
	TaxID          string
	SignatoryName  string
	SignatoryTitle string
	BrandColor     string
}

func insertCompany(ctx context.Context, tx pgx.Tx, name, code string, settings companySettingsInput) (uuid.UUID, error) {
	var companyID uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO companies (name, code)
		VALUES ($1, $2)
		RETURNING id
	`, name, code).Scan(&companyID)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert company %s: %w", code, err)
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO company_settings (
			company_id,
			work_days_per_week,
			face_similarity_threshold,
			payroll_cutoff_day,
			manpower_approval_policy
		) VALUES ($1, $2, $3, $4, $5)
	`, companyID, settings.WorkDaysPerWeek, settings.FaceSimilarityThreshold, settings.PayrollCutoffDay, settings.ManpowerApprovalPolicy)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert company settings for %s: %w", code, err)
	}

	return companyID, nil
}

// branding fills company profile used by payslip/offering pdfs and public careers
func updateCompanyBranding(ctx context.Context, tx pgx.Tx, companyID uuid.UUID, branding companyBrandingInput) error {
	_, err := tx.Exec(ctx, `
		UPDATE companies
		SET
			address = $2,
			tax_id = $3,
			signatory_name = $4,
			signatory_title = $5,
			brand_color = $6,
			updated_at = NOW()
		WHERE id = $1
	`, companyID, branding.Address, branding.TaxID, branding.SignatoryName, branding.SignatoryTitle, branding.BrandColor)
	if err != nil {
		return fmt.Errorf("update company branding: %w", err)
	}
	return nil
}

func insertUser(ctx context.Context, tx pgx.Tx, email, passwordHash string, isSuperAdmin bool) (uuid.UUID, error) {
	var userID uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, is_super_admin)
		VALUES ($1, $2, $3)
		RETURNING id
	`, email, passwordHash, isSuperAdmin).Scan(&userID)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert user %s: %w", email, err)
	}
	return userID, nil
}

func insertUserCompany(ctx context.Context, tx pgx.Tx, userID, companyID uuid.UUID, role string) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO user_companies (user_id, company_id, role)
		VALUES ($1, $2, $3)
	`, userID, companyID, role)
	if err != nil {
		return fmt.Errorf("insert user_companies (%s, %s): %w", userID, role, err)
	}
	return nil
}

func insertDepartment(ctx context.Context, tx pgx.Tx, companyID uuid.UUID, name string) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO departments (company_id, name)
		VALUES ($1, $2)
		RETURNING id
	`, companyID, name).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert department %s: %w", name, err)
	}
	return id, nil
}

func insertPosition(ctx context.Context, tx pgx.Tx, companyID, deptID uuid.UUID, name string) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO positions (company_id, department_id, name)
		VALUES ($1, $2, $3)
		RETURNING id
	`, companyID, deptID, name).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert position %s: %w", name, err)
	}
	return id, nil
}

func insertBranch(ctx context.Context, tx pgx.Tx, companyID uuid.UUID, name, address string, lat, lng float64, radius int) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO branches (company_id, name, address, latitude, longitude, radius_meters)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id
	`, companyID, name, address, lat, lng, radius).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert branch %s: %w", name, err)
	}
	return id, nil
}

func insertShift(ctx context.Context, tx pgx.Tx, companyID uuid.UUID, name, startTime, endTime string, toleranceMin int) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO shifts (company_id, name, start_time, end_time, late_tolerance_minutes)
		VALUES ($1, $2, $3::time, $4::time, $5)
		RETURNING id
	`, companyID, name, startTime, endTime, toleranceMin).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert shift %s: %w", name, err)
	}
	return id, nil
}

func insertHoliday(ctx context.Context, tx pgx.Tx, companyID uuid.UUID, dateStr, name string, isNational bool) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO holidays (company_id, holiday_date, name, is_national)
		VALUES ($1, $2::date, $3, $4)
		RETURNING id
	`, companyID, dateStr, name, isNational).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert holiday %s (%s): %w", name, dateStr, err)
	}
	return id, nil
}

func insertLeaveType(ctx context.Context, tx pgx.Tx, companyID uuid.UUID, name string, defaultQuota int) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO leave_types (company_id, name, default_quota)
		VALUES ($1, $2, $3)
		RETURNING id
	`, companyID, name, defaultQuota).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("insert leave_type %s: %w", name, err)
	}
	return id, nil
}

// buildDeterministicEmbedding returns a unit-normalized 128-dim vector seeded by index.
func buildDeterministicEmbedding(seedIdx int) ([]byte, error) {
	const dim = 128
	vec := make([]float64, dim)
	var sumSq float64
	for i := range vec {
		val := math.Sin(float64(seedIdx+1)*0.37+float64(i)*0.19) + 0.5*math.Cos(float64(seedIdx+3)*0.13-float64(i)*0.07)
		vec[i] = val
		sumSq += val * val
	}
	norm := math.Sqrt(sumSq)
	if norm == 0 {
		norm = 1
	}
	for i := range vec {
		vec[i] = math.Round((vec[i]/norm)*1_000_000) / 1_000_000
	}
	return json.Marshal(vec)
}

func insertAuditLog(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	userID uuid.UUID,
	action, entity string,
	entityID uuid.UUID,
	payload map[string]any,
	createdAt time.Time,
) error {
	var payloadJSON []byte
	if payload != nil {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return fmt.Errorf("marshal audit payload: %w", err)
		}
		payloadJSON = encoded
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO audit_logs (company_id, user_id, action, entity, entity_id, payload, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
	`, companyID, userID, action, entity, entityID, payloadJSON, createdAt)
	if err != nil {
		return fmt.Errorf("insert audit_log %s: %w", action, err)
	}
	return nil
}

// findPreviousWeekday finds the nearest weekday on or before targetDate that is not a holiday.
func findPreviousWeekday(targetDate time.Time, holidaySet map[string]bool, loc *time.Location) time.Time {
	d := time.Date(targetDate.In(loc).Year(), targetDate.In(loc).Month(), targetDate.In(loc).Day(), 0, 0, 0, 0, loc)
	for {
		wd := d.Weekday()
		if wd != time.Saturday && wd != time.Sunday && !holidaySet[d.Format("2006-01-02")] {
			return d
		}
		d = d.AddDate(0, 0, -1)
	}
}

// findNextWorkingDay finds the nth working day strictly after startDate, skipping weekends and holidays.
func findNextWorkingDay(startDate time.Time, offsetWorkingDays int, holidaySet map[string]bool, loc *time.Location) time.Time {
	d := time.Date(startDate.In(loc).Year(), startDate.In(loc).Month(), startDate.In(loc).Day(), 0, 0, 0, 0, loc)
	counted := 0
	for counted < offsetWorkingDays {
		d = d.AddDate(0, 0, 1)
		wd := d.Weekday()
		if wd == time.Saturday || wd == time.Sunday || holidaySet[d.Format("2006-01-02")] {
			continue
		}
		counted++
	}
	return d
}
