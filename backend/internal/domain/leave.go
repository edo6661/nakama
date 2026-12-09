package domain

import (
	"context"
	"errors"
	"fmt"
	"io"
	"time"

	"github.com/google/uuid"
)

const (
	LeaveStatusPending   = "PENDING"
	LeaveStatusApproved  = "APPROVED"
	LeaveStatusRejected  = "REJECTED"
	LeaveStatusCancelled = "CANCELLED"
)

const MaxLeaveAttachmentBytes = 5 * 1024 * 1024

var (
	ErrLeaveRequestNotFound     = errors.New("leave request not found")
	ErrLeaveBalanceNotFound     = errors.New("leave balance not found for the requested leave type and year")
	ErrLeaveInsufficientBalance = errors.New("insufficient leave balance for the requested days")
	ErrLeaveDateOverlap         = errors.New("leave request overlaps an existing pending or approved leave")
	ErrLeaveAlreadyReviewed     = errors.New("leave request has already been reviewed")
	ErrLeaveNotPending          = errors.New("only pending leave requests can be cancelled")
	ErrLeaveSelfReview          = errors.New("cannot review your own leave request")
	ErrLeaveNotAllowed          = errors.New("only HC or direct manager can review this leave request")
	ErrLeaveOwnerMismatch       = errors.New("leave request does not belong to the employee")
	ErrLeaveAttachmentMissing   = errors.New("leave request has no attachment")
	ErrLeaveZeroWorkingDays     = errors.New("selected date range contains no effective working days")
	ErrLeaveInvalidDateRange    = errors.New("end_date must be on or after start_date")
	ErrLeaveInvalidWorkDaysWeek = errors.New("work_days_per_week must be 5 or 6")
	ErrReportsToRequired        = errors.New("no direct manager is assigned to your profile")
)

// CalculateEffectiveWorkingDays counts working days in [startDate, endDate] using WIB calendar days.
func CalculateEffectiveWorkingDays(startDate, endDate time.Time, workDaysPerWeek int, holidays []time.Time) (int, error) {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}

	start := calendarDateIn(startDate, loc)
	end := calendarDateIn(endDate, loc)
	if end.Before(start) {
		return 0, ErrLeaveInvalidDateRange
	}
	if workDaysPerWeek != 5 && workDaysPerWeek != 6 {
		return 0, ErrLeaveInvalidWorkDaysWeek
	}

	holidaySet := make(map[string]struct{}, len(holidays))
	for _, h := range holidays {
		key := calendarDateIn(h, loc).Format("2006-01-02")
		holidaySet[key] = struct{}{}
	}

	count := 0
	for day := start; !day.After(end); day = day.AddDate(0, 0, 1) {
		weekday := day.Weekday()
		// 5-day week skips saturday+sunday; 6-day week skips sunday only
		if workDaysPerWeek == 5 && (weekday == time.Saturday || weekday == time.Sunday) {
			continue
		}
		if workDaysPerWeek == 6 && weekday == time.Sunday {
			continue
		}
		if _, isHoliday := holidaySet[day.Format("2006-01-02")]; isHoliday {
			continue
		}
		count++
	}

	if count == 0 {
		return 0, ErrLeaveZeroWorkingDays
	}
	return count, nil
}

func calendarDateIn(t time.Time, loc *time.Location) time.Time {
	local := t.In(loc)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, loc)
}

type LeaveBalance struct {
	ID            uuid.UUID `json:"id"`
	CompanyID     uuid.UUID `json:"company_id"`
	EmployeeID    uuid.UUID `json:"employee_id"`
	LeaveTypeID   uuid.UUID `json:"leave_type_id"`
	LeaveTypeName string    `json:"leave_type_name,omitempty"`
	PeriodYear    int       `json:"period_year"`
	Balance       int       `json:"balance"`
	Used          int       `json:"used"`
	Remaining     int       `json:"remaining"`
	CreatedAt     time.Time `json:"created_at"`
}

type LeaveRequest struct {
	ID                  uuid.UUID  `json:"id"`
	CompanyID           uuid.UUID  `json:"company_id"`
	EmployeeID          uuid.UUID  `json:"employee_id"`
	EmployeeNIK         string     `json:"employee_nik,omitempty"`
	EmployeeName        string     `json:"employee_name,omitempty"`
	EmployeeReportsToID *uuid.UUID `json:"-"`
	LeaveTypeID         uuid.UUID  `json:"leave_type_id"`
	LeaveTypeName       string     `json:"leave_type_name,omitempty"`
	StartDate           string     `json:"start_date"`
	EndDate             string     `json:"end_date"`
	TotalDays           int        `json:"total_days"`
	Reason              string     `json:"reason"`
	AttachmentURL       *string    `json:"attachment_url"`
	Status              string     `json:"status"`
	ApprovedBy          *uuid.UUID `json:"approved_by"`
	ApprovedByName      *string    `json:"approved_by_name,omitempty"`
	ActionAt            *time.Time `json:"action_at"`
	ReviewNote          *string    `json:"review_note"`
	CreatedAt           time.Time  `json:"created_at"`
}

