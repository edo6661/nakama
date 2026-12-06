package usecase

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

const (
	defaultAuditLogLimit = 50
	maxAuditLogLimit     = 100
)

type MasterUsecase struct {
	repo      domain.MasterRepository
	auditRepo domain.AuditRepository
	audit     domain.AuditService
}

var _ domain.MasterUsecase = (*MasterUsecase)(nil)

func NewMasterUsecase(
	repo domain.MasterRepository,
	auditRepo domain.AuditRepository,
	audit domain.AuditService,
) *MasterUsecase {
	return &MasterUsecase{
		repo:      repo,
		auditRepo: auditRepo,
		audit:     audit,
	}
}

// --- Departments ---

func (u *MasterUsecase) ListDepartments(ctx context.Context) ([]domain.Department, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListDepartments(ctx, companyID)
}

func (u *MasterUsecase) CreateDepartment(ctx context.Context, input domain.DepartmentInput) (*domain.Department, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	name := validateRequiredName(input.Name, "name", 100, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	created, err := u.repo.CreateDepartment(ctx, companyID, domain.DepartmentInput{Name: name})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_DEPARTMENT", "departments", created.ID, map[string]any{
		"name": created.Name,
	})
	return created, nil
}

func (u *MasterUsecase) UpdateDepartment(ctx context.Context, id uuid.UUID, input domain.DepartmentInput) (*domain.Department, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if id == uuid.Nil {
		return nil, domain.ErrMasterNotFound
	}

	fields := make(map[string]string)
	name := validateRequiredName(input.Name, "name", 100, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	updated, err := u.repo.UpdateDepartment(ctx, companyID, id, domain.DepartmentInput{Name: name})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_DEPARTMENT", "departments", updated.ID, map[string]any{
		"name": updated.Name,
	})
	return updated, nil
}

func (u *MasterUsecase) DeleteDepartment(ctx context.Context, id uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if id == uuid.Nil {
		return domain.ErrMasterNotFound
	}

	existing, err := u.repo.GetDepartmentByID(ctx, companyID, id)
	if err != nil {
		return err
	}

	if err := u.repo.DeleteDepartment(ctx, companyID, id); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_DEPARTMENT", "departments", id, map[string]any{
		"name": existing.Name,
	})
	return nil
}

// --- Positions ---

func (u *MasterUsecase) ListPositions(ctx context.Context, departmentID *uuid.UUID) ([]domain.Position, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListPositions(ctx, companyID, departmentID)
}

func (u *MasterUsecase) CreatePosition(ctx context.Context, input domain.PositionInput) (*domain.Position, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	if input.DepartmentID == uuid.Nil {
		fields["department_id"] = "required"
	}
	name := validateRequiredName(input.Name, "name", 100, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	created, err := u.repo.CreatePosition(ctx, companyID, domain.PositionInput{
		DepartmentID: input.DepartmentID,
		Name:         name,
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_POSITION", "positions", created.ID, map[string]any{
		"department_id":   created.DepartmentID.String(),
		"department_name": created.DepartmentName,
		"name":            created.Name,
	})
	return created, nil
}

func (u *MasterUsecase) UpdatePosition(ctx context.Context, id uuid.UUID, input domain.PositionInput) (*domain.Position, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if id == uuid.Nil {
		return nil, domain.ErrMasterNotFound
	}

	fields := make(map[string]string)
	if input.DepartmentID == uuid.Nil {
		fields["department_id"] = "required"
	}
	name := validateRequiredName(input.Name, "name", 100, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	updated, err := u.repo.UpdatePosition(ctx, companyID, id, domain.PositionInput{
		DepartmentID: input.DepartmentID,
		Name:         name,
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_POSITION", "positions", updated.ID, map[string]any{
		"department_id":   updated.DepartmentID.String(),
		"department_name": updated.DepartmentName,
		"name":            updated.Name,
	})
	return updated, nil
}

func (u *MasterUsecase) DeletePosition(ctx context.Context, id uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if id == uuid.Nil {
		return domain.ErrMasterNotFound
	}

	existing, err := u.repo.GetPositionByID(ctx, companyID, id)
	if err != nil {
		return err
	}

	if err := u.repo.DeletePosition(ctx, companyID, id); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_POSITION", "positions", id, map[string]any{
		"department_id": existing.DepartmentID.String(),
		"name":          existing.Name,
	})
	return nil
}

// --- Branches ---

func (u *MasterUsecase) ListBranches(ctx context.Context) ([]domain.Branch, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListBranches(ctx, companyID)
}

