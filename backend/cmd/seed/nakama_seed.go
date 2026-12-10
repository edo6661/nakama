package main

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/nakama-hris/backend/internal/domain"
	"github.com/nakama-hris/backend/internal/usecase"
)

type seededEmployee struct {
	ID             uuid.UUID
	UserID         uuid.UUID
	Email          string
	NIK            string
	FullName       string
	Role           string
	BranchID       uuid.UUID
	BranchLat      float64
	BranchLng      float64
	DepartmentID   uuid.UUID
	PositionID     uuid.UUID
	ShiftID        uuid.UUID
	ShiftStartHour int
	ShiftStartMin  int
	ShiftEndHour   int
	ShiftEndMin    int
	ReportsToID    *uuid.UUID
	PTKPStatus     string
	BasicSalary    float64
	FixedAllowance float64
	HasFace        bool
}

func seedNakamaCompany(
	ctx context.Context,
	tx pgx.Tx,
	passwordHash string,
	nowWIB time.Time,
	wibLoc *time.Location,
	terRates []domain.Pph21TerRate,
) (*seedCompanySummary, error) {
	companyID, err := insertCompany(ctx, tx, "PT Nakama Teknologi Indonesia", "NAKAMA", companySettingsInput{
		WorkDaysPerWeek:         5,
		FaceSimilarityThreshold: 0.80,
		PayrollCutoffDay:        25,
		ManpowerApprovalPolicy:  domain.ManpowerPolicyDirectManager,
	})
	if err != nil {
		return nil, err
	}
	if err := updateCompanyBranding(ctx, tx, companyID, companyBrandingInput{
		Address:        "Jl. Jend. Sudirman Kav. 52-53, South Jakarta 12190",
		TaxID:          "01.234.567.8-012.000",
		SignatoryName:  "Sari Wulandari",
		SignatoryTitle: "Head of People & HC",
		BrandColor:     "#0F172A",
	}); err != nil {
		return nil, err
	}

	// 1. master branches
	jakartaID, err := insertBranch(ctx, tx, companyID, "Jakarta HQ", "Jl. Jend. Sudirman Kav. 52-53, Jakarta Selatan", -6.2088, 106.8456, 150)
	if err != nil {
		return nil, err
	}
	bandungID, err := insertBranch(ctx, tx, companyID, "Bandung Hub", "Jl. Asia Afrika No. 112, Bandung", -6.9175, 107.6191, 100)
	if err != nil {
		return nil, err
	}

	// 2. master departments (4)
	engDeptID, err := insertDepartment(ctx, tx, companyID, "Engineering")
	if err != nil {
		return nil, err
	}
	prodDeptID, err := insertDepartment(ctx, tx, companyID, "Product")
	if err != nil {
		return nil, err
	}
	hcDeptID, err := insertDepartment(ctx, tx, companyID, "People & HC")
	if err != nil {
		return nil, err
	}
	finDeptID, err := insertDepartment(ctx, tx, companyID, "Finance")
	if err != nil {
		return nil, err
	}

	// 3. master positions (6)
	posEngMgrID, err := insertPosition(ctx, tx, companyID, engDeptID, "Engineering Manager")
	if err != nil {
		return nil, err
	}
	posSweID, err := insertPosition(ctx, tx, companyID, engDeptID, "Software Engineer")
	if err != nil {
		return nil, err
	}
	posPmID, err := insertPosition(ctx, tx, companyID, prodDeptID, "Product Manager")
	if err != nil {
		return nil, err
	}
	posUiUxID, err := insertPosition(ctx, tx, companyID, prodDeptID, "UI/UX Designer")
	if err != nil {
		return nil, err
	}
	posHcMgrID, err := insertPosition(ctx, tx, companyID, hcDeptID, "HC Manager")
	if err != nil {
		return nil, err
	}
	posFinSpecID, err := insertPosition(ctx, tx, companyID, finDeptID, "Finance & Tax Specialist")
	if err != nil {
		return nil, err
	}

	// 4. master shifts (2)
	regularShiftID, err := insertShift(ctx, tx, companyID, "Regular", "09:00:00", "18:00:00", 15)
	if err != nil {
		return nil, err
	}
	earlyShiftID, err := insertShift(ctx, tx, companyID, "Early", "08:00:00", "17:00:00", 15)
	if err != nil {
		return nil, err
	}

	// 5. master holidays
	holidaySet, holidayDates, err := seedNakamaHolidays(ctx, tx, companyID, nowWIB, wibLoc)
	if err != nil {
		return nil, err
	}

	// 6. master leave types (3)
	annualLeaveID, err := insertLeaveType(ctx, tx, companyID, "Cuti Tahunan", 12)
	if err != nil {
		return nil, err
	}
	sickLeaveID, err := insertLeaveType(ctx, tx, companyID, "Izin Sakit", 12)
	if err != nil {
		return nil, err
	}
	specialLeaveID, err := insertLeaveType(ctx, tx, companyID, "Cuti Menikah/Khusus", 3)
	if err != nil {
		return nil, err
	}
	leaveTypeIDs := []struct {
		ID    uuid.UUID
		Quota int
	}{
		{ID: annualLeaveID, Quota: 12},
		{ID: sickLeaveID, Quota: 12},
		{ID: specialLeaveID, Quota: 3},
	}

	// 7. company admin account (no employee profile, barred from payroll by rbac)
	adminUserID, err := insertUser(ctx, tx, "admin@nakamatech.id", passwordHash, false)
	if err != nil {
		return nil, err
	}
	if err := insertUserCompany(ctx, tx, adminUserID, companyID, domain.RoleAdmin); err != nil {
		return nil, err
	}

	// 8. employees (3 demo personas + 6 additional employees = 9 total)
	type empSpec struct {
		Email          string
		Role           string
		NIK            string
		FullName       string
		Phone          string
		Gender         string
		JoinDate       string
		EmpStatus      string
		BranchID       uuid.UUID
		BranchLat      float64
		BranchLng      float64
		DepartmentID   uuid.UUID
		PositionID     uuid.UUID
		ShiftID        uuid.UUID
		ShiftStartHour int
		ShiftStartMin  int
		ShiftEndHour   int
		ShiftEndMin    int
		ManagerEmail   string
		BankName       string
		BankAccount    string
		NPWP           string
		PTKPStatus     string
		BpjsKes        string
		BpjsTk         string
		BasicSalary    float64
		FixedAllowance float64
		HasFace        bool
	}

	// acyclic hierarchy: manager is top-level (gets REPORTS_TO_REQUIRED on leave by design); hc -> manager
	specs := []empSpec{
		{
			Email: "manager@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2024-002", FullName: "Budi Santoso", Phone: "+6281210001002", Gender: "MALE",
			JoinDate: "2024-02-01", EmpStatus: domain.EmploymentStatusPermanent,
			BranchID: jakartaID, BranchLat: -6.2088, BranchLng: 106.8456,
			DepartmentID: engDeptID, PositionID: posEngMgrID,
			ShiftID: regularShiftID, ShiftStartHour: 9, ShiftStartMin: 0, ShiftEndHour: 18, ShiftEndMin: 0,
			BankName: "Mandiri", BankAccount: "1240009182002", NPWP: "09.254.294.3-002.000", PTKPStatus: "K/3",
			BpjsKes: "0001428910002", BpjsTk: "240110001002",
			BasicSalary: 22_000_000, FixedAllowance: 6_000_000, HasFace: true,
		},
		{
			Email: "hc@nakamatech.id", Role: domain.RoleHC,
			NIK: "NKM-2024-001", FullName: "Sari Wulandari", Phone: "+6281210001001", Gender: "FEMALE",
			JoinDate: "2024-01-15", EmpStatus: domain.EmploymentStatusPermanent,
			BranchID: jakartaID, BranchLat: -6.2088, BranchLng: 106.8456,
			DepartmentID: hcDeptID, PositionID: posHcMgrID,
			ShiftID: regularShiftID, ShiftStartHour: 9, ShiftStartMin: 0, ShiftEndHour: 18, ShiftEndMin: 0,
			ManagerEmail: "manager@nakamatech.id",
			BankName:     "BCA", BankAccount: "5210045101", NPWP: "09.254.294.3-001.000", PTKPStatus: "K/1",
			BpjsKes: "0001428910001", BpjsTk: "240110001001",
			BasicSalary: 15_000_000, FixedAllowance: 3_000_000, HasFace: true,
		},
		{
			Email: "karyawan@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2025-003", FullName: "Andi Pratama", Phone: "+6281210001003", Gender: "MALE",
			JoinDate: "2025-01-06", EmpStatus: domain.EmploymentStatusPermanent,
			BranchID: jakartaID, BranchLat: -6.2088, BranchLng: 106.8456,
			DepartmentID: engDeptID, PositionID: posSweID,
			ShiftID: regularShiftID, ShiftStartHour: 9, ShiftStartMin: 0, ShiftEndHour: 18, ShiftEndMin: 0,
			ManagerEmail: "manager@nakamatech.id",
			BankName:     "BCA", BankAccount: "5210045103", NPWP: "09.254.294.3-003.000", PTKPStatus: "TK/0",
			BpjsKes: "0001428910003", BpjsTk: "240110001003",
			// leave face_embedding NULL so recruiter can test live webcam enrollment immediately
			BasicSalary: 10_000_000, FixedAllowance: 2_500_000, HasFace: false,
		},
		{
			Email: "nadia@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2025-004", FullName: "Nadia Putri", Phone: "+6281210001004", Gender: "FEMALE",
			JoinDate: "2025-02-10", EmpStatus: domain.EmploymentStatusPermanent,
			BranchID: jakartaID, BranchLat: -6.2088, BranchLng: 106.8456,
			DepartmentID: engDeptID, PositionID: posSweID,
			ShiftID: regularShiftID, ShiftStartHour: 9, ShiftStartMin: 0, ShiftEndHour: 18, ShiftEndMin: 0,
			ManagerEmail: "manager@nakamatech.id",
			BankName:     "BNI", BankAccount: "0192837404", NPWP: "09.254.294.3-004.000", PTKPStatus: "TK/1",
			BpjsKes: "0001428910004", BpjsTk: "240110001004",
			BasicSalary: 9_000_000, FixedAllowance: 1_500_000, HasFace: true,
		},
		{
			Email: "reza@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2025-005", FullName: "Reza Firmansyah", Phone: "+6281210001005", Gender: "MALE",
			JoinDate: "2025-03-03", EmpStatus: domain.EmploymentStatusPermanent,
			BranchID: bandungID, BranchLat: -6.9175, BranchLng: 107.6191,
			DepartmentID: engDeptID, PositionID: posSweID,
			ShiftID: regularShiftID, ShiftStartHour: 9, ShiftStartMin: 0, ShiftEndHour: 18, ShiftEndMin: 0,
			ManagerEmail: "manager@nakamatech.id",
			BankName:     "BCA", BankAccount: "5210045105", NPWP: "09.254.294.3-005.000", PTKPStatus: "K/0",
			BpjsKes: "0001428910005", BpjsTk: "240110001005",
			BasicSalary: 11_500_000, FixedAllowance: 2_000_000, HasFace: true,
		},
		{
			Email: "citra@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2024-006", FullName: "Citra Lestari", Phone: "+6281210001006", Gender: "FEMALE",
			JoinDate: "2024-06-03", EmpStatus: domain.EmploymentStatusPermanent,
			BranchID: jakartaID, BranchLat: -6.2088, BranchLng: 106.8456,
			DepartmentID: prodDeptID, PositionID: posPmID,
			ShiftID: earlyShiftID, ShiftStartHour: 8, ShiftStartMin: 0, ShiftEndHour: 17, ShiftEndMin: 0,
			ManagerEmail: "hc@nakamatech.id",
			BankName:     "Mandiri", BankAccount: "1240009182006", NPWP: "09.254.294.3-006.000", PTKPStatus: "K/1",
			BpjsKes: "0001428910006", BpjsTk: "240110001006",
			BasicSalary: 16_500_000, FixedAllowance: 3_500_000, HasFace: true,
		},
		{
			Email: "fajar@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2025-007", FullName: "Fajar Nugroho", Phone: "+6281210001007", Gender: "MALE",
			JoinDate: "2025-04-01", EmpStatus: domain.EmploymentStatusContract,
			BranchID: bandungID, BranchLat: -6.9175, BranchLng: 107.6191,
			DepartmentID: prodDeptID, PositionID: posUiUxID,
			ShiftID: regularShiftID, ShiftStartHour: 9, ShiftStartMin: 0, ShiftEndHour: 18, ShiftEndMin: 0,
			ManagerEmail: "citra@nakamatech.id",
			BankName:     "BRI", BankAccount: "034101000707", NPWP: "09.254.294.3-007.000", PTKPStatus: "TK/0",
			BpjsKes: "0001428910007", BpjsTk: "240110001007",
			BasicSalary: 7_500_000, FixedAllowance: 1_500_000, HasFace: true,
		},
		{
			Email: "dewi@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2025-008", FullName: "Dewi Anggraini", Phone: "+6281210001008", Gender: "FEMALE",
			JoinDate: "2025-05-05", EmpStatus: domain.EmploymentStatusPermanent,
			BranchID: jakartaID, BranchLat: -6.2088, BranchLng: 106.8456,
			DepartmentID: finDeptID, PositionID: posFinSpecID,
			ShiftID: regularShiftID, ShiftStartHour: 9, ShiftStartMin: 0, ShiftEndHour: 18, ShiftEndMin: 0,
			ManagerEmail: "hc@nakamatech.id",
			BankName:     "BCA", BankAccount: "5210045108", NPWP: "09.254.294.3-008.000", PTKPStatus: "K/0",
			BpjsKes: "0001428910008", BpjsTk: "240110001008",
			BasicSalary: 8_500_000, FixedAllowance: 1_500_000, HasFace: true,
		},
		{
			Email: "bagas@nakamatech.id", Role: domain.RoleEmployee,
			NIK: "NKM-2025-009", FullName: "Bagas Saputra", Phone: "+6281210001009", Gender: "MALE",
			JoinDate: "2025-07-01", EmpStatus: domain.EmploymentStatusProbation,
			BranchID: bandungID, BranchLat: -6.9175, BranchLng: 107.6191,
			DepartmentID: finDeptID, PositionID: posFinSpecID,
			ShiftID: earlyShiftID, ShiftStartHour: 8, ShiftStartMin: 0, ShiftEndHour: 17, ShiftEndMin: 0,
			ManagerEmail: "hc@nakamatech.id",
			BankName:     "BNI", BankAccount: "0192837409", NPWP: "09.254.294.3-009.000", PTKPStatus: "TK/0",
			BpjsKes: "0001428910009", BpjsTk: "240110001009",
			BasicSalary: 4_750_000, FixedAllowance: 750_000, HasFace: true,
		},
	}

	employees := make([]seededEmployee, 0, len(specs))
	empByEmail := make(map[string]seededEmployee, len(specs))

	for idx, spec := range specs {
		userID, err := insertUser(ctx, tx, spec.Email, passwordHash, false)
		if err != nil {
			return nil, err
		}
		if err := insertUserCompany(ctx, tx, userID, companyID, spec.Role); err != nil {
			return nil, err
		}

		var reportsToID *uuid.UUID
		if spec.ManagerEmail != "" {
			mgr, ok := empByEmail[spec.ManagerEmail]
			if !ok {
				return nil, fmt.Errorf("manager %s must be seeded before %s", spec.ManagerEmail, spec.Email)
			}
			mgrID := mgr.ID
			reportsToID = &mgrID
		}

		var faceEmbeddingJSON *string
		if spec.HasFace {
			rawVec, err := buildDeterministicEmbedding(idx + 1)
			if err != nil {
				return nil, err
			}
			s := string(rawVec)
			faceEmbeddingJSON = &s
		}

		var empID uuid.UUID
		err = tx.QueryRow(ctx, `
			INSERT INTO employees (
				company_id, user_id, nik, full_name, phone, gender, join_date,
				employment_status, reports_to_id, branch_id, department_id, position_id, shift_id,
				status, face_embedding, face_photo_url
			) VALUES (
				$1, $2, $3, $4, $5, $6, $7::date,
				$8, $9, $10, $11, $12, $13,
				$14, $15::jsonb, NULL
			)
			RETURNING id
		`,
			companyID, userID, spec.NIK, spec.FullName, spec.Phone, spec.Gender, spec.JoinDate,
			spec.EmpStatus, reportsToID, spec.BranchID, spec.DepartmentID, spec.PositionID, spec.ShiftID,
			domain.EmployeeStatusActive, faceEmbeddingJSON,
		).Scan(&empID)
		if err != nil {
			return nil, fmt.Errorf("insert employee %s: %w", spec.Email, err)
		}

		// schema invariant: employee_bank_tax and employee_salaries must always include company_id
		_, err = tx.Exec(ctx, `
			INSERT INTO employee_bank_tax (
				company_id, employee_id, bank_name, bank_account_number, npwp, ptkp_status, bpjs_kes_number, bpjs_tk_number
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		`, companyID, empID, spec.BankName, spec.BankAccount, spec.NPWP, spec.PTKPStatus, spec.BpjsKes, spec.BpjsTk)
		if err != nil {
			return nil, fmt.Errorf("insert employee_bank_tax for %s: %w", spec.Email, err)
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO employee_salaries (
				company_id, employee_id, basic_salary, fixed_allowance
			) VALUES ($1, $2, $3, $4)
		`, companyID, empID, spec.BasicSalary, spec.FixedAllowance)
		if err != nil {
			return nil, fmt.Errorf("insert employee_salaries for %s: %w", spec.Email, err)
		}

		seeded := seededEmployee{
			ID:             empID,
			UserID:         userID,
			Email:          spec.Email,
			NIK:            spec.NIK,
			FullName:       spec.FullName,
			Role:           spec.Role,
			BranchID:       spec.BranchID,
			BranchLat:      spec.BranchLat,
			BranchLng:      spec.BranchLng,
			DepartmentID:   spec.DepartmentID,
			PositionID:     spec.PositionID,
			ShiftID:        spec.ShiftID,
			ShiftStartHour: spec.ShiftStartHour,
			ShiftStartMin:  spec.ShiftStartMin,
			ShiftEndHour:   spec.ShiftEndHour,
			ShiftEndMin:    spec.ShiftEndMin,
			ReportsToID:    reportsToID,
			PTKPStatus:     spec.PTKPStatus,
			BasicSalary:    spec.BasicSalary,
			FixedAllowance: spec.FixedAllowance,
			HasFace:        spec.HasFace,
		}
		employees = append(employees, seeded)
		empByEmail[spec.Email] = seeded
	}

	// 9. leave balances & leave requests (seeded before attendance so approved leave days skip attendance)
	startWindow := nowWIB.AddDate(0, 0, -60)
	futureWindow := nowWIB.AddDate(0, 0, 30)
	balanceYearsMap := map[int]bool{
		nowWIB.Year():       true,
		startWindow.Year():  true,
		futureWindow.Year(): true,
	}
	for year := range balanceYearsMap {
		for _, emp := range employees {
			for _, lt := range leaveTypeIDs {
				if _, err := tx.Exec(ctx, `
					INSERT INTO leave_balances (company_id, employee_id, leave_type_id, period_year, balance, used)
					VALUES ($1, $2, $3, $4, $5, 0)
					ON CONFLICT (employee_id, leave_type_id, period_year) DO NOTHING
				`, companyID, emp.ID, lt.ID, year, lt.Quota); err != nil {
					return nil, fmt.Errorf("init leave_balances for %s: %w", emp.Email, err)
				}
			}
		}
	}

	approvedLeaveDays, err := seedNakamaLeaves(ctx, tx, companyID, empByEmail, annualLeaveID, sickLeaveID, holidaySet, holidayDates, nowWIB, wibLoc)
	if err != nil {
		return nil, err
	}

	// 10. 60-day attendance history + 2 pending attendance corrections
	attCount, err := seedNakamaAttendances(ctx, tx, companyID, employees, empByEmail, holidaySet, approvedLeaveDays, nowWIB, wibLoc)
	if err != nil {
		return nil, err
	}

	// 11. payroll periods (T-2 finalized, T-1 finalized, T-0 draft for generate demo) using PayrollEngine
	payrollCount, lastFinalizedPeriodID, err := seedNakamaPayrolls(ctx, tx, companyID, employees, holidayDates, terRates, nowWIB, wibLoc)
	if err != nil {
		return nil, err
	}

	// 12. recruitment (2 approved+published, 1 pending, applicants across kanban stages)
	if err := seedNakamaRecruitment(ctx, tx, companyID, empByEmail, posSweID, posUiUxID, nowWIB); err != nil {
		return nil, err
	}

	// 13. kpis (current quarter + previous quarter)
	if err := seedNakamaKPIs(ctx, tx, companyID, empByEmail, nowWIB); err != nil {
		return nil, err
	}

	// 14. notifications, audit logs, and cron logs
	if err := seedNakamaLogsAndNotifications(
		ctx, tx, companyID, adminUserID, empByEmail, jakartaID, engDeptID, lastFinalizedPeriodID, nowWIB, wibLoc,
	); err != nil {
		return nil, err
	}

	return &seedCompanySummary{
		CompanyID:          companyID,
		CompanyName:        "PT Nakama Teknologi Indonesia",
		CompanyCode:        "NAKAMA",
		EmployeeCount:      len(employees),
		AttendanceCount:    attCount,
		PayrollPeriodCount: payrollCount,
	}, nil
}

func seedNakamaHolidays(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	nowWIB time.Time,
	wibLoc *time.Location,
) (map[string]bool, []time.Time, error) {
	holidaySet := make(map[string]bool)
	holidayDates := make([]time.Time, 0)

	addHol := func(d time.Time, name string, isNational bool) error {
		ds := d.In(wibLoc).Format("2006-01-02")
		if holidaySet[ds] {
			return nil
		}
		if _, err := insertHoliday(ctx, tx, companyID, ds, name, isNational); err != nil {
			return err
		}
		holidaySet[ds] = true
		holidayDates = append(holidayDates, time.Date(d.In(wibLoc).Year(), d.In(wibLoc).Month(), d.In(wibLoc).Day(), 0, 0, 0, 0, wibLoc))
		return nil
	}

	year := nowWIB.Year()
	fixedHolidays := []struct {
		Month time.Month
		Day   int
		Name  string
	}{
		{time.January, 1, "New Year's Day"},
		{time.May, 1, "International Labor Day"},
		{time.June, 1, "Pancasila Day"},
		{time.August, 17, "Indonesian Independence Day"},
		{time.December, 25, "Christmas Day"},
	}

	for _, fh := range fixedHolidays {
		if err := addHol(time.Date(year, fh.Month, fh.Day, 0, 0, 0, 0, wibLoc), fh.Name, true); err != nil {
			return nil, nil, err
		}
	}

	// include previous year's dec 25 when 60-day window crosses into prior year
	if nowWIB.AddDate(0, 0, -60).Year() < year {
		if err := addHol(time.Date(year-1, time.December, 25, 0, 0, 0, 0, wibLoc), "Christmas Day", true); err != nil {
			return nil, nil, err
		}
	}

	// place one company holiday inside the T-1 month so holiday exclusions appear in 60-day trends & payroll
	companyDay := findPreviousWeekday(nowWIB.AddDate(0, 0, -25), holidaySet, wibLoc)
	if err := addHol(companyDay, "Nakama Annual Foundation Day", false); err != nil {
		return nil, nil, err
	}

	return holidaySet, holidayDates, nil
}

func seedNakamaLeaves(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	empByEmail map[string]seededEmployee,
	annualLeaveID, sickLeaveID uuid.UUID,
	holidaySet map[string]bool,
	holidayDates []time.Time,
	nowWIB time.Time,
	wibLoc *time.Location,
) (map[uuid.UUID]map[string]bool, error) {
	approvedDates := make(map[uuid.UUID]map[string]bool)
	markApprovedDate := func(empID uuid.UUID, start, end time.Time) {
		if approvedDates[empID] == nil {
			approvedDates[empID] = make(map[string]bool)
		}
		for d := start; !d.After(end); d = d.AddDate(0, 0, 1) {
			wd := d.Weekday()
			ds := d.Format("2006-01-02")
			if wd != time.Saturday && wd != time.Sunday && !holidaySet[ds] {
				approvedDates[empID][ds] = true
			}
		}
	}

	karyawan := empByEmail["karyawan@nakamatech.id"]
	nadia := empByEmail["nadia@nakamatech.id"]
	reza := empByEmail["reza@nakamatech.id"]
	fajar := empByEmail["fajar@nakamatech.id"]
	manager := empByEmail["manager@nakamatech.id"]
	hc := empByEmail["hc@nakamatech.id"]

	// approved leave 1: karyawan 2 working days ~35 days ago
	app1Start := findPreviousWeekday(nowWIB.AddDate(0, 0, -35), holidaySet, wibLoc)
	app1End := findNextWorkingDay(app1Start, 1, holidaySet, wibLoc)
	app1Days, err := domain.CalculateEffectiveWorkingDays(app1Start, app1End, 5, holidayDates)
	if err != nil {
		return nil, fmt.Errorf("calc approved leave 1 days: %w", err)
	}
	app1ActionAt := app1Start.AddDate(0, 0, -3)
	if _, err := tx.Exec(ctx, `
		INSERT INTO leave_requests (
			company_id, employee_id, leave_type_id, start_date, end_date, total_days,
			reason, status, approved_by, action_at, created_at
		) VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10, $11)
	`, companyID, karyawan.ID, annualLeaveID, app1Start.Format("2006-01-02"), app1End.Format("2006-01-02"), app1Days,
		"Family gathering in Bandung", domain.LeaveStatusApproved, manager.ID, app1ActionAt, app1ActionAt.Add(-6*time.Hour)); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE leave_balances SET used = used + $1
		WHERE company_id = $2 AND employee_id = $3 AND leave_type_id = $4 AND period_year = $5
	`, app1Days, companyID, karyawan.ID, annualLeaveID, app1Start.Year()); err != nil {
		return nil, err
	}
	markApprovedDate(karyawan.ID, app1Start, app1End)

	// approved leave 2: nadia 1 working day sick leave ~20 days ago
	app2Start := findPreviousWeekday(nowWIB.AddDate(0, 0, -20), holidaySet, wibLoc)
	app2Days, err := domain.CalculateEffectiveWorkingDays(app2Start, app2Start, 5, holidayDates)
	if err != nil {
		return nil, fmt.Errorf("calc approved leave 2 days: %w", err)
	}
	app2ActionAt := app2Start.Add(9 * time.Hour)
	if _, err := tx.Exec(ctx, `
		INSERT INTO leave_requests (
			company_id, employee_id, leave_type_id, start_date, end_date, total_days,
			reason, status, approved_by, action_at, created_at
		) VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10, $11)
	`, companyID, nadia.ID, sickLeaveID, app2Start.Format("2006-01-02"), app2Start.Format("2006-01-02"), app2Days,
		"Seasonal fever and doctor rest advisory", domain.LeaveStatusApproved, manager.ID, app2ActionAt, app2Start.Add(7*time.Hour)); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE leave_balances SET used = used + $1
		WHERE company_id = $2 AND employee_id = $3 AND leave_type_id = $4 AND period_year = $5
	`, app2Days, companyID, nadia.ID, sickLeaveID, app2Start.Year()); err != nil {
		return nil, err
	}
	markApprovedDate(nadia.ID, app2Start, app2Start)

	// pending leave 1: karyawan upcoming 2 working days
	pend1Start := findNextWorkingDay(nowWIB, 5, holidaySet, wibLoc)
	pend1End := findNextWorkingDay(pend1Start, 1, holidaySet, wibLoc)
	pend1Days, err := domain.CalculateEffectiveWorkingDays(pend1Start, pend1End, 5, holidayDates)
	if err != nil {
		return nil, fmt.Errorf("calc pending leave 1 days: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO leave_requests (
			company_id, employee_id, leave_type_id, start_date, end_date, total_days, reason, status
		) VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8)
	`, companyID, karyawan.ID, annualLeaveID, pend1Start.Format("2006-01-02"), pend1End.Format("2006-01-02"), pend1Days,
		"Year-end family trip to Yogyakarta", domain.LeaveStatusPending); err != nil {
		return nil, err
	}

	// pending leave 2: reza upcoming 1 working day
	pend2Start := findNextWorkingDay(nowWIB, 8, holidaySet, wibLoc)
	pend2Days, err := domain.CalculateEffectiveWorkingDays(pend2Start, pend2Start, 5, holidayDates)
	if err != nil {
		return nil, fmt.Errorf("calc pending leave 2 days: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO leave_requests (
			company_id, employee_id, leave_type_id, start_date, end_date, total_days, reason, status
		) VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8)
	`, companyID, reza.ID, annualLeaveID, pend2Start.Format("2006-01-02"), pend2Start.Format("2006-01-02"), pend2Days,
		"Passport renewal appointment", domain.LeaveStatusPending); err != nil {
		return nil, err
	}

	// rejected leave: fajar (used quota remains untouched)
	rejStart := findPreviousWeekday(nowWIB.AddDate(0, 0, -12), holidaySet, wibLoc)
	rejEnd := findNextWorkingDay(rejStart, 1, holidaySet, wibLoc)
	rejDays, err := domain.CalculateEffectiveWorkingDays(rejStart, rejEnd, 5, holidayDates)
	if err != nil {
		return nil, fmt.Errorf("calc rejected leave days: %w", err)
	}
	rejActionAt := rejStart.AddDate(0, 0, -2)
	if _, err := tx.Exec(ctx, `
		INSERT INTO leave_requests (
			company_id, employee_id, leave_type_id, start_date, end_date, total_days,
			reason, status, approved_by, action_at, created_at, review_note
		) VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10, $11, $12)
	`, companyID, fajar.ID, annualLeaveID, rejStart.Format("2006-01-02"), rejEnd.Format("2006-01-02"), rejDays,
		"Personal holiday during sprint release freeze", domain.LeaveStatusRejected, hc.ID, rejActionAt, rejActionAt.Add(-4*time.Hour),
		"Sprint release freeze: no annual leave can be approved during these dates. Please reschedule after the release."); err != nil {
		return nil, err
	}

	return approvedDates, nil
}

func seedNakamaAttendances(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	employees []seededEmployee,
	empByEmail map[string]seededEmployee,
	holidaySet map[string]bool,
	approvedLeaveDays map[uuid.UUID]map[string]bool,
	nowWIB time.Time,
	wibLoc *time.Location,
) (int, error) {
	today := time.Date(nowWIB.Year(), nowWIB.Month(), nowWIB.Day(), 0, 0, 0, 0, wibLoc)
	startDay := today.AddDate(0, 0, -60)
	yesterday := today.AddDate(0, 0, -1)

	totalInserted := 0
	var karyawanCorrAttID, nadiaCorrAttID, fajarRejCorrAttID uuid.UUID
	var karyawanCorrDate, nadiaCorrDate, fajarRejCorrDate time.Time

	dayIdx := 0
	for d := startDay; !d.After(yesterday); d = d.AddDate(0, 0, 1) {
		wd := d.Weekday()
		if wd == time.Saturday || wd == time.Sunday {
			continue
		}
		ds := d.Format("2006-01-02")
		if holidaySet[ds] {
			continue
		}
		dayIdx++

		for empIdx, emp := range employees {
			if approvedLeaveDays[emp.ID] != nil && approvedLeaveDays[emp.ID][ds] {
				continue
			}

			// deterministic distribution: ~85% PRESENT, ~10% LATE, ~5% ALPHA
			bucket := (dayIdx*7 + empIdx*13 + 3) % 20
			status := domain.AttendanceStatusPresent
			switch {
			case bucket == 19:
				status = domain.AttendanceStatusAlpha
			case bucket == 17 || bucket == 18:
				status = domain.AttendanceStatusLate
			}

			// guarantee recent non-present records for correction demo on karyawan & nadia
			daysAgo := int(today.Sub(d).Hours() / 24)
			if emp.Email == "karyawan@nakamatech.id" && daysAgo >= 2 && daysAgo <= 5 && karyawanCorrAttID == uuid.Nil {
				status = domain.AttendanceStatusLate
			}
			if emp.Email == "nadia@nakamatech.id" && daysAgo >= 3 && daysAgo <= 7 && nadiaCorrAttID == uuid.Nil {
				status = domain.AttendanceStatusAlpha
			}
			if emp.Email == "fajar@nakamatech.id" && daysAgo >= 8 && daysAgo <= 14 && fajarRejCorrAttID == uuid.Nil {
				status = domain.AttendanceStatusLate
			}

			var attID uuid.UUID
			if status == domain.AttendanceStatusAlpha {
				err := tx.QueryRow(ctx, `
					INSERT INTO attendances (
						company_id, employee_id, attendance_date, status, notes
					) VALUES ($1, $2, $3::date, $4, $5)
					RETURNING id
				`, companyID, emp.ID, ds, domain.AttendanceStatusAlpha, "Auto-marked ALPHA by 23:59 WIB scheduler").Scan(&attID)
				if err != nil {
					return 0, fmt.Errorf("insert alpha attendance (%s, %s): %w", emp.Email, ds, err)
				}
			} else {
				shiftStart := time.Date(d.Year(), d.Month(), d.Day(), emp.ShiftStartHour, emp.ShiftStartMin, 0, 0, wibLoc)
				shiftEnd := time.Date(d.Year(), d.Month(), d.Day(), emp.ShiftEndHour, emp.ShiftEndMin, 0, 0, wibLoc)

				var clockIn time.Time
				if status == domain.AttendanceStatusPresent {
					offsetMin := -10 + ((dayIdx + empIdx) % 18) // -10m to +7m around shift start
					clockIn = shiftStart.Add(time.Duration(offsetMin) * time.Minute)
				} else {
					lateMin := 20 + ((dayIdx*3 + empIdx) % 35) // +20m to +54m after shift start
					clockIn = shiftStart.Add(time.Duration(lateMin) * time.Minute)
				}
				clockOut := shiftEnd.Add(time.Duration(5+((dayIdx+empIdx*2)%30)) * time.Minute)

				latOffset := float64((dayIdx+empIdx)%5-2) * 0.00004
				lngOffset := float64((dayIdx*2+empIdx)%5-2) * 0.00004
				simScore := 0.8700 + float64((dayIdx+empIdx*3)%11)*0.0090

				err := tx.QueryRow(ctx, `
					INSERT INTO attendances (
						company_id, employee_id, attendance_date,
						clock_in, clock_out,
						clock_in_latitude, clock_in_longitude,
						clock_out_latitude, clock_out_longitude,
						similarity_score, status
					) VALUES (
						$1, $2, $3::date,
						$4, $5,
						$6, $7,
						$8, $9,
						$10, $11
					)
					RETURNING id
				`,
					companyID, emp.ID, ds,
					clockIn, clockOut,
					emp.BranchLat+latOffset, emp.BranchLng+lngOffset,
					emp.BranchLat-latOffset, emp.BranchLng-lngOffset,
					simScore, status,
				).Scan(&attID)
				if err != nil {
					return 0, fmt.Errorf("insert attendance (%s, %s): %w", emp.Email, ds, err)
				}
			}
			totalInserted++

			if emp.Email == "karyawan@nakamatech.id" && status != domain.AttendanceStatusPresent && daysAgo >= 2 && daysAgo <= 5 && karyawanCorrAttID == uuid.Nil {
				karyawanCorrAttID = attID
				karyawanCorrDate = d
			}
			if emp.Email == "nadia@nakamatech.id" && status != domain.AttendanceStatusPresent && daysAgo >= 3 && daysAgo <= 7 && nadiaCorrAttID == uuid.Nil {
				nadiaCorrAttID = attID
				nadiaCorrDate = d
			}
			if emp.Email == "fajar@nakamatech.id" && status != domain.AttendanceStatusPresent && daysAgo >= 8 && daysAgo <= 14 && fajarRejCorrAttID == uuid.Nil {
				fajarRejCorrAttID = attID
				fajarRejCorrDate = d
			}
		}
	}

	// seed 2 pending attendance corrections for manager approval queue
	karyawan := empByEmail["karyawan@nakamatech.id"]
	nadia := empByEmail["nadia@nakamatech.id"]

	if karyawanCorrAttID != uuid.Nil {
		propIn := time.Date(karyawanCorrDate.Year(), karyawanCorrDate.Month(), karyawanCorrDate.Day(), 8, 55, 0, 0, wibLoc)
		propOut := time.Date(karyawanCorrDate.Year(), karyawanCorrDate.Month(), karyawanCorrDate.Day(), 18, 10, 0, 0, wibLoc)
		if _, err := tx.Exec(ctx, `
			INSERT INTO attendance_corrections (
				company_id, attendance_id, employee_id, proposed_clock_in, proposed_clock_out, reason, status
			) VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, companyID, karyawanCorrAttID, karyawan.ID, propIn, propOut,
			"Morning client standup outside office geofence before arriving at Jakarta HQ", domain.CorrectionStatusPending); err != nil {
			return 0, fmt.Errorf("insert karyawan attendance correction: %w", err)
		}
	}

	if nadiaCorrAttID != uuid.Nil {
		propIn := time.Date(nadiaCorrDate.Year(), nadiaCorrDate.Month(), nadiaCorrDate.Day(), 8, 58, 0, 0, wibLoc)
		propOut := time.Date(nadiaCorrDate.Year(), nadiaCorrDate.Month(), nadiaCorrDate.Day(), 18, 5, 0, 0, wibLoc)
		if _, err := tx.Exec(ctx, `
			INSERT INTO attendance_corrections (
				company_id, attendance_id, employee_id, proposed_clock_in, proposed_clock_out, reason, status
			) VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, companyID, nadiaCorrAttID, nadia.ID, propIn, propOut,
			"Mobile network timeout prevented selfie upload during morning clock-in", domain.CorrectionStatusPending); err != nil {
			return 0, fmt.Errorf("insert nadia attendance correction: %w", err)
		}
	}

	// rejected correction with reviewer reason for demo history
	if fajarRejCorrAttID != uuid.Nil {
		fajar := empByEmail["fajar@nakamatech.id"]
		manager := empByEmail["manager@nakamatech.id"]
		propIn := time.Date(fajarRejCorrDate.Year(), fajarRejCorrDate.Month(), fajarRejCorrDate.Day(), 9, 0, 0, 0, wibLoc)
		propOut := time.Date(fajarRejCorrDate.Year(), fajarRejCorrDate.Month(), fajarRejCorrDate.Day(), 18, 0, 0, 0, wibLoc)
		if _, err := tx.Exec(ctx, `
			INSERT INTO attendance_corrections (
				company_id, attendance_id, employee_id, proposed_clock_in, proposed_clock_out,
				reason, status, approved_by, action_at, review_note
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		`, companyID, fajarRejCorrAttID, fajar.ID, propIn, propOut,
			"Forgot to clock in on time after the morning meeting", domain.CorrectionStatusRejected,
			manager.ID, fajarRejCorrDate.AddDate(0, 0, 1).Add(10*time.Hour),
			"No supporting evidence was attached. Please share the meeting invite or a screenshot and resubmit."); err != nil {
			return 0, fmt.Errorf("insert fajar rejected attendance correction: %w", err)
		}
	}

	return totalInserted, nil
}

func seedNakamaPayrolls(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	employees []seededEmployee,
	holidayDates []time.Time,
	terRates []domain.Pph21TerRate,
	nowWIB time.Time,
	wibLoc *time.Location,
) (int, uuid.UUID, error) {
	firstOfCurrentMonth := time.Date(nowWIB.Year(), nowWIB.Month(), 1, 0, 0, 0, 0, wibLoc)

	periods := []struct {
		Start  time.Time
		Status string
	}{
		{Start: firstOfCurrentMonth.AddDate(0, -2, 0), Status: domain.PayrollStatusFinalized},
		{Start: firstOfCurrentMonth.AddDate(0, -1, 0), Status: domain.PayrollStatusFinalized},
		// empty draft so hc can demo generate → review → finalize on first login
		{Start: firstOfCurrentMonth, Status: domain.PayrollStatusDraft},
	}

	var lastFinalizedPeriodID uuid.UUID

	for _, p := range periods {
		month := int(p.Start.Month())
		year := p.Start.Year()
		monthEnd := p.Start.AddDate(0, 1, -1)

		if p.Status == domain.PayrollStatusDraft {
			if _, err := tx.Exec(ctx, `
				INSERT INTO payroll_periods (
					company_id, period_month, period_year, total_gross, total_net, status, finalized_at
				) VALUES ($1, $2, $3, 0, 0, $4, NULL)
			`, companyID, month, year, domain.PayrollStatusDraft); err != nil {
				return 0, uuid.Nil, fmt.Errorf("insert draft payroll_period %d-%02d: %w", year, month, err)
			}
			continue
		}

		workingDays, err := domain.CalculateEffectiveWorkingDays(p.Start, monthEnd, 5, holidayDates)
		if err != nil {
			return 0, uuid.Nil, fmt.Errorf("calc working days for %d-%02d: %w", year, month, err)
		}

		// read actual alpha counts from attendances table so payslips match attendance logs 1:1
		alphaRows, err := tx.Query(ctx, `
			SELECT employee_id, COUNT(*)::int
			FROM attendances
			WHERE company_id = $1
			  AND status = 'ALPHA'
			  AND attendance_date >= $2::date
			  AND attendance_date <= $3::date
			GROUP BY employee_id
		`, companyID, p.Start.Format("2006-01-02"), monthEnd.Format("2006-01-02"))
		if err != nil {
			return 0, uuid.Nil, fmt.Errorf("query alpha counts for %d-%02d: %w", year, month, err)
		}
		alphaByEmp := make(map[uuid.UUID]int)
		for alphaRows.Next() {
			var empID uuid.UUID
			var cnt int
			if err := alphaRows.Scan(&empID, &cnt); err != nil {
				alphaRows.Close()
				return 0, uuid.Nil, err
			}
			alphaByEmp[empID] = cnt
		}
		alphaRows.Close()
		if err := alphaRows.Err(); err != nil {
			return 0, uuid.Nil, err
		}

		type computedSlip struct {
			input domain.PayrollCalculationInput
			res   domain.PayrollCalculationResult
		}
		slips := make([]computedSlip, 0, len(employees))
		var totalGross, totalNet float64

		for _, emp := range employees {
			input := domain.PayrollCalculationInput{
				EmployeeID:     emp.ID,
				BasicSalary:    emp.BasicSalary,
				FixedAllowance: emp.FixedAllowance,
				PTKPStatus:     emp.PTKPStatus,
				WorkingDays:    workingDays,
				AlphaCount:     alphaByEmp[emp.ID],
			}
			res, err := usecase.CalculateEmployeePayslip(input, terRates)
			if err != nil {
				return 0, uuid.Nil, fmt.Errorf("calculate payslip for %s (%d-%02d): %w", emp.Email, year, month, err)
			}
			totalGross += res.BasicSalary + res.FixedAllowance
			totalNet += res.TakeHomePay
			slips = append(slips, computedSlip{input: input, res: res})
		}

		var finalizedAt *time.Time
		if p.Status == domain.PayrollStatusFinalized {
			fa := time.Date(monthEnd.Year(), monthEnd.Month(), monthEnd.Day(), 17, 30, 0, 0, wibLoc)
			finalizedAt = &fa
		}

		var periodID uuid.UUID
		err = tx.QueryRow(ctx, `
			INSERT INTO payroll_periods (
				company_id, period_month, period_year, total_gross, total_net, status, finalized_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7)
			RETURNING id
		`, companyID, month, year, totalGross, totalNet, p.Status, finalizedAt).Scan(&periodID)
		if err != nil {
			return 0, uuid.Nil, fmt.Errorf("insert payroll_period %d-%02d: %w", year, month, err)
		}
		if p.Status == domain.PayrollStatusFinalized {
			lastFinalizedPeriodID = periodID
		}

		for _, s := range slips {
			ps := usecase.NewCalculatedPayslip(companyID, periodID, s.input, s.res)
			var verificationCode *string
			if p.Status == domain.PayrollStatusFinalized {
				code := uuid.NewString()
				verificationCode = &code
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO payslips (
					company_id, payroll_period_id, employee_id,
					basic_salary, allowance, working_days, alpha_count, alpha_cut,
					bpjs_kes_cut, bpjs_tk_cut, pph21_ter_cut, take_home_pay,
					taxable_gross, ter_category, ter_rate, ptkp_status, bpjs_kes_basis, bpjs_jp_basis,
					verification_code
				) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
			`,
				ps.CompanyID, ps.PayrollPeriodID, ps.EmployeeID,
				ps.BasicSalary, ps.Allowance, ps.WorkingDays, ps.AlphaCount, ps.AlphaCut,
				ps.BpjsKesCut, ps.BpjsTkCut, ps.Pph21TerCut, ps.TakeHomePay,
				ps.TaxableGross, ps.TERCategory, ps.TERRate, ps.PTKPStatus, ps.BpjsKesBasis, ps.BpjsJpBasis,
				verificationCode,
			); err != nil {
				return 0, uuid.Nil, fmt.Errorf("insert payslip %d-%02d: %w", year, month, err)
			}
		}
	}

	return len(periods), lastFinalizedPeriodID, nil
}

