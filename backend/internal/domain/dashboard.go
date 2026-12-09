package domain

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

var ErrInvalidReportFormat = errors.New("unsupported report export format")

type PersonalDashboardStats struct {
	EmployeeID             uuid.UUID  `json:"employee_id"`
	EmployeeName           string     `json:"employee_name"`
	TodayStatus            *string    `json:"today_status"`
	TodayClockIn           *time.Time `json:"today_clock_in"`
	TodayClockOut          *time.Time `json:"today_clock_out"`
	PresentThisMonth       int        `json:"present_this_month"`
	LateThisMonth          int        `json:"late_this_month"`
	AlphaThisMonth         int        `json:"alpha_this_month"`
	RemainingLeaveDays     int        `json:"remaining_leave_days"`
	UsedLeaveDays          int        `json:"used_leave_days"`
	LatestKPIScore         *float64   `json:"latest_kpi_score"`
	LatestKPIQuarter       *int       `json:"latest_kpi_quarter"`
	LatestKPIYear          *int       `json:"latest_kpi_year"`
	LatestKPICategory      *string    `json:"latest_kpi_category"`
	IsManager              bool       `json:"is_manager"`
	DirectReportsCount     int        `json:"direct_reports_count"`
	PendingTeamLeaves      int        `json:"pending_team_leaves"`
	PendingTeamCorrections int        `json:"pending_team_corrections"`
}

type OrgDashboardStats struct {
	TotalEmployees          int `json:"total_employees"`
	ActiveEmployees         int `json:"active_employees"`
	TotalBranches           int `json:"total_branches"`
	TotalDepartments        int `json:"total_departments"`
	PresentToday            int `json:"present_today"`
	LateToday               int `json:"late_today"`
	AlphaToday              int `json:"alpha_today"`
	PendingLeaveApprovals   int `json:"pending_leave_approvals"`
	PendingCorrections      int `json:"pending_corrections"`
	PendingManpowerRequests int `json:"pending_manpower_requests"`
}

type DailyAttendanceStat struct {
	Date    string `json:"date"`
	Present int    `json:"present"`
	Late    int    `json:"late"`
	Alpha   int    `json:"alpha"`
}

type DepartmentStat struct {
	DepartmentID   uuid.UUID `json:"department_id"`
	DepartmentName string    `json:"department_name"`
	EmployeeCount  int       `json:"employee_count"`
}

type StageStat struct {
	Stage string `json:"stage"`
	Count int    `json:"count"`
}

type PayrollTrendStat struct {
	PeriodID    uuid.UUID `json:"period_id"`
	PeriodMonth int       `json:"period_month"`
	PeriodYear  int       `json:"period_year"`
	Label       string    `json:"label"`
	TotalGross  float64   `json:"total_gross"`
	TotalNet    float64   `json:"total_net"`
}

type DashboardAuditItem struct {
	ID         uuid.UUID `json:"id"`
	ActorEmail *string   `json:"actor_email"`
	Action     string    `json:"action"`
	Entity     string    `json:"entity"`
	EntityID   uuid.UUID `json:"entity_id"`
	CreatedAt  time.Time `json:"created_at"`
}

type DashboardSummary struct {
	Role                string                  `json:"role"`
	PeriodDays          int                     `json:"period_days"`
	PersonalStats       *PersonalDashboardStats `json:"personal_stats,omitempty"`
	OrgStats            *OrgDashboardStats      `json:"org_stats,omitempty"`
	AttendanceTrend     []DailyAttendanceStat   `json:"attendance_trend,omitempty"`
	DepartmentBreakdown []DepartmentStat        `json:"department_breakdown,omitempty"`
	RecruitmentFunnel   []StageStat             `json:"recruitment_funnel,omitempty"`
	PayrollTrend        []PayrollTrendStat      `json:"payroll_trend,omitempty"`
	RecentAuditLogs     []DashboardAuditItem    `json:"recent_audit_logs,omitempty"`
}

type AttendanceReportRow struct {
	EmployeeNIK    string
	EmployeeName   string
	DepartmentName string
	BranchName     string
	AttendanceDate string
	ClockIn        *time.Time
	ClockOut       *time.Time
	Status         string
	Notes          *string
}

type PayrollReportExportData struct {
	CompanyName string
	Period      PayrollPeriod
	Rows        []PayslipDetail
}

type ReportFile struct {
	Bytes       []byte
	ContentType string
	Filename    string
}

type SidebarCounts struct {
	PendingCorrections         int `json:"pending_corrections"`
	PendingLeaveApprovals      int `json:"pending_leave_approvals"`
	PendingManpowerRequests    int `json:"pending_manpower_requests"`
	PendingTeamKPIReviews      int `json:"pending_team_kpi_reviews"`
	PendingMyKPIActuals        int `json:"pending_my_kpi_actuals"`
	AppliedApplicants          int `json:"applied_applicants"`
	PendingOffboardingRequests int `json:"pending_offboarding_requests"`
}

type DashboardRepository interface {
	GetPersonalStats(ctx context.Context, companyID, userID uuid.UUID, todayDate string, month, year int) (*PersonalDashboardStats, error)
	GetSidebarCounts(ctx context.Context, companyID, userID uuid.UUID, role string, quarter, year int) (*SidebarCounts, error)
	GetOrgStats(ctx context.Context, companyID uuid.UUID, todayDate string) (*OrgDashboardStats, error)
	GetAttendanceTrend(ctx context.Context, companyID uuid.UUID, startDate, endDate string) ([]DailyAttendanceStat, error)
	GetDepartmentBreakdown(ctx context.Context, companyID uuid.UUID) ([]DepartmentStat, error)
	GetRecruitmentFunnel(ctx context.Context, companyID uuid.UUID) ([]StageStat, error)
	GetPayrollTrend(ctx context.Context, companyID uuid.UUID, limit int) ([]PayrollTrendStat, error)
	GetRecentAuditLogs(ctx context.Context, companyID uuid.UUID, limit int) ([]DashboardAuditItem, error)
	GetMonthlyAttendanceReport(ctx context.Context, companyID uuid.UUID, startDate, endDate string) (string, []AttendanceReportRow, error)
	GetPayrollReportData(ctx context.Context, companyID, periodID uuid.UUID) (*PayrollReportExportData, error)
}

type DashboardUsecase interface {
	GetSummary(ctx context.Context, days int) (*DashboardSummary, error)
	GetSidebarCounts(ctx context.Context) (*SidebarCounts, error)
}

type ReportExportUsecase interface {
	ExportAttendanceReport(ctx context.Context, month, year int, format string) (*ReportFile, error)
	ExportPayrollReport(ctx context.Context, periodID uuid.UUID, format string) (*ReportFile, error)
}