func (u *MasterUsecase) CreateBranch(ctx context.Context, input domain.BranchInput) (*domain.Branch, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	cleaned, fields := validateBranchInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	created, err := u.repo.CreateBranch(ctx, companyID, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_BRANCH", "branches", created.ID, map[string]any{
		"name":          created.Name,
		"latitude":      created.Latitude,
		"longitude":     created.Longitude,
		"radius_meters": created.RadiusMeters,
	})
	return created, nil
}

func (u *MasterUsecase) UpdateBranch(ctx context.Context, id uuid.UUID, input domain.BranchInput) (*domain.Branch, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if id == uuid.Nil {
		return nil, domain.ErrMasterNotFound
	}

	cleaned, fields := validateBranchInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	updated, err := u.repo.UpdateBranch(ctx, companyID, id, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_BRANCH", "branches", updated.ID, map[string]any{
		"name":          updated.Name,
		"latitude":      updated.Latitude,
		"longitude":     updated.Longitude,
		"radius_meters": updated.RadiusMeters,
	})
	return updated, nil
}

func (u *MasterUsecase) DeleteBranch(ctx context.Context, id uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if id == uuid.Nil {
		return domain.ErrMasterNotFound
	}

	existing, err := u.repo.GetBranchByID(ctx, companyID, id)
	if err != nil {
		return err
	}

	if err := u.repo.DeleteBranch(ctx, companyID, id); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_BRANCH", "branches", id, map[string]any{
		"name": existing.Name,
	})
	return nil
}

// --- Shifts ---

func (u *MasterUsecase) ListShifts(ctx context.Context) ([]domain.Shift, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListShifts(ctx, companyID)
}

func (u *MasterUsecase) CreateShift(ctx context.Context, input domain.ShiftInput) (*domain.Shift, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	cleaned, fields := validateShiftInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	created, err := u.repo.CreateShift(ctx, companyID, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_SHIFT", "shifts", created.ID, map[string]any{
		"name":                   created.Name,
		"start_time":             created.StartTime,
		"end_time":               created.EndTime,
		"late_tolerance_minutes": created.LateToleranceMinutes,
	})
	return created, nil
}

func (u *MasterUsecase) UpdateShift(ctx context.Context, id uuid.UUID, input domain.ShiftInput) (*domain.Shift, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if id == uuid.Nil {
		return nil, domain.ErrMasterNotFound
	}

	cleaned, fields := validateShiftInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	updated, err := u.repo.UpdateShift(ctx, companyID, id, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_SHIFT", "shifts", updated.ID, map[string]any{
		"name":                   updated.Name,
		"start_time":             updated.StartTime,
		"end_time":               updated.EndTime,
		"late_tolerance_minutes": updated.LateToleranceMinutes,
	})
	return updated, nil
}

func (u *MasterUsecase) DeleteShift(ctx context.Context, id uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if id == uuid.Nil {
		return domain.ErrMasterNotFound
	}

	existing, err := u.repo.GetShiftByID(ctx, companyID, id)
	if err != nil {
		return err
	}

	if err := u.repo.DeleteShift(ctx, companyID, id); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_SHIFT", "shifts", id, map[string]any{
		"name": existing.Name,
	})
	return nil
}

// --- Holidays ---

func (u *MasterUsecase) ListHolidays(ctx context.Context, year *int) ([]domain.Holiday, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListHolidays(ctx, companyID, year)
}

func (u *MasterUsecase) CreateHoliday(ctx context.Context, input domain.HolidayInput) (*domain.Holiday, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	cleaned, fields := validateHolidayInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	created, err := u.repo.CreateHoliday(ctx, companyID, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_HOLIDAY", "holidays", created.ID, map[string]any{
		"holiday_date": created.HolidayDate,
		"name":         created.Name,
		"is_national":  created.IsNational,
	})
	return created, nil
}

func (u *MasterUsecase) UpdateHoliday(ctx context.Context, id uuid.UUID, input domain.HolidayInput) (*domain.Holiday, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if id == uuid.Nil {
		return nil, domain.ErrMasterNotFound
	}

	cleaned, fields := validateHolidayInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	updated, err := u.repo.UpdateHoliday(ctx, companyID, id, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_HOLIDAY", "holidays", updated.ID, map[string]any{
		"holiday_date": updated.HolidayDate,
		"name":         updated.Name,
		"is_national":  updated.IsNational,
	})
	return updated, nil
}

func (u *MasterUsecase) DeleteHoliday(ctx context.Context, id uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if id == uuid.Nil {
		return domain.ErrMasterNotFound
	}

	existing, err := u.repo.GetHolidayByID(ctx, companyID, id)
	if err != nil {
		return err
	}

	if err := u.repo.DeleteHoliday(ctx, companyID, id); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_HOLIDAY", "holidays", id, map[string]any{
		"holiday_date": existing.HolidayDate,
		"name":         existing.Name,
	})
	return nil
}

// --- Leave Types ---

