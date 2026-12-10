package main

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nakama-hris/backend/internal/domain"
)

// seedNusantaraCompany creates a second independent tenant to verify multi-company data isolation.
func seedNusantaraCompany(
	ctx context.Context,
	tx pgx.Tx,
	passwordHash string,
	nowWIB time.Time,
	wibLoc *time.Location,
) (*seedCompanySummary, error) {
	companyID, err := insertCompany(ctx, tx, "PT Nusantara Kreatif", "NUSANTARA", companySettingsInput{
		WorkDaysPerWeek:         5,
		FaceSimilarityThreshold: 0.80,
		PayrollCutoffDay:        25,
		ManpowerApprovalPolicy:  domain.ManpowerPolicyDirectManager,
	})
	if err != nil {
		return nil, err
	}
	if err := updateCompanyBranding(ctx, tx, companyID, companyBrandingInput{
		Address:        "Jl. Kemang Raya No. 45, South Jakarta 12730",
		TaxID:          "02.987.654.3-098.000",
		SignatoryName:  "Rina Kusuma",
		SignatoryTitle: "Studio Director",
		BrandColor:     "#14532D",
	}); err != nil {
		return nil, err
	}

	branchID, err := insertBranch(ctx, tx, companyID, "Jakarta Studio", "Jl. Kemang Raya No. 45, Jakarta Selatan", -6.2607, 106.8132, 100)
	if err != nil {
		return nil, err
	}
	deptID, err := insertDepartment(ctx, tx, companyID, "Creative & Design")
	if err != nil {
		return nil, err
	}
	posID, err := insertPosition(ctx, tx, companyID, deptID, "Visual Designer")
	if err != nil {
		return nil, err
	}
	shiftID, err := insertShift(ctx, tx, companyID, "Studio Regular", "09:00:00", "18:00:00", 15)
	if err != nil {
		return nil, err
	}
	annualLeaveID, err := insertLeaveType(ctx, tx, companyID, "Cuti Tahunan", 12)
	if err != nil {
		return nil, err
	}

	adminUserID, err := insertUser(ctx, tx, "admin@nusantara.id", passwordHash, false)
	if err != nil {
		return nil, err
	}
	if err := insertUserCompany(ctx, tx, adminUserID, companyID, domain.RoleAdmin); err != nil {
		return nil, err
	}

	empSpecs := []struct {
		Email          string
		NIK            string
		FullName       string
		Gender         string
		PTKP           string
		BasicSalary    float64
		FixedAllowance float64
		ManagerEmail   string
	}{
		{
			Email: "rina@nusantara.id", NIK: "NUS-2025-001", FullName: "Rina Kusuma",
			Gender: "FEMALE", PTKP: "TK/0", BasicSalary: 8_000_000, FixedAllowance: 1_000_000,
		},
		{
			// no hc in this tenant, so the direct manager is the only leave approver
			Email: "dimas@nusantara.id", NIK: "NUS-2025-002", FullName: "Dimas Pratama",
			Gender: "MALE", PTKP: "K/0", BasicSalary: 9_500_000, FixedAllowance: 1_500_000,
			ManagerEmail: "rina@nusantara.id",
		},
	}

	attCount := 0
	empIDByEmail := make(map[string]uuid.UUID, len(empSpecs))
	for idx, spec := range empSpecs {
		userID, err := insertUser(ctx, tx, spec.Email, passwordHash, false)
		if err != nil {
			return nil, err
		}
		if err := insertUserCompany(ctx, tx, userID, companyID, domain.RoleEmployee); err != nil {
			return nil, err
		}

		rawVec, err := buildDeterministicEmbedding(100 + idx)
		if err != nil {
			return nil, err
		}

		var reportsToID *uuid.UUID
		if spec.ManagerEmail != "" {
			mgrID, ok := empIDByEmail[spec.ManagerEmail]
			if !ok {
				return nil, fmt.Errorf("manager %s must be seeded before %s", spec.ManagerEmail, spec.Email)
			}
			reportsToID = &mgrID
		}

		var empID uuid.UUID
		err = tx.QueryRow(ctx, `
			INSERT INTO employees (
				company_id, user_id, nik, full_name, gender, join_date,
				employment_status, reports_to_id, branch_id, department_id, position_id, shift_id,
				status, face_embedding
			) VALUES (
				$1, $2, $3, $4, $5, '2025-01-15',
				$6, $7, $8, $9, $10, $11,
				$12, $13::jsonb
			)
			RETURNING id
		`,
			companyID, userID, spec.NIK, spec.FullName, spec.Gender,
			domain.EmploymentStatusPermanent, reportsToID, branchID, deptID, posID, shiftID,
			domain.EmployeeStatusActive, string(rawVec),
		).Scan(&empID)
		if err != nil {
			return nil, fmt.Errorf("insert nusantara employee %s: %w", spec.Email, err)
		}
		empIDByEmail[spec.Email] = empID

		if _, err := tx.Exec(ctx, `
			INSERT INTO employee_bank_tax (company_id, employee_id, bank_name, bank_account_number, ptkp_status)
			VALUES ($1, $2, 'BCA', $3, $4)
		`, companyID, empID, fmt.Sprintf("60100990%d", idx+1), spec.PTKP); err != nil {
			return nil, fmt.Errorf("insert nusantara bank_tax: %w", err)
		}

		if _, err := tx.Exec(ctx, `
			INSERT INTO employee_salaries (company_id, employee_id, basic_salary, fixed_allowance)
			VALUES ($1, $2, $3, $4)
		`, companyID, empID, spec.BasicSalary, spec.FixedAllowance); err != nil {
			return nil, fmt.Errorf("insert nusantara salary: %w", err)
		}

		if _, err := tx.Exec(ctx, `
			INSERT INTO leave_balances (company_id, employee_id, leave_type_id, period_year, balance, used)
			VALUES ($1, $2, $3, $4, 12, 0)
		`, companyID, empID, annualLeaveID, nowWIB.Year()); err != nil {
			return nil, fmt.Errorf("insert nusantara leave balance: %w", err)
		}

		// add 5 recent weekday attendance rows for tenant isolation checks
		added := 0
		for offset := 1; added < 5 && offset <= 14; offset++ {
			d := nowWIB.AddDate(0, 0, -offset)
			if d.Weekday() == time.Saturday || d.Weekday() == time.Sunday {
				continue
			}
			clockIn := time.Date(d.Year(), d.Month(), d.Day(), 8, 56, 0, 0, wibLoc)
			clockOut := time.Date(d.Year(), d.Month(), d.Day(), 18, 4, 0, 0, wibLoc)
			if _, err := tx.Exec(ctx, `
				INSERT INTO attendances (
					company_id, employee_id, attendance_date, clock_in, clock_out,
					clock_in_latitude, clock_in_longitude, clock_out_latitude, clock_out_longitude,
					similarity_score, status
				) VALUES ($1, $2, $3::date, $4, $5, -6.2607, 106.8132, -6.2607, 106.8132, 0.9300, $6)
			`, companyID, empID, d.Format("2006-01-02"), clockIn, clockOut, domain.AttendanceStatusPresent); err != nil {
				return nil, fmt.Errorf("insert nusantara attendance: %w", err)
			}
			added++
			attCount++
		}
	}

	if err := insertAuditLog(
		ctx, tx, companyID, adminUserID,
		"CREATE_BRANCH", "branches", branchID,
		map[string]any{"name": "Jakarta Studio", "radius_meters": 100},
		nowWIB.AddDate(0, 0, -10),
	); err != nil {
		return nil, err
	}

	return &seedCompanySummary{
		CompanyID:       companyID,
		CompanyName:     "PT Nusantara Kreatif",
		CompanyCode:     "NUSANTARA",
		EmployeeCount:   len(empSpecs),
		AttendanceCount: attCount,
	}, nil
}
