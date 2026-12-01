package domain

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

var (
	ErrMasterNotFound     = errors.New("master record not found")
	ErrConflict           = errors.New("record already exists")
	ErrInUse              = errors.New("record is still referenced by another entity")
	ErrDepartmentNotFound = errors.New("department not found in this company")
	ErrCannotRemoveSelf   = errors.New("cannot remove your own user membership")
	ErrLastCompanyAdmin   = errors.New("cannot remove or demote the last company admin")
)

type Department struct {
	ID        uuid.UUID `json:"id"`
	CompanyID uuid.UUID `json:"company_id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

type Position struct {
	ID             uuid.UUID `json:"id"`
	CompanyID      uuid.UUID `json:"company_id"`
	DepartmentID   uuid.UUID `json:"department_id"`
	DepartmentName string    `json:"department_name"`
	Name           string    `json:"name"`
	CreatedAt      time.Time `json:"created_at"`
}

type Branch struct {
	ID           uuid.UUID `json:"id"`
	CompanyID    uuid.UUID `json:"company_id"`
	Name         string    `json:"name"`
	Address      *string   `json:"address"`
	Latitude     float64   `json:"latitude"`
	Longitude    float64   `json:"longitude"`
	RadiusMeters int       `json:"radius_meters"`
	CreatedAt    time.Time `json:"created_at"`
}

type Shift struct {
	ID                    uuid.UUID `json:"id"`
	CompanyID             uuid.UUID `json:"company_id"`
	Name                  string    `json:"name"`
	StartTime             string    `json:"start_time"`
	EndTime               string    `json:"end_time"`
	LateToleranceMinutes  int       `json:"late_tolerance_minutes"`
	CreatedAt             time.Time `json:"created_at"`
}

type Holiday struct {
	ID          uuid.UUID `json:"id"`
	CompanyID   uuid.UUID `json:"company_id"`
	HolidayDate string    `json:"holiday_date"`
	Name        string    `json:"name"`
	IsNational  bool      `json:"is_national"`
	CreatedAt   time.Time `json:"created_at"`
}

type LeaveType struct {
	ID           uuid.UUID `json:"id"`
	CompanyID    uuid.UUID `json:"company_id"`
	Name         string    `json:"name"`
	DefaultQuota int       `json:"default_quota"`
	CreatedAt    time.Time `json:"created_at"`
}

type CompanyUserMember struct {
	UserID    uuid.UUID `json:"user_id"`
	Email     string    `json:"email"`
	Role      string    `json:"role"`
	CreatedAt time.Time `json:"created_at"`
}

type AuditLogListResult struct {
	Items  []AuditLog `json:"items"`
	Total  int64      `json:"total"`
	Limit  int        `json:"limit"`
	Offset int        `json:"offset"`
}

type DepartmentInput struct {
	Name string
}

type PositionInput struct {
	DepartmentID uuid.UUID
	Name         string
}

type BranchInput struct {
	Name         string
	Address      *string
	Latitude     float64
	Longitude    float64
	RadiusMeters int
}

type ShiftInput struct {
	Name                 string
	StartTime            string
	EndTime              string
	LateToleranceMinutes int
}

type HolidayInput struct {
	HolidayDate string
	Name        string
	IsNational  bool
}

type LeaveTypeInput struct {
	Name         string
	DefaultQuota int
}

type AssignCompanyUserInput struct {
	Email    string
	Password string
	Role     string
}

type MasterRepository interface {
	ListDepartments(ctx context.Context, companyID uuid.UUID) ([]Department, error)
	GetDepartmentByID(ctx context.Context, companyID, id uuid.UUID) (*Department, error)
	CreateDepartment(ctx context.Context, companyID uuid.UUID, input DepartmentInput) (*Department, error)
	UpdateDepartment(ctx context.Context, companyID, id uuid.UUID, input DepartmentInput) (*Department, error)
	DeleteDepartment(ctx context.Context, companyID, id uuid.UUID) error

	ListPositions(ctx context.Context, companyID uuid.UUID, departmentID *uuid.UUID) ([]Position, error)
	GetPositionByID(ctx context.Context, companyID, id uuid.UUID) (*Position, error)
	CreatePosition(ctx context.Context, companyID uuid.UUID, input PositionInput) (*Position, error)
	UpdatePosition(ctx context.Context, companyID, id uuid.UUID, input PositionInput) (*Position, error)
	DeletePosition(ctx context.Context, companyID, id uuid.UUID) error

	ListBranches(ctx context.Context, companyID uuid.UUID) ([]Branch, error)
	GetBranchByID(ctx context.Context, companyID, id uuid.UUID) (*Branch, error)
	CreateBranch(ctx context.Context, companyID uuid.UUID, input BranchInput) (*Branch, error)
	UpdateBranch(ctx context.Context, companyID, id uuid.UUID, input BranchInput) (*Branch, error)
	DeleteBranch(ctx context.Context, companyID, id uuid.UUID) error

	ListShifts(ctx context.Context, companyID uuid.UUID) ([]Shift, error)
	GetShiftByID(ctx context.Context, companyID, id uuid.UUID) (*Shift, error)
	CreateShift(ctx context.Context, companyID uuid.UUID, input ShiftInput) (*Shift, error)
	UpdateShift(ctx context.Context, companyID, id uuid.UUID, input ShiftInput) (*Shift, error)
	DeleteShift(ctx context.Context, companyID, id uuid.UUID) error

	ListHolidays(ctx context.Context, companyID uuid.UUID, year *int) ([]Holiday, error)
	GetHolidayByID(ctx context.Context, companyID, id uuid.UUID) (*Holiday, error)
	CreateHoliday(ctx context.Context, companyID uuid.UUID, input HolidayInput) (*Holiday, error)
	UpdateHoliday(ctx context.Context, companyID, id uuid.UUID, input HolidayInput) (*Holiday, error)
	DeleteHoliday(ctx context.Context, companyID, id uuid.UUID) error

	ListLeaveTypes(ctx context.Context, companyID uuid.UUID) ([]LeaveType, error)
	GetLeaveTypeByID(ctx context.Context, companyID, id uuid.UUID) (*LeaveType, error)
	CreateLeaveType(ctx context.Context, companyID uuid.UUID, input LeaveTypeInput) (*LeaveType, error)
	UpdateLeaveType(ctx context.Context, companyID, id uuid.UUID, input LeaveTypeInput) (*LeaveType, error)
	DeleteLeaveType(ctx context.Context, companyID, id uuid.UUID) error

	ListCompanyUsers(ctx context.Context, companyID uuid.UUID) ([]CompanyUserMember, error)
	AssignUserRole(ctx context.Context, companyID uuid.UUID, email, passwordHashIfNew, role string) (*CompanyUserMember, error)
	UpdateUserRole(ctx context.Context, companyID, userID uuid.UUID, role string) (*CompanyUserMember, error)
	RemoveUserFromCompany(ctx context.Context, companyID, userID uuid.UUID) error
}

type MasterUsecase interface {
	ListDepartments(ctx context.Context) ([]Department, error)
	CreateDepartment(ctx context.Context, input DepartmentInput) (*Department, error)
	UpdateDepartment(ctx context.Context, id uuid.UUID, input DepartmentInput) (*Department, error)
	DeleteDepartment(ctx context.Context, id uuid.UUID) error

	ListPositions(ctx context.Context, departmentID *uuid.UUID) ([]Position, error)
	CreatePosition(ctx context.Context, input PositionInput) (*Position, error)
	UpdatePosition(ctx context.Context, id uuid.UUID, input PositionInput) (*Position, error)
	DeletePosition(ctx context.Context, id uuid.UUID) error

	ListBranches(ctx context.Context) ([]Branch, error)
	CreateBranch(ctx context.Context, input BranchInput) (*Branch, error)
	UpdateBranch(ctx context.Context, id uuid.UUID, input BranchInput) (*Branch, error)
	DeleteBranch(ctx context.Context, id uuid.UUID) error

	ListShifts(ctx context.Context) ([]Shift, error)
	CreateShift(ctx context.Context, input ShiftInput) (*Shift, error)
	UpdateShift(ctx context.Context, id uuid.UUID, input ShiftInput) (*Shift, error)
	DeleteShift(ctx context.Context, id uuid.UUID) error

	ListHolidays(ctx context.Context, year *int) ([]Holiday, error)
	CreateHoliday(ctx context.Context, input HolidayInput) (*Holiday, error)
	UpdateHoliday(ctx context.Context, id uuid.UUID, input HolidayInput) (*Holiday, error)
	DeleteHoliday(ctx context.Context, id uuid.UUID) error

	ListLeaveTypes(ctx context.Context) ([]LeaveType, error)
	CreateLeaveType(ctx context.Context, input LeaveTypeInput) (*LeaveType, error)
	UpdateLeaveType(ctx context.Context, id uuid.UUID, input LeaveTypeInput) (*LeaveType, error)
	DeleteLeaveType(ctx context.Context, id uuid.UUID) error

	ListCompanyUsers(ctx context.Context) ([]CompanyUserMember, error)
	AssignUserRole(ctx context.Context, input AssignCompanyUserInput) (*CompanyUserMember, error)
	UpdateUserRole(ctx context.Context, userID uuid.UUID, role string) (*CompanyUserMember, error)
	RemoveUserFromCompany(ctx context.Context, userID uuid.UUID) error

	ListAuditLogs(ctx context.Context, filter AuditLogFilter) (*AuditLogListResult, error)
}