func (u *MasterUsecase) ListLeaveTypes(ctx context.Context) ([]domain.LeaveType, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListLeaveTypes(ctx, companyID)
}

func (u *MasterUsecase) CreateLeaveType(ctx context.Context, input domain.LeaveTypeInput) (*domain.LeaveType, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	cleaned, fields := validateLeaveTypeInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	created, err := u.repo.CreateLeaveType(ctx, companyID, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_LEAVE_TYPE", "leave_types", created.ID, map[string]any{
		"name":          created.Name,
		"default_quota": created.DefaultQuota,
	})
	return created, nil
}

func (u *MasterUsecase) UpdateLeaveType(ctx context.Context, id uuid.UUID, input domain.LeaveTypeInput) (*domain.LeaveType, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if id == uuid.Nil {
		return nil, domain.ErrMasterNotFound
	}

	cleaned, fields := validateLeaveTypeInput(input)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	updated, err := u.repo.UpdateLeaveType(ctx, companyID, id, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_LEAVE_TYPE", "leave_types", updated.ID, map[string]any{
		"name":          updated.Name,
		"default_quota": updated.DefaultQuota,
	})
	return updated, nil
}

func (u *MasterUsecase) DeleteLeaveType(ctx context.Context, id uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if id == uuid.Nil {
		return domain.ErrMasterNotFound
	}

	existing, err := u.repo.GetLeaveTypeByID(ctx, companyID, id)
	if err != nil {
		return err
	}

	if err := u.repo.DeleteLeaveType(ctx, companyID, id); err != nil {
		return err
	}

	u.recordAudit(ctx, "DELETE_LEAVE_TYPE", "leave_types", id, map[string]any{
		"name": existing.Name,
	})
	return nil
}

// --- Company Users & Roles ---

func (u *MasterUsecase) ListCompanyUsers(ctx context.Context) ([]domain.CompanyUserMember, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListCompanyUsers(ctx, companyID)
}

func (u *MasterUsecase) AssignUserRole(ctx context.Context, input domain.AssignCompanyUserInput) (*domain.CompanyUserMember, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	email := validateEmail(input.Email, "email", fields)
	role := validateTenantRole(input.Role, fields)

	var passwordHash string
	if input.Password != "" {
		if len(input.Password) < minAdminPasswordLen {
			fields["password"] = fmt.Sprintf("must be at least %d characters", minAdminPasswordLen)
		} else if len([]byte(input.Password)) > maxBcryptPasswordLen {
			fields["password"] = fmt.Sprintf("must be at most %d bytes", maxBcryptPasswordLen)
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	if input.Password != "" {
		hashed, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
		if err != nil {
			return nil, fmt.Errorf("hash user password: %w", err)
		}
		passwordHash = string(hashed)
	}

	member, err := u.repo.AssignUserRole(ctx, companyID, email, passwordHash, role)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "ASSIGN_USER_ROLE", "user_companies", member.UserID, map[string]any{
		"email": member.Email,
		"role":  member.Role,
	})
	return member, nil
}

func (u *MasterUsecase) UpdateUserRole(ctx context.Context, userID uuid.UUID, role string) (*domain.CompanyUserMember, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	if userID == uuid.Nil {
		return nil, domain.ErrMasterNotFound
	}

	fields := make(map[string]string)
	cleanRole := validateTenantRole(role, fields)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	member, err := u.repo.UpdateUserRole(ctx, companyID, userID, cleanRole)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPDATE_USER_ROLE", "user_companies", member.UserID, map[string]any{
		"email": member.Email,
		"role":  member.Role,
	})
	return member, nil
}

func (u *MasterUsecase) RemoveUserFromCompany(ctx context.Context, userID uuid.UUID) error {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return err
	}
	if userID == uuid.Nil {
		return domain.ErrMasterNotFound
	}

	if claims, ok := domain.GetAuthContext(ctx); ok && claims.UserID == userID {
		return domain.ErrCannotRemoveSelf
	}

	// snapshot email/role before removal; users has no name column
	payload := map[string]any{"removed_user_id": userID.String()}
	if members, lookupErr := u.repo.ListCompanyUsers(ctx, companyID); lookupErr == nil {
		for _, m := range members {
			if m.UserID == userID {
				payload["removed_user_email"] = m.Email
				payload["role"] = m.Role
				break
			}
		}
	}

	if err := u.repo.RemoveUserFromCompany(ctx, companyID, userID); err != nil {
		return err
	}

	u.recordAudit(ctx, "REMOVE_USER_ROLE", "user_companies", userID, payload)
	return nil
}

// --- Audit Logs ---