func seedNakamaRecruitment(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	empByEmail map[string]seededEmployee,
	posSweID, posUiUxID uuid.UUID,
	nowWIB time.Time,
) error {
	manager := empByEmail["manager@nakamatech.id"]
	citra := empByEmail["citra@nakamatech.id"]
	hc := empByEmail["hc@nakamatech.id"]

	// 2 approved & published manpower requests
	var mr1ID, mr2ID uuid.UUID
	mr1Desc := "Build and scale Nakama HRIS backend services in Go (Clean Architecture, PostgreSQL) and React TypeScript web apps. Hybrid Jakarta HQ."
	if err := tx.QueryRow(ctx, `
		INSERT INTO manpower_requests (
			company_id, requested_by, position_id, headcount, reason,
			job_title, job_description, is_published, status, approved_by, action_at, created_at
		) VALUES ($1, $2, $3, 2, $4, $5, $6, TRUE, $7, $8, $9, $10)
		RETURNING id
	`,
		companyID, manager.ID, posSweID,
		"Q4 engineering roadmap expansion for payroll & mobile attendance",
		"Senior Full-Stack Engineer (Go & React)", mr1Desc,
		domain.ManpowerStatusApproved, hc.ID, nowWIB.AddDate(0, 0, -28), nowWIB.AddDate(0, 0, -30),
	).Scan(&mr1ID); err != nil {
		return fmt.Errorf("insert manpower_request 1: %w", err)
	}

	mr2Desc := "Lead design system evolution, accessibility audits, and interactive user flows across web and mobile HRIS products. Bandung Hub or Jakarta HQ."
	if err := tx.QueryRow(ctx, `
		INSERT INTO manpower_requests (
			company_id, requested_by, position_id, headcount, reason,
			job_title, job_description, is_published, status, approved_by, action_at, created_at
		) VALUES ($1, $2, $3, 1, $4, $5, $6, TRUE, $7, $8, $9, $10)
		RETURNING id
	`,
		companyID, citra.ID, posUiUxID,
		"Dedicated designer needed for employee self-service mobile redesign",
		"Product Designer (Design Systems)", mr2Desc,
		domain.ManpowerStatusApproved, hc.ID, nowWIB.AddDate(0, 0, -18), nowWIB.AddDate(0, 0, -20),
	).Scan(&mr2ID); err != nil {
		return fmt.Errorf("insert manpower_request 2: %w", err)
	}

	// 1 pending manpower request awaiting review
	mr3Desc := "Manage Docker/Kubernetes pipelines, PostgreSQL observability, and Cloudflare R2 asset automation."
	if _, err := tx.Exec(ctx, `
		INSERT INTO manpower_requests (
			company_id, requested_by, position_id, headcount, reason,
			job_title, job_description, is_published, status, created_at
		) VALUES ($1, $2, $3, 1, $4, $5, $6, FALSE, $7, $8)
	`,
		companyID, manager.ID, posSweID,
		"Infrastructure reliability support for multi-tenant SaaS growth",
		"Platform & DevOps Engineer", mr3Desc,
		domain.ManpowerStatusPending, nowWIB.AddDate(0, 0, -2),
	); err != nil {
		return fmt.Errorf("insert manpower_request 3: %w", err)
	}

	// 1 rejected manpower request with reviewer reason
	if _, err := tx.Exec(ctx, `
		INSERT INTO manpower_requests (
			company_id, requested_by, position_id, headcount, reason,
			job_title, job_description, is_published, status, approved_by, action_at, created_at, review_note
		) VALUES ($1, $2, $3, 3, $4, $5, $6, FALSE, $7, $8, $9, $10, $11)
	`,
		companyID, citra.ID, posUiUxID,
		"Expand design team ahead of the next product cycle",
		"Junior UI Designer", "Support the design system team with component documentation and visual QA.",
		domain.ManpowerStatusRejected, hc.ID, nowWIB.AddDate(0, 0, -9), nowWIB.AddDate(0, 0, -11),
		"Headcount for this quarter is fully allocated. Please resubmit with 1 headcount in the next budget cycle.",
	); err != nil {
		return fmt.Errorf("insert rejected manpower_request: %w", err)
	}

	// 6 applicants spread across pipeline stages (including HIRED ready for convert-to-employee demo)
	applicants := []struct {
		ManpowerID uuid.UUID
		FullName   string
		Email      string
		Phone      string
		ResumeURL  string
		Stage      string
		Notes      string
	}{
		{
			ManpowerID: mr1ID,
			FullName:   "Raka Mahendra",
			Email:      "raka.mahendra@example.com",
			Phone:      "+6281390001101",
			ResumeURL:  "resumes/nakama/raka-mahendra-cv.pdf",
			Stage:      domain.StageApplied,
			Notes:      "5 years Go + PostgreSQL microservices experience",
		},
		{
			ManpowerID: mr1ID,
			FullName:   "Tania Wijaya",
			Email:      "tania.wijaya@example.com",
			Phone:      "+6281390001102",
			ResumeURL:  "resumes/nakama/tania-wijaya-cv.pdf",
			Stage:      domain.StageScreening,
			Notes:      "Strong React, TypeScript, and TanStack Query portfolio",
		},
		{
			ManpowerID: mr1ID,
			FullName:   "Ilham Ramadhan",
			Email:      "ilham.ramadhan@example.com",
			Phone:      "+6281390001103",
			ResumeURL:  "resumes/nakama/ilham-ramadhan-cv.pdf",
			Stage:      domain.StageInterview,
			Notes:      "Passed technical system design round with Engineering Manager",
		},
		{
			ManpowerID: mr1ID,
			FullName:   "Maya Kusuma",
			Email:      "maya.kusuma@example.com",
			Phone:      "+6281390001104",
			ResumeURL:  "resumes/nakama/maya-kusuma-cv.pdf",
			Stage:      domain.StageOffering,
			Notes:      "Final compensation package aligned; awaiting candidate signature",
		},
		{
			ManpowerID: mr1ID,
			FullName:   "Kevin Halim",
			Email:      "kevin.halim@example.com",
			Phone:      "+6281390001105",
			ResumeURL:  "resumes/nakama/kevin-halim-cv.pdf",
			Stage:      domain.StageHired,
			Notes:      "Offer accepted! Ready to convert to active employee profile",
		},
		{
			ManpowerID: mr2ID,
			FullName:   "Putri Maharani",
			Email:      "putri.maharani@example.com",
			Phone:      "+6281390001106",
			ResumeURL:  "resumes/nakama/putri-maharani-cv.pdf",
			Stage:      domain.StageInterview,
			Notes:      "Portfolio review scheduled with Product Manager",
		},
		{
			ManpowerID: mr2ID,
			FullName:   "Doni Saputra",
			Email:      "doni.saputra@example.com",
			Phone:      "+6281390001107",
			ResumeURL:  "resumes/nakama/doni-saputra-cv.pdf",
			Stage:      domain.StageRejected,
			Notes:      "Design craft strong, but limited multi-platform HR product experience",
		},
	}

	for i, a := range applicants {
		createdAt := nowWIB.AddDate(0, 0, -(15 - i*2))
		var (
			offeredPosition *string
			offeredAt       *time.Time
			verifyCode      *string
		)
		if a.Stage == domain.StageOffering {
			posTitle := "Senior Full-Stack Engineer (Go & React)"
			offeredAtVal := nowWIB.AddDate(0, 0, -2)
			code := uuid.NewString()
			offeredPosition = &posTitle
			offeredAt = &offeredAtVal
			verifyCode = &code
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO applicants (
				company_id, manpower_request_id, full_name, email, phone, resume_url, stage, notes,
				offered_position_title, offered_at, verification_code, created_at, updated_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
		`, companyID, a.ManpowerID, a.FullName, a.Email, a.Phone, a.ResumeURL, a.Stage, a.Notes, offeredPosition, offeredAt, verifyCode, createdAt); err != nil {
			return fmt.Errorf("insert applicant %s: %w", a.FullName, err)
		}
	}

	return nil
}

func seedNakamaKPIs(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	empByEmail map[string]seededEmployee,
	nowWIB time.Time,
) error {
	currYear := nowWIB.Year()
	currQuarter := (int(nowWIB.Month())-1)/3 + 1

	prevYear := currYear
	prevQuarter := currQuarter - 1
	if prevQuarter < 1 {
		prevQuarter = 4
		prevYear--
	}

	karyawan := empByEmail["karyawan@nakamatech.id"]
	nadia := empByEmail["nadia@nakamatech.id"]
	reza := empByEmail["reza@nakamatech.id"]
	manager := empByEmail["manager@nakamatech.id"]

	type kpiSeed struct {
		EmployeeID uuid.UUID
		Quarter    int
		Year       int
		Title      string
		Weight     int
		Target     string
		Actual     *string
		Score      float64
		Feedback   *string
	}

	strPtr := func(s string) *string { return &s }

	items := []kpiSeed{
		// karyawan previous quarter (scored)
		{
			EmployeeID: karyawan.ID, Quarter: prevQuarter, Year: prevYear,
			Title: "Deliver Attendance & Biometric API Endpoints", Weight: 50,
			Target: "100% endpoints covered with clean error handling and <120ms p95",
			Actual: strPtr("Shipped all attendance endpoints with 95ms p95 latency"),
			Score:  91.00, Feedback: strPtr("Strong execution and clean architecture adherence."),
		},
		{
			EmployeeID: karyawan.ID, Quarter: prevQuarter, Year: prevYear,
			Title: "Zero Critical Post-Release Production Bugs", Weight: 50,
			Target: "0 P0/P1 incidents across sprint releases",
			Actual: strPtr("Zero P0/P1 incidents in production"),
			Score:  88.00, Feedback: strPtr("Great collaboration during QA cycles."),
		},
		// karyawan current quarter (mix of awaiting manager review & awaiting employee update)
		{
			EmployeeID: karyawan.ID, Quarter: currQuarter, Year: currYear,
			Title: "Ship Payroll TER Calculation Optimizations", Weight: 40,
			Target: "Reduce batch payroll calculation runtime under 500ms",
			Actual: strPtr("Achieved 310ms batch calculation for 100 employees"),
			Score:  0, Feedback: nil,
		},
		{
			EmployeeID: karyawan.ID, Quarter: currQuarter, Year: currYear,
			Title: "Improve Unit Test Coverage on Critical Engines", Weight: 35,
			Target: ">= 90% branch coverage on payroll & leave ledger tests",
			Actual: strPtr("Reached 93% coverage across payroll_engine_test.go"),
			Score:  0, Feedback: nil,
		},
		{
			EmployeeID: karyawan.ID, Quarter: currQuarter, Year: currYear,
			Title: "Mentor Junior Engineers in Code Reviews", Weight: 25,
			Target: "Complete at least 15 constructive PR reviews per quarter",
			Actual: nil,
			Score:  0, Feedback: nil,
		},
		// nadia current quarter (1 scored, 1 awaiting review)
		{
			EmployeeID: nadia.ID, Quarter: currQuarter, Year: currYear,
			Title: "Frontend Accessibility & Design Token Audit", Weight: 50,
			Target: "Pass WCAG AA contrast & keyboard navigation across core modules",
			Actual: strPtr("Completed audit and remediated all 12 findings"),
			Score:  92.00, Feedback: strPtr("Excellent attention to visual polish and a11y."),
		},
		{
			EmployeeID: nadia.ID, Quarter: currQuarter, Year: currYear,
			Title: "Optimize Webcam Face Detection Bundle Size", Weight: 50,
			Target: "Lazy-load TF.js model only on enrollment and clock-in routes",
			Actual: strPtr("Reduced initial route bundle by 42%"),
			Score:  0, Feedback: nil,
		},
		// reza current quarter (scored)
		{
			EmployeeID: reza.ID, Quarter: currQuarter, Year: currYear,
			Title: "PostgreSQL Multi-Tenant Query Index Tuning", Weight: 60,
			Target: "Ensure all company_id scoped queries use composite indexes",
			Actual: strPtr("Verified query plans across 11 migrations"),
			Score:  89.00, Feedback: strPtr("Solid database discipline."),
		},
		{
			EmployeeID: reza.ID, Quarter: currQuarter, Year: currYear,
			Title: "Automate Nightly Cron Alpha Monitoring", Weight: 40,
			Target: "Zero missed cron_logs entries for active tenants",
			Actual: strPtr("100% cron execution reliability"),
			Score:  87.50, Feedback: strPtr("Consistent and reliable."),
		},
		// manager current quarter (scored)
		{
			EmployeeID: manager.ID, Quarter: currQuarter, Year: currYear,
			Title: "Engineering Team Sprint Velocity & Delivery", Weight: 60,
			Target: ">= 90% sprint commitment completion rate",
			Actual: strPtr("94% sprint commitment achieved"),
			Score:  93.00, Feedback: strPtr("Strong technical leadership across Q" + fmt.Sprintf("%d", currQuarter)),
		},
		{
			EmployeeID: manager.ID, Quarter: currQuarter, Year: currYear,
			Title: "Team Retention & Bi-Weekly 1-on-1 Cadence", Weight: 40,
			Target: "100% 1-on-1 sessions completed with zero regrettable attrition",
			Actual: strPtr("100% 1-on-1 completion and full team retention"),
			Score:  90.00, Feedback: strPtr("Great mentorship of engineering team."),
		},
	}

	for _, item := range items {
		if _, err := tx.Exec(ctx, `
			INSERT INTO kpis (
				company_id, employee_id, quarter, year, title, weight_percentage,
				target_metric, actual_metric, score, feedback
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		`,
			companyID, item.EmployeeID, item.Quarter, item.Year, item.Title, item.Weight,
			item.Target, item.Actual, item.Score, item.Feedback,
		); err != nil {
			return fmt.Errorf("insert kpi %s: %w", item.Title, err)
		}
	}

	return nil
}

func seedNakamaLogsAndNotifications(
	ctx context.Context,
	tx pgx.Tx,
	companyID uuid.UUID,
	adminUserID uuid.UUID,
	empByEmail map[string]seededEmployee,
	jakartaBranchID uuid.UUID,
	engDeptID uuid.UUID,
	lastFinalizedPeriodID uuid.UUID,
	nowWIB time.Time,
	wibLoc *time.Location,
) error {
	manager := empByEmail["manager@nakamatech.id"]
	hc := empByEmail["hc@nakamatech.id"]
	karyawan := empByEmail["karyawan@nakamatech.id"]
	nadia := empByEmail["nadia@nakamatech.id"]
	reza := empByEmail["reza@nakamatech.id"]
	fajar := empByEmail["fajar@nakamatech.id"]
	bagas := empByEmail["bagas@nakamatech.id"]

	// unread notifications for manager, hc, and karyawan
	notifs := []struct {
		UserID   uuid.UUID
		Title    string
		Message  string
		Type     string
		LinkPath string
		HoursAgo int
	}{
		{
			UserID: manager.UserID, Title: "Leave Request Pending",
			Message:  "Andi Pratama requested 2 days of Cuti Tahunan.",
			Type:     domain.NotificationTypeLeaveSubmitted,
			LinkPath: "/leaves/approvals", HoursAgo: 4,
		},
		{
			UserID: manager.UserID, Title: "Attendance Correction Pending",
			Message:  "Andi Pratama submitted an attendance correction for manager review.",
			Type:     domain.NotificationTypeCorrectionSubmitted,
			LinkPath: "/attendance/manage", HoursAgo: 6,
		},
		{
			UserID: manager.UserID, Title: "KPI Realization Submitted",
			Message:  "Andi Pratama updated actual metrics for Q" + fmt.Sprintf("%d", (int(nowWIB.Month())-1)/3+1) + " KPI review.",
			Type:     domain.NotificationTypeKPITargetCreated,
			LinkPath: "/kpi/team", HoursAgo: 12,
		},
		{
			UserID: hc.UserID, Title: "New Job Application",
			Message:  "Raka Mahendra applied for Senior Full-Stack Engineer (Go & React).",
			Type:     domain.NotificationTypeNewApplicant,
			LinkPath: "/recruitment/pipeline", HoursAgo: 3,
		},
		{
			UserID: hc.UserID, Title: "Manpower Request Pending",
			Message:  "Budi Santoso requested 1 headcount for Platform & DevOps Engineer.",
			Type:     domain.NotificationTypeManpowerSubmitted,
			LinkPath: "/recruitment/manpower", HoursAgo: 18,
		},
		{
			UserID: hc.UserID, Title: "Leave Request Pending",
			Message:  "Reza Firmansyah requested 1 day of Cuti Tahunan.",
			Type:     domain.NotificationTypeLeaveSubmitted,
			LinkPath: "/leaves/approvals", HoursAgo: 26,
		},
		{
			UserID: karyawan.UserID, Title: "Payslip Published",
			Message:  "Your previous month payslip has been finalized and is ready to view.",
			Type:     domain.NotificationTypePayslipPublished,
			LinkPath: "/my-payslips", HoursAgo: 20,
		},
		{
			UserID: karyawan.UserID, Title: "KPI Targets Assigned",
			Message:  "New quarterly KPI targets have been assigned for your review.",
			Type:     domain.NotificationTypeKPITargetCreated,
			LinkPath: "/kpi", HoursAgo: 30,
		},
		{
			UserID: karyawan.UserID, Title: "Leave Request Approved",
			Message:  "Your Cuti Tahunan request was approved by Budi Santoso.",
			Type:     domain.NotificationTypeLeaveReviewed,
			LinkPath: "/leaves", HoursAgo: 72,
		},
	}

	for _, n := range notifs {
		createdAt := nowWIB.Add(-time.Duration(n.HoursAgo) * time.Hour)
		if _, err := tx.Exec(ctx, `
			INSERT INTO notifications (company_id, user_id, title, message, type, link_path, is_read, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)
		`, companyID, n.UserID, n.Title, n.Message, n.Type, n.LinkPath, createdAt); err != nil {
			return fmt.Errorf("insert notification (%s): %w", n.Title, err)
		}
	}

	// historical audit logs aligned with AuditLogsPage action/entity filters
	audits := []struct {
		UserID   uuid.UUID
		Action   string
		Entity   string
		EntityID uuid.UUID
		Payload  map[string]any
		DaysAgo  int
	}{
		{
			UserID: adminUserID, Action: "CREATE_BRANCH", Entity: "branches", EntityID: jakartaBranchID,
			Payload: map[string]any{"name": "Jakarta HQ", "radius_meters": 100}, DaysAgo: 58,
		},
		{
			UserID: adminUserID, Action: "UPDATE_BRANCH", Entity: "branches", EntityID: jakartaBranchID,
			Payload: map[string]any{"name": "Jakarta HQ", "radius_meters": 150}, DaysAgo: 56,
		},
		{
			UserID: adminUserID, Action: "CREATE_DEPARTMENT", Entity: "departments", EntityID: engDeptID,
			Payload: map[string]any{"name": "Engineering"}, DaysAgo: 58,
		},
		{
			UserID: adminUserID, Action: "ASSIGN_USER_ROLE", Entity: "user_companies", EntityID: hc.UserID,
			Payload: map[string]any{"email": "hc@nakamatech.id", "role": domain.RoleHC}, DaysAgo: 57,
		},
		{
			UserID: hc.UserID, Action: "CREATE_EMPLOYEE", Entity: "employees", EntityID: karyawan.ID,
			Payload: map[string]any{"nik": karyawan.NIK, "full_name": karyawan.FullName}, DaysAgo: 55,
		},
		{
			UserID: hc.UserID, Action: "UPDATE_EMPLOYEE", Entity: "employees", EntityID: karyawan.ID,
			Payload: map[string]any{"nik": karyawan.NIK, "employment_status": domain.EmploymentStatusPermanent}, DaysAgo: 30,
		},
		{
			UserID: hc.UserID, Action: "FINALIZE_PAYROLL_PERIOD", Entity: "payroll_periods", EntityID: lastFinalizedPeriodID,
			Payload: map[string]any{"status": domain.PayrollStatusFinalized, "employee_count": 9}, DaysAgo: 3,
		},
	}

	for _, a := range audits {
		if err := insertAuditLog(ctx, tx, companyID, a.UserID, a.Action, a.Entity, a.EntityID, a.Payload, nowWIB.AddDate(0, 0, -a.DaysAgo)); err != nil {
			return err
		}
	}

	// historical daily 23:59 wib auto-alpha cron logs
	for i := 1; i <= 7; i++ {
		d := nowWIB.AddDate(0, 0, -i)
		wd := d.Weekday()
		processed := 0
		if wd != time.Saturday && wd != time.Sunday && i%3 == 0 {
			processed = 1
		}
		executedAt := time.Date(d.Year(), d.Month(), d.Day(), 23, 59, 0, 0, wibLoc)
		if _, err := tx.Exec(ctx, `
			INSERT INTO cron_logs (company_id, job_name, status, records_processed, executed_at)
			VALUES ($1, $2, $3, $4, $5)
		`, companyID, domain.CronJobDailyAutoAlpha, domain.CronStatusSuccess, processed, executedAt); err != nil {
			return fmt.Errorf("insert cron_log: %w", err)
		}
	}

	// sample employee document metadata (file_key NULL so daily wipe+seed needs no physical R2 objects)
	sampleDocs := []struct {
		EmployeeID uuid.UUID
		DocType    string
		Title      string
		MimeType   string
		FileSize   int64
		UploadedBy uuid.UUID
	}{
		{
			EmployeeID: karyawan.ID,
			DocType:    domain.EmployeeDocTypeKTP,
			Title:      "KTP - Andi Pratama",
			MimeType:   "application/pdf",
			FileSize:   245760,
			UploadedBy: karyawan.UserID,
		},
		{
			EmployeeID: karyawan.ID,
			DocType:    domain.EmployeeDocTypeNPWP,
			Title:      "NPWP Card",
			MimeType:   "image/png",
			FileSize:   184320,
			UploadedBy: hc.UserID,
		},
		{
			EmployeeID: karyawan.ID,
			DocType:    domain.EmployeeDocTypeBPJS,
			Title:      "BPJS Kesehatan Membership Card",
			MimeType:   "application/pdf",
			FileSize:   102400,
			UploadedBy: karyawan.UserID,
		},
		{
			EmployeeID: nadia.ID,
			DocType:    domain.EmployeeDocTypeKTP,
			Title:      "KTP - Nadia Putri",
			MimeType:   "image/jpeg",
			FileSize:   215040,
			UploadedBy: nadia.UserID,
		},
		{
			EmployeeID: fajar.ID,
			DocType:    domain.EmployeeDocTypeContract,
			Title:      "PKWT Contract Scan",
			MimeType:   "application/pdf",
			FileSize:   312000,
			UploadedBy: hc.UserID,
		},
	}
	for _, doc := range sampleDocs {
		if _, err := tx.Exec(ctx, `
			INSERT INTO employee_documents (company_id, employee_id, doc_type, title, file_key, mime_type, file_size, uploaded_by)
			VALUES ($1, $2, $3, $4, NULL, $5, $6, $7)
		`, companyID, doc.EmployeeID, doc.DocType, doc.Title, doc.MimeType, doc.FileSize, doc.UploadedBy); err != nil {
			return fmt.Errorf("insert sample employee_document: %w", err)
		}
	}

	// demo company announcements (including 1 pinned policy)
	sampleAnnouncements := []struct {
		Title       string
		Content     string
		Category    string
		IsPinned    bool
		PublishedBy uuid.UUID
		DaysAgo     int
	}{
		{
			Title:       "Updated Hybrid Work & Attendance Policy 2026",
			Content:     "Starting this quarter, all full-time employees follow a 3-day WFO and 2-day WFH schedule. Please ensure daily clock-in and clock-out are completed via the Nakama attendance module within the designated branch geofence on WFO days.",
			Category:    domain.AnnouncementCategoryPolicy,
			IsPinned:    true,
			PublishedBy: hc.UserID,
			DaysAgo:     5,
		},
		{
			Title:       "Q2 Town Hall & Engineering Demo Day",
			Content:     "Join us this Friday at 15:00 WIB in the Main Auditorium (or via Google Meet for remote team members) for our quarterly company updates, KPI highlights, and product showcase.",
			Category:    domain.AnnouncementCategoryEvent,
			IsPinned:    false,
			PublishedBy: adminUserID,
			DaysAgo:     2,
		},
		{
			Title:       "BPJS & Tax Document Verification Reminder",
			Content:     "Employees who have recently updated their KTP, NPWP, or family card details are kindly asked to upload the latest copy under Profile → Documents before the 20th of this month for payroll accuracy.",
			Category:    domain.AnnouncementCategoryGeneral,
			IsPinned:    false,
			PublishedBy: hc.UserID,
			DaysAgo:     1,
		},
		{
			Title:       "Office Closure — Planned Power Maintenance",
			Content:     "Jakarta HQ floors 11–13 will be offline this Saturday 08:00–14:00 WIB for scheduled electrical maintenance. Please finish any on-site equipment returns before Friday EOD.",
			Category:    domain.AnnouncementCategoryUrgent,
			IsPinned:    false,
			PublishedBy: adminUserID,
			DaysAgo:     0,
		},
	}
	for _, ann := range sampleAnnouncements {
		createdAt := nowWIB.AddDate(0, 0, -ann.DaysAgo)
		if _, err := tx.Exec(ctx, `
			INSERT INTO announcements (company_id, title, content, category, is_pinned, published_by, created_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
		`, companyID, ann.Title, ann.Content, ann.Category, ann.IsPinned, ann.PublishedBy, createdAt); err != nil {
			return fmt.Errorf("insert sample announcement: %w", err)
		}
	}

	// demo onboarding tasks (idempotent per employee)
	onboardingSeeds := []struct {
		EmployeeID uuid.UUID
		DoneCount  int
	}{
		{EmployeeID: karyawan.ID, DoneCount: 3},
		{EmployeeID: nadia.ID, DoneCount: 0},
		{EmployeeID: bagas.ID, DoneCount: 1},
	}
	defaultTasks := domain.DefaultOnboardingTaskTemplates()
	for _, seedEmp := range onboardingSeeds {
		if seedEmp.EmployeeID == uuid.Nil {
			continue
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(SELECT 1 FROM onboarding_tasks WHERE company_id = $1 AND employee_id = $2)
		`, companyID, seedEmp.EmployeeID).Scan(&exists); err != nil {
			return fmt.Errorf("check existing onboarding_tasks: %w", err)
		}
		if exists {
			continue
		}
		for idx, tmpl := range defaultTasks {
			isDone := idx < seedEmp.DoneCount
			var completedAt *time.Time
			if isDone {
				t := nowWIB.AddDate(0, 0, -(3 - idx))
				completedAt = &t
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO onboarding_tasks (company_id, employee_id, title, description, is_done, completed_at, sort_order)
				VALUES ($1, $2, $3, $4, $5, $6, $7)
			`, companyID, seedEmp.EmployeeID, tmpl.Title, tmpl.Description, isDone, completedAt, tmpl.SortOrder); err != nil {
				return fmt.Errorf("insert sample onboarding_task: %w", err)
			}
		}
	}

	// demo employee contracts (PKWTT + PKWT expiring soon + probation + renewed history)
	expiringEnd := nowWIB.AddDate(0, 0, 14).Format("2006-01-02")
	// fajar: prior pkwt ends just before current term so renewal history looks continuous
	fajarPrevEndT := nowWIB.AddDate(0, 0, -21)
	fajarActiveStartT := fajarPrevEndT.AddDate(0, 0, 1)
	fajarActiveEndT := fajarActiveStartT.AddDate(1, 0, -1)
	fajarPrevEnd := fajarPrevEndT.Format("2006-01-02")
	fajarActiveStart := fajarActiveStartT.Format("2006-01-02")
	fajarActiveEnd := fajarActiveEndT.Format("2006-01-02")
	bagasProbationEnd := "2025-09-30"
	contractSeeds := []struct {
		EmployeeID     uuid.UUID
		ContractType   string
		ContractNumber string
		StartDate      string
		EndDate        *string
		Status         string
		Notes          string
	}{
		{
			EmployeeID:     karyawan.ID,
			ContractType:   domain.ContractTypePKWTT,
			ContractNumber: "PKWTT/NKM/2025/001",
			StartDate:      "2025-01-15",
			EndDate:        nil,
			Status:         domain.ContractStatusActive,
			Notes:          "Permanent employment contract after successful probation period.",
		},
		{
			EmployeeID:     nadia.ID,
			ContractType:   domain.ContractTypePKWT,
			ContractNumber: "PKWT/NKM/2026/014",
			StartDate:      nowWIB.AddDate(0, -11, -15).Format("2006-01-02"),
			EndDate:        &expiringEnd,
			Status:         domain.ContractStatusActive,
			Notes:          "Fixed-term contract due for renewal review within 14 days.",
		},
		{
			EmployeeID:     fajar.ID,
			ContractType:   domain.ContractTypePKWT,
			ContractNumber: "PKWT/NKM/2025/007",
			StartDate:      "2025-04-01",
			EndDate:        &fajarPrevEnd,
			Status:         domain.ContractStatusRenewed,
			Notes:          "Initial 12-month PKWT renewed into the active follow-on term.",
		},
		{
			EmployeeID:     fajar.ID,
			ContractType:   domain.ContractTypePKWT,
			ContractNumber: "PKWT/NKM/2026/007",
			StartDate:      fajarActiveStart,
			EndDate:        &fajarActiveEnd,
			Status:         domain.ContractStatusActive,
			Notes:          "Renewed PKWT for UI/UX designer role at Bandung Hub.",
		},
		{
			EmployeeID:     bagas.ID,
			ContractType:   domain.ContractTypeProbation,
			ContractNumber: "PROB/NKM/2025/009",
			StartDate:      "2025-07-01",
			EndDate:        &bagasProbationEnd,
			Status:         domain.ContractStatusExpired,
			Notes:          "3-month probation completed; permanent conversion paperwork in progress.",
		},
	}
	for _, cs := range contractSeeds {
		if cs.EmployeeID == uuid.Nil {
			continue
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(SELECT 1 FROM employee_contracts WHERE company_id = $1 AND employee_id = $2 AND contract_number = $3)
		`, companyID, cs.EmployeeID, cs.ContractNumber).Scan(&exists); err != nil {
			return fmt.Errorf("check existing employee_contracts: %w", err)
		}
		if exists {
			continue
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO employee_contracts (company_id, employee_id, contract_type, contract_number, start_date, end_date, status, document_key, notes, created_by)
			VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, NULL, $8, $9)
		`, companyID, cs.EmployeeID, cs.ContractType, cs.ContractNumber, cs.StartDate, cs.EndDate, cs.Status, cs.Notes, hc.UserID); err != nil {
			return fmt.Errorf("insert sample employee_contract: %w", err)
		}
	}

	// demo pending offboarding request for 1 non-quick-login employee (idempotent)
	if nadia.ID != uuid.Nil {
		var offboardingExists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(SELECT 1 FROM offboarding_requests WHERE company_id = $1 AND employee_id = $2)
		`, companyID, nadia.ID).Scan(&offboardingExists); err != nil {
			return fmt.Errorf("check existing offboarding_requests: %w", err)
		}
		if !offboardingExists {
			resignDate := nowWIB.Format("2006-01-02")
			lastWorkingDay := nowWIB.AddDate(0, 0, 30).Format("2006-01-02")
			clearanceJSON := `[{"key":"laptop_return","label":"Return company laptop & charger","done":false},{"key":"id_card_return","label":"Return office access card & ID badge","done":false},{"key":"knowledge_transfer","label":"Complete handover & knowledge transfer","done":false},{"key":"email_revocation","label":"Revoke corporate email & SaaS access","done":false}]`
			if _, err := tx.Exec(ctx, `
				INSERT INTO offboarding_requests (
					company_id, employee_id, resignation_date, last_working_day, reason, status, clearance_items
				)
				VALUES ($1, $2, $3::date, $4::date, $5, $6, $7::jsonb)
			`, companyID, nadia.ID, resignDate, lastWorkingDay, "Relocating to another city to pursue family commitments.", domain.OffboardingStatusPending, clearanceJSON); err != nil {
				return fmt.Errorf("insert sample offboarding_request: %w", err)
			}
		}
	}

	// demo employee career movements (idempotent per employee + effective_date + movement_type; document_key = NULL)
	movementSeeds := []struct {
		EmployeeID    uuid.UUID
		MovementType  string
		EffectiveDate string
		FromLabel     string
		ToLabel       string
		Notes         string
	}{
		{
			EmployeeID:    karyawan.ID,
			MovementType:  domain.MovementTypePromotion,
			EffectiveDate: "2025-07-01",
			FromLabel:     "Junior Software Engineer (Engineering)",
			ToLabel:       "Software Engineer (Engineering)",
			Notes:         "Annual performance review promotion after leading core attendance module delivery.",
		},
		{
			EmployeeID:    karyawan.ID,
			MovementType:  domain.MovementTypeSalaryAdjustment,
			EffectiveDate: "2026-01-01",
			FromLabel:     "Grade E2 — Base Compensation",
			ToLabel:       "Grade E3 — Adjusted Compensation",
			Notes:         "Annual merit adjustment aligned with company compensation band.",
		},
		{
			EmployeeID:    reza.ID,
			MovementType:  domain.MovementTypeMutation,
			EffectiveDate: "2025-09-01",
			FromLabel:     "Bandung Hub — Platform Reliability Squad",
			ToLabel:       "Bandung Hub — Attendance Product Squad",
			Notes:         "Cross-squad mutation within Bandung Hub to support biometric attendance delivery.",
		},
	}
	for _, ms := range movementSeeds {
		if ms.EmployeeID == uuid.Nil {
			continue
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM employee_movements
				WHERE company_id = $1 AND employee_id = $2 AND effective_date = $3::date AND movement_type = $4
			)
		`, companyID, ms.EmployeeID, ms.EffectiveDate, ms.MovementType).Scan(&exists); err != nil {
			return fmt.Errorf("check existing employee_movements: %w", err)
		}
		if exists {
			continue
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO employee_movements (
				company_id, employee_id, movement_type, effective_date, from_label, to_label, notes, document_key, created_by
			)
			VALUES ($1, $2, $3, $4::date, $5, $6, $7, NULL, $8)
		`, companyID, ms.EmployeeID, ms.MovementType, ms.EffectiveDate, ms.FromLabel, ms.ToLabel, ms.Notes, hc.UserID); err != nil {
			return fmt.Errorf("insert sample employee_movement: %w", err)
		}
	}

	// demo company assets (idempotent per company_id + asset_code)
	assetSeeds := []struct {
		AssetCode    string
		Name         string
		Category     string
		SerialNumber string
		Status       string
		EmployeeID   *uuid.UUID
		Notes        string
	}{
		{
			AssetCode:    "AST-LPT-001",
			Name:         "MacBook Pro 14 M3",
			Category:     domain.AssetCategoryLaptop,
			SerialNumber: "C02ZN123MD6R",
			Status:       domain.AssetStatusAssigned,
			EmployeeID:   &karyawan.ID,
			Notes:        "Issued for primary engineering workstation.",
		},
		{
			AssetCode:    "AST-CRD-002",
			Name:         "Jakarta HQ Access Card",
			Category:     domain.AssetCategoryAccessCard,
			SerialNumber: "RFID-90812",
			Status:       domain.AssetStatusAssigned,
			EmployeeID:   &hc.ID,
			Notes:        "Floor 12 & server room access enabled.",
		},
		{
			AssetCode:    "AST-PHN-003",
			Name:         "iPhone 15 Testing Device",
			Category:     domain.AssetCategoryPhone,
			SerialNumber: "F2LZN456Q1MN",
			Status:       domain.AssetStatusAvailable,
			EmployeeID:   nil,
			Notes:        "Available in IT storage for mobile QA.",
		},
		{
			AssetCode:    "AST-LPT-004",
			Name:         "ThinkPad X1 Carbon Gen 11",
			Category:     domain.AssetCategoryLaptop,
			SerialNumber: "PC0ABCD4",
			Status:       domain.AssetStatusMaintenance,
			EmployeeID:   nil,
			Notes:        "Keyboard replacement pending at authorized service center.",
		},
		{
			AssetCode:    "AST-OTH-005",
			Name:         "Dell UltraSharp 27 Monitor",
			Category:     domain.AssetCategoryOther,
			SerialNumber: "CN0MONITOR05",
			Status:       domain.AssetStatusRetired,
			EmployeeID:   nil,
			Notes:        "Retired after 5 years; awaiting e-waste disposal paperwork.",
		},
		{
			AssetCode:    "AST-CRD-006",
			Name:         "Bandung Hub Access Card",
			Category:     domain.AssetCategoryAccessCard,
			SerialNumber: "RFID-BANDUNG-06",
			Status:       domain.AssetStatusAssigned,
			EmployeeID:   &reza.ID,
			Notes:        "Issued after Jakarta → Bandung mutation.",
		},
	}
	for _, as := range assetSeeds {
		if as.EmployeeID != nil && *as.EmployeeID == uuid.Nil {
			continue
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM company_assets
				WHERE company_id = $1 AND asset_code = $2
			)
		`, companyID, as.AssetCode).Scan(&exists); err != nil {
			return fmt.Errorf("check existing company_assets: %w", err)
		}
		if exists {
			continue
		}
		var assignedAt any
		if as.Status == domain.AssetStatusAssigned {
			assignedAt = nowWIB.AddDate(0, -1, 0)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO company_assets (
				company_id, asset_code, name, category, serial_number, status, assigned_to_employee_id, assigned_at, notes
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		`, companyID, as.AssetCode, as.Name, as.Category, as.SerialNumber, as.Status, as.EmployeeID, assignedAt, as.Notes); err != nil {
			return fmt.Errorf("insert sample company_asset: %w", err)
		}
	}

	// demo disciplinary records (idempotent per company_id + employee_id + level + issued_date; document_key = NULL)
	disciplinarySeeds := []struct {
		EmployeeID uuid.UUID
		Level      string
		IssuedDate string
		ValidUntil string
		Reason     string
	}{
		{
			EmployeeID: karyawan.ID,
			Level:      domain.DisciplinaryLevelSP1,
			IssuedDate: nowWIB.AddDate(0, 0, -14).Format("2006-01-02"),
			ValidUntil: nowWIB.AddDate(0, 6, -14).Format("2006-01-02"),
			Reason:     "Repeated tardiness exceeding 30 minutes without prior notice during sprint reviews.",
		},
		{
			EmployeeID: fajar.ID,
			Level:      domain.DisciplinaryLevelVerbal,
			IssuedDate: nowWIB.AddDate(0, 0, -40).Format("2006-01-02"),
			ValidUntil: nowWIB.AddDate(0, 3, -40).Format("2006-01-02"),
			Reason:     "Missed stakeholder design critique without prior notice; coaching conversation documented.",
		},
	}
	for _, ds := range disciplinarySeeds {
		if ds.EmployeeID == uuid.Nil {
			continue
		}
		var disciplinaryExists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM disciplinary_records
				WHERE company_id = $1 AND employee_id = $2 AND level = $3 AND issued_date = $4::date
			)
		`, companyID, ds.EmployeeID, ds.Level, ds.IssuedDate).Scan(&disciplinaryExists); err != nil {
			return fmt.Errorf("check existing disciplinary_records: %w", err)
		}
		if disciplinaryExists {
			continue
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO disciplinary_records (
				company_id, employee_id, level, issued_date, valid_until, reason, document_key, issued_by
			)
			VALUES ($1, $2, $3, $4::date, $5::date, $6, NULL, $7)
		`, companyID, ds.EmployeeID, ds.Level, ds.IssuedDate, ds.ValidUntil, ds.Reason, hc.UserID); err != nil {
			return fmt.Errorf("insert sample disciplinary_record: %w", err)
		}
	}

	return nil
}
