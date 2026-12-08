package main

import (
	"context"
	"log"
	"os"
	"time"

	"github.com/nakama-hris/backend/internal/config"
	"github.com/nakama-hris/backend/internal/repository/postgres"
	"golang.org/x/crypto/bcrypt"
)

const demoPassword = "Password123!"

func main() {
	forceReset := hasResetFlag(os.Args[1:]) || os.Getenv("SEED_RESET") == "true"

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("seed failed: load config: %v", err)
	}

	// lock seeder dates and timestamps to wib (Asia/Jakarta)
	wibLoc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		log.Fatalf("seed failed: load Asia/Jakarta timezone: %v", err)
	}
	time.Local = wibLoc

	// reset + full demo history can exceed 60s on cold db
	timeout := 60 * time.Second
	if forceReset {
		timeout = 5 * time.Minute
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	pool, err := postgres.NewPool(ctx, cfg.DatabaseURL, "Asia/Jakarta")
	if err != nil {
		log.Fatalf("seed failed: connect to PostgreSQL: %v", err)
	}
	defer pool.Close()

	if forceReset {
		log.Printf("seed reset: truncating public tables (keep schema_migrations, pph21_ter_rates)")
		if err := resetDemoDatabase(ctx, pool); err != nil {
			log.Fatalf("seed failed: reset database: %v", err)
		}
	}

	// ensure migration 000009 (pph21_ter_rates) has already been applied
	terRates, err := loadTERRates(ctx, pool)
	if err != nil {
		log.Fatalf("seed failed: load pph21_ter_rates: %v", err)
	}
	if len(terRates) == 0 {
		log.Fatalf("seed failed: pph21_ter_rates is empty — please run migrations first (make migrate-up)")
	}

	alreadySeeded, reason, err := checkAlreadySeeded(ctx, pool)
	if err != nil {
		log.Fatalf("seed failed: idempotency check: %v", err)
	}
	if alreadySeeded {
		log.Printf("seed skipped: %s already exists (idempotent no-op)", reason)
		syncSeededStorageAssets(ctx, pool, cfg, wibLoc)
		return
	}

	passwordHashBytes, err := bcrypt.GenerateFromPassword([]byte(demoPassword), bcrypt.DefaultCost)
	if err != nil {
		log.Fatalf("seed failed: hash demo password: %v", err)
	}
	passwordHash := string(passwordHashBytes)

	tx, err := pool.Begin(ctx)
	if err != nil {
		log.Fatalf("seed failed: begin transaction: %v", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	superAdminID, err := insertUser(ctx, tx, "superadmin@nakama.id", passwordHash, true)
	if err != nil {
		log.Fatalf("seed failed: create super admin: %v", err)
	}

	nowWIB := time.Now().In(wibLoc)

	nakamaSummary, err := seedNakamaCompany(ctx, tx, passwordHash, nowWIB, wibLoc, terRates)
	if err != nil {
		log.Fatalf("seed failed: seed NAKAMA tenant: %v", err)
	}

	nusantaraSummary, err := seedNusantaraCompany(ctx, tx, passwordHash, nowWIB, wibLoc)
	if err != nil {
		log.Fatalf("seed failed: seed NUSANTARA tenant: %v", err)
	}

	if err := tx.Commit(ctx); err != nil {
		log.Fatalf("seed failed: commit transaction: %v", err)
	}

	syncSeededStorageAssets(ctx, pool, cfg, wibLoc)

	log.Printf("seed completed successfully:")
	log.Printf("  - Super Admin: superadmin@nakama.id (%s)", superAdminID)
	log.Printf("  - Tenant 1: %s (code=%s, employees=%d, attendances=%d, payroll_periods=%d)",
		nakamaSummary.CompanyName, nakamaSummary.CompanyCode, nakamaSummary.EmployeeCount, nakamaSummary.AttendanceCount, nakamaSummary.PayrollPeriodCount)
	log.Printf("  - Tenant 2: %s (code=%s, employees=%d, attendances=%d)",
		nusantaraSummary.CompanyName, nusantaraSummary.CompanyCode, nusantaraSummary.EmployeeCount, nusantaraSummary.AttendanceCount)
}