func (u *MasterUsecase) ListAuditLogs(ctx context.Context, filter domain.AuditLogFilter) (*domain.AuditLogListResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	if filter.Limit <= 0 {
		filter.Limit = defaultAuditLogLimit
	} else if filter.Limit > maxAuditLogLimit {
		filter.Limit = maxAuditLogLimit
	}
	if filter.Offset < 0 {
		filter.Offset = 0
	}

	items, total, err := u.auditRepo.ListByCompany(ctx, companyID, filter)
	if err != nil {
		return nil, err
	}

	return &domain.AuditLogListResult{
		Items:  items,
		Total:  total,
		Limit:  filter.Limit,
		Offset: filter.Offset,
	}, nil
}

func (u *MasterUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}

func validateRequiredName(raw, field string, maxLen int, fields map[string]string) string {
	name := strings.TrimSpace(raw)
	if name == "" {
		fields[field] = "required"
		return ""
	}
	if utf8.RuneCountInString(name) > maxLen {
		fields[field] = fmt.Sprintf("must be at most %d characters", maxLen)
		return ""
	}
	return name
}

func validateBranchInput(input domain.BranchInput) (domain.BranchInput, map[string]string) {
	fields := make(map[string]string)
	name := validateRequiredName(input.Name, "name", 100, fields)

	var address *string
	if input.Address != nil {
		trimmed := strings.TrimSpace(*input.Address)
		if trimmed != "" {
			address = &trimmed
		}
	}

	if math.IsNaN(input.Latitude) || math.IsInf(input.Latitude, 0) || input.Latitude < -90 || input.Latitude > 90 {
		fields["latitude"] = "must be between -90 and 90"
	}
	if math.IsNaN(input.Longitude) || math.IsInf(input.Longitude, 0) || input.Longitude < -180 || input.Longitude > 180 {
		fields["longitude"] = "must be between -180 and 180"
	}
	if input.RadiusMeters < 10 {
		fields["radius_meters"] = "must be at least 10 meters"
	}

	return domain.BranchInput{
		Name:         name,
		Address:      address,
		Latitude:     input.Latitude,
		Longitude:    input.Longitude,
		RadiusMeters: input.RadiusMeters,
	}, fields
}

func validateShiftInput(input domain.ShiftInput) (domain.ShiftInput, map[string]string) {
	fields := make(map[string]string)
	name := validateRequiredName(input.Name, "name", 50, fields)

	startTime := strings.TrimSpace(input.StartTime)
	if len(startTime) != 5 {
		fields["start_time"] = "must use HH:MM format"
	} else if _, err := time.Parse("15:04", startTime); err != nil {
		fields["start_time"] = "must use HH:MM format"
	}

	endTime := strings.TrimSpace(input.EndTime)
	if len(endTime) != 5 {
		fields["end_time"] = "must use HH:MM format"
	} else if _, err := time.Parse("15:04", endTime); err != nil {
		fields["end_time"] = "must use HH:MM format"
	}

	if input.LateToleranceMinutes < 0 {
		fields["late_tolerance_minutes"] = "must be 0 or greater"
	}

	return domain.ShiftInput{
		Name:                 name,
		StartTime:            startTime,
		EndTime:              endTime,
		LateToleranceMinutes: input.LateToleranceMinutes,
	}, fields
}

func validateHolidayInput(input domain.HolidayInput) (domain.HolidayInput, map[string]string) {
	fields := make(map[string]string)
	name := validateRequiredName(input.Name, "name", 150, fields)

	holidayDate := strings.TrimSpace(input.HolidayDate)
	if len(holidayDate) != 10 {
		fields["holiday_date"] = "must use YYYY-MM-DD format"
	} else if _, err := time.Parse("2006-01-02", holidayDate); err != nil {
		fields["holiday_date"] = "must use YYYY-MM-DD format"
	}

	return domain.HolidayInput{
		HolidayDate: holidayDate,
		Name:        name,
		IsNational:  input.IsNational,
	}, fields
}

func validateLeaveTypeInput(input domain.LeaveTypeInput) (domain.LeaveTypeInput, map[string]string) {
	fields := make(map[string]string)
	name := validateRequiredName(input.Name, "name", 50, fields)

	if input.DefaultQuota < 0 {
		fields["default_quota"] = "must be 0 or greater"
	}

	return domain.LeaveTypeInput{
		Name:         name,
		DefaultQuota: input.DefaultQuota,
	}, fields
}

func validateTenantRole(raw string, fields map[string]string) string {
	role := strings.ToUpper(strings.TrimSpace(raw))
	switch role {
	case domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee:
		return role
	case "":
		fields["role"] = "required"
		return ""
	default:
		fields["role"] = "must be ADMIN, HC, or KARYAWAN"
		return ""
	}
}

func validationErr(fields map[string]string) *domain.ValidationError {
	return &domain.ValidationError{
		Message: "Validation failed",
		Fields:  fields,
	}
}
