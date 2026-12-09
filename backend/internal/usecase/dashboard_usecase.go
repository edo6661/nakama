package usecase

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	dashboardTimezone     = "Asia/Jakarta"
	defaultTrendDays      = 30
	maxTrendDays          = 90
	defaultPayrollTrendN  = 6
	defaultRecentAuditMax = 8
)

type DashboardUsecase struct {
	repo   domain.DashboardRepository
	wibLoc *time.Location
}

var _ domain.DashboardUsecase = (*DashboardUsecase)(nil)

func NewDashboardUsecase(repo domain.DashboardRepository) *DashboardUsecase {
	loc, err := time.LoadLocation(dashboardTimezone)
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &DashboardUsecase{
		repo:   repo,
		wibLoc: loc,
	}
}

func (u *DashboardUsecase) GetSummary(ctx context.Context, days int) (*domain.DashboardSummary, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	if days <= 0 {
		days = defaultTrendDays
	} else if days > maxTrendDays {
		days = maxTrendDays
	}

	nowWIB := time.Now().In(u.wibLoc)
	todayDate := nowWIB.Format("2006-01-02")
	startDate := nowWIB.AddDate(0, 0, -(days - 1)).Format("2006-01-02")
	month := int(nowWIB.Month())
	year := nowWIB.Year()

	summary := &domain.DashboardSummary{
		Role:       claims.Role,
		PeriodDays: days,
	}

	switch claims.Role {
	case domain.RoleEmployee:
		personal, err := u.repo.GetPersonalStats(ctx, companyID, claims.UserID, todayDate, month, year)
		if err != nil {
			return nil, err
		}
		summary.PersonalStats = personal

	case domain.RoleAdmin:
		// company admin sees operational metrics and audit logs without any payroll data
		personal, err := u.repo.GetPersonalStats(ctx, companyID, claims.UserID, todayDate, month, year)
		if err != nil {
			return nil, err
		}
		org, err := u.repo.GetOrgStats(ctx, companyID, todayDate)
		if err != nil {
			return nil, err
		}
		attTrend, err := u.repo.GetAttendanceTrend(ctx, companyID, startDate, todayDate)
		if err != nil {
			return nil, err
		}
		deptBreakdown, err := u.repo.GetDepartmentBreakdown(ctx, companyID)
		if err != nil {
			return nil, err
		}
		auditLogs, err := u.repo.GetRecentAuditLogs(ctx, companyID, defaultRecentAuditMax)
		if err != nil {
			return nil, err
		}

		summary.PersonalStats = personal
		summary.OrgStats = org
		summary.AttendanceTrend = attTrend
		summary.DepartmentBreakdown = deptBreakdown
		summary.RecentAuditLogs = auditLogs

	case domain.RoleHC:
		personal, err := u.repo.GetPersonalStats(ctx, companyID, claims.UserID, todayDate, month, year)
		if err != nil {
			return nil, err
		}
		org, err := u.repo.GetOrgStats(ctx, companyID, todayDate)
		if err != nil {
			return nil, err
		}
		attTrend, err := u.repo.GetAttendanceTrend(ctx, companyID, startDate, todayDate)
		if err != nil {
			return nil, err
		}
		deptBreakdown, err := u.repo.GetDepartmentBreakdown(ctx, companyID)
		if err != nil {
			return nil, err
		}
		funnel, err := u.repo.GetRecruitmentFunnel(ctx, companyID)
		if err != nil {
			return nil, err
		}
		payrollTrend, err := u.repo.GetPayrollTrend(ctx, companyID, defaultPayrollTrendN)
		if err != nil {
			return nil, err
		}

		summary.PersonalStats = personal
		summary.OrgStats = org
		summary.AttendanceTrend = attTrend
		summary.DepartmentBreakdown = deptBreakdown
		summary.RecruitmentFunnel = funnel
		summary.PayrollTrend = payrollTrend

	default:
		return nil, domain.ErrCompanyAccessDenied
	}

	return summary, nil
}

func (u *DashboardUsecase) GetSidebarCounts(ctx context.Context) (*domain.SidebarCounts, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if claims.Role != domain.RoleHC && claims.Role != domain.RoleEmployee {
		return nil, domain.ErrCompanyAccessDenied
	}

	nowWIB := time.Now().In(u.wibLoc)
	quarter := (int(nowWIB.Month())-1)/3 + 1
	year := nowWIB.Year()

	return u.repo.GetSidebarCounts(ctx, companyID, claims.UserID, claims.Role, quarter, year)
}