type WorkingDaysPreview struct {
	StartDate            string `json:"start_date"`
	EndDate              string `json:"end_date"`
	WorkDaysPerWeek      int    `json:"work_days_per_week"`
	EffectiveWorkingDays int    `json:"effective_working_days"`
}

type LeaveAttachmentURL struct {
	URL       string `json:"url"`
	ExpiresIn int64  `json:"expires_in"`
}

type AllocateBalancesResult struct {
	PeriodYear       int `json:"period_year"`
	RowsInserted     int `json:"rows_inserted"`
	EmployeesCovered int `json:"employees_covered"`
}

type SubmitLeaveInput struct {
	LeaveTypeID uuid.UUID
	StartDate   string
	EndDate     string
	Reason      string
	FileContent io.Reader
	FileSize    int64
	ContentType string
	HasFile     bool
}

type ReviewLeaveInput struct {
	Decision   string
	ReviewNote *string
}

type LeaveRepository interface {
	GetCompanyWorkDaysPerWeek(ctx context.Context, companyID uuid.UUID) (int, error)
	ListHolidayDatesInRange(ctx context.Context, companyID uuid.UUID, startDate, endDate string) ([]time.Time, error)
	GetOrInitBalances(ctx context.Context, companyID, employeeID uuid.UUID, periodYear int) ([]LeaveBalance, error)
	AllocateBalancesForCompany(ctx context.Context, companyID uuid.UUID, periodYear int) (inserted int, employees int, err error)
	GetLeaveBalance(ctx context.Context, companyID, employeeID, leaveTypeID uuid.UUID, periodYear int) (*LeaveBalance, error)
	SumPendingDays(ctx context.Context, companyID, employeeID, leaveTypeID uuid.UUID, periodYear int) (int, error)
	HasOverlappingLeave(ctx context.Context, companyID, employeeID uuid.UUID, startDate, endDate string) (bool, error)
	CreateLeaveRequest(ctx context.Context, req *LeaveRequest) (*LeaveRequest, error)
	GetLeaveRequestByID(ctx context.Context, companyID, requestID uuid.UUID) (*LeaveRequest, error)
	ListMyLeaves(ctx context.Context, companyID, employeeID uuid.UUID, year *int) ([]LeaveRequest, error)
	ListApprovalQueue(ctx context.Context, companyID, reviewerEmployeeID uuid.UUID, isHC bool, filter LeaveApprovalFilter) ([]LeaveRequest, error)
	ApproveLeaveTx(ctx context.Context, companyID, requestID, approverEmployeeID uuid.UUID) (*LeaveRequest, error)
	RejectOrCancelLeave(ctx context.Context, companyID, requestID uuid.UUID, newStatus string, actorEmployeeID *uuid.UUID, reviewNote *string) (*LeaveRequest, error)
}

type LeaveUsecase interface {
	GetMyBalances(ctx context.Context, periodYear *int) ([]LeaveBalance, error)
	AllocateBalances(ctx context.Context, periodYear *int) (*AllocateBalancesResult, error)
	PreviewWorkingDays(ctx context.Context, startDate, endDate string) (*WorkingDaysPreview, error)
	SubmitLeave(ctx context.Context, input SubmitLeaveInput) (*LeaveRequest, error)
	ListMyLeaves(ctx context.Context, year *int) ([]LeaveRequest, error)
	GetAttachmentURL(ctx context.Context, requestID uuid.UUID) (*LeaveAttachmentURL, error)
	CancelLeave(ctx context.Context, requestID uuid.UUID) (*LeaveRequest, error)
	ListApprovals(ctx context.Context, filter LeaveApprovalFilter) ([]LeaveRequest, error)
	ReviewLeave(ctx context.Context, requestID uuid.UUID, input ReviewLeaveInput) (*LeaveRequest, error)
}

type LeaveApprovalFilter struct {
	Status string
	Month  string // YYYY-MM
}

// RemainingBalance returns unused quota; never negative for display convenience.
func RemainingBalance(balance, used int) int {
	remaining := balance - used
	if remaining < 0 {
		return 0
	}
	return remaining
}

func FormatLeaveDate(t time.Time) string {
	return t.Format("2006-01-02")
}

func ParseLeaveDate(raw string) (time.Time, error) {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	parsed, err := time.ParseInLocation("2006-01-02", raw, loc)
	if err != nil {
		return time.Time{}, fmt.Errorf("invalid date %q: expected YYYY-MM-DD", raw)
	}
	return parsed, nil
}
