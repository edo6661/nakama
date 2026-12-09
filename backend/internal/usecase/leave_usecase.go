package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	leaveTimezone       = "Asia/Jakarta"
	presignedLeaveTTL   = 15 * time.Minute
	maxLeaveReasonRunes = 1000
)

type LeaveUsecase struct {
	repo         domain.LeaveRepository
	employeeRepo domain.EmployeeRepository
	storage      domain.StorageService
	audit        domain.AuditService
	notifier     domain.NotificationService
	wibLoc       *time.Location
}

var _ domain.LeaveUsecase = (*LeaveUsecase)(nil)

func NewLeaveUsecase(
	repo domain.LeaveRepository,
	employeeRepo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
	notifier domain.NotificationService,
) *LeaveUsecase {
	loc, err := time.LoadLocation(leaveTimezone)
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &LeaveUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		storage:      storage,
		audit:        audit,
		notifier:     notifier,
		wibLoc:       loc,
	}
}

func (u *LeaveUsecase) GetMyBalances(ctx context.Context, periodYear *int) ([]domain.LeaveBalance, error) {
	companyID, me, err := u.requireEmployeeActor(ctx)
	if err != nil {
		return nil, err
	}

	year := u.nowWIB().Year()
	if periodYear != nil {
		year = *periodYear
	}
	if year < 2000 || year > 2100 {
		return nil, validationErr(map[string]string{"period_year": "must be a valid year"})
	}

	return u.repo.GetOrInitBalances(ctx, companyID, me.ID, year)
}

func (u *LeaveUsecase) AllocateBalances(ctx context.Context, periodYear *int) (*domain.AllocateBalancesResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if claims.Role != domain.RoleHC {
		return nil, domain.ErrCompanyAccessDenied
	}

	year := u.nowWIB().Year()
	if periodYear != nil {
		year = *periodYear
	}
	if year < 2000 || year > 2100 {
		return nil, validationErr(map[string]string{"period_year": "must be a valid year"})
	}

	inserted, employees, err := u.repo.AllocateBalancesForCompany(ctx, companyID, year)
	if err != nil {
		return nil, err
	}

	result := &domain.AllocateBalancesResult{
		PeriodYear:       year,
		RowsInserted:     inserted,
		EmployeesCovered: employees,
	}
	u.recordAudit(ctx, "ALLOCATE_LEAVE_BALANCES", "leave_balances", companyID, map[string]any{
		"period_year":       year,
		"rows_inserted":     inserted,
		"employees_covered": employees,
	})
	return result, nil
}

func (u *LeaveUsecase) PreviewWorkingDays(ctx context.Context, startDate, endDate string) (*domain.WorkingDaysPreview, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	start, end, fields := parseLeaveDateRange(startDate, endDate)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	workDays, holidays, err := u.loadCalendarContext(ctx, companyID, start, end)
	if err != nil {
		return nil, err
	}

	days, err := domain.CalculateEffectiveWorkingDays(start, end, workDays, holidays)
	if err != nil {
		return nil, mapWorkingDaysError(err)
	}

	return &domain.WorkingDaysPreview{
		StartDate:            domain.FormatLeaveDate(start),
		EndDate:              domain.FormatLeaveDate(end),
		WorkDaysPerWeek:      workDays,
		EffectiveWorkingDays: days,
	}, nil
}

func (u *LeaveUsecase) SubmitLeave(ctx context.Context, input domain.SubmitLeaveInput) (*domain.LeaveRequest, error) {
	companyID, me, err := u.requireEmployeeActor(ctx)
	if err != nil {
		return nil, err
	}
	employeeID := me.ID
	// without a direct manager nobody owns the approval, so block before any write
	if me.ReportsToID == nil || *me.ReportsToID == uuid.Nil {
		return nil, domain.ErrReportsToRequired
	}

	fields := make(map[string]string)
	if input.LeaveTypeID == uuid.Nil {
		fields["leave_type_id"] = "required"
	}

	start, end, dateFields := parseLeaveDateRange(input.StartDate, input.EndDate)
	for k, v := range dateFields {
		fields[k] = v
	}

	reason := strings.TrimSpace(input.Reason)
	if reason == "" {
		fields["reason"] = "required"
	} else if utf8.RuneCountInString(reason) > maxLeaveReasonRunes {
		fields["reason"] = fmt.Sprintf("must be at most %d characters", maxLeaveReasonRunes)
	}

	if input.HasFile {
		if u.storage == nil {
			return nil, domain.ErrStorageUnavailable
		}
		if err := domain.ValidateFileUpload(
			input.ContentType,
			input.FileSize,
			domain.AllowedDocumentTypes,
			domain.MaxLeaveAttachmentBytes,
		); err != nil {
			fields["attachment"] = err.Error()
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	workDays, holidays, err := u.loadCalendarContext(ctx, companyID, start, end)
	if err != nil {
		return nil, err
	}

	totalDays, err := domain.CalculateEffectiveWorkingDays(start, end, workDays, holidays)
	if err != nil {
		return nil, mapWorkingDaysError(err)
	}

	periodYear := start.Year()
	balances, err := u.repo.GetOrInitBalances(ctx, companyID, employeeID, periodYear)
	if err != nil {
		return nil, err
	}

	var matched *domain.LeaveBalance
	for i := range balances {
		if balances[i].LeaveTypeID == input.LeaveTypeID {
			matched = &balances[i]
			break
		}
	}
	if matched == nil {
		return nil, domain.ErrLeaveBalanceNotFound
	}

	// reserve already-pending days so multiple open requests cannot oversubscribe quota
	pendingDays, err := u.repo.SumPendingDays(ctx, companyID, employeeID, input.LeaveTypeID, periodYear)
	if err != nil {
		return nil, err
	}
	if matched.Used+pendingDays+totalDays > matched.Balance {
		return nil, domain.ErrLeaveInsufficientBalance
	}

	startStr := domain.FormatLeaveDate(start)
	endStr := domain.FormatLeaveDate(end)
	overlap, err := u.repo.HasOverlappingLeave(ctx, companyID, employeeID, startStr, endStr)
	if err != nil {
		return nil, err
	}
	if overlap {
		return nil, domain.ErrLeaveDateOverlap
	}

	var attachmentKey *string
	if input.HasFile {
		ext := documentExtFromContentType(input.ContentType)
		key := u.storage.BuildObjectKey(companyID, domain.FolderLeaveAttachment, ext)
		uploadedKey, uploadErr := u.storage.Upload(ctx, key, input.FileContent, input.ContentType, input.FileSize)
		if uploadErr != nil {
			return nil, fmt.Errorf("upload leave attachment: %w", uploadErr)
		}
		attachmentKey = &uploadedKey
	}

	created, err := u.repo.CreateLeaveRequest(ctx, &domain.LeaveRequest{
		CompanyID:     companyID,
		EmployeeID:    employeeID,
		LeaveTypeID:   input.LeaveTypeID,
		StartDate:     startStr,
		EndDate:       endStr,
		TotalDays:     totalDays,
		Reason:        reason,
		AttachmentURL: attachmentKey,
		Status:        domain.LeaveStatusPending,
	})
	if err != nil {
		if attachmentKey != nil && u.storage != nil {
			_ = u.storage.Delete(ctx, *attachmentKey)
		}
		return nil, err
	}

	u.recordAudit(ctx, "SUBMIT_LEAVE_REQUEST", "leave_requests", created.ID, map[string]any{
		"leave_type_id": created.LeaveTypeID.String(),
		"start_date":    created.StartDate,
		"end_date":      created.EndDate,
		"total_days":    created.TotalDays,
	})

	applicantName := strings.TrimSpace(created.EmployeeName)
	if applicantName == "" {
		applicantName = strings.TrimSpace(me.FullName)
	}
	if applicantName == "" {
		applicantName = "An employee"
	}
	leaveLabel := strings.TrimSpace(created.LeaveTypeName)
	if leaveLabel == "" {
		leaveLabel = "leave"
	}
	notifyEmployeeByID(
		ctx,
		u.notifier,
		u.employeeRepo,
		companyID,
		*me.ReportsToID,
		"New Leave Request",
		fmt.Sprintf("%s submitted a %s request (%s to %s, %d working day(s)).", applicantName, leaveLabel, created.StartDate, created.EndDate, created.TotalDays),
		domain.NotificationTypeLeaveSubmitted,
		"/leaves/approvals",
	)
	return created, nil
}

func (u *LeaveUsecase) ListMyLeaves(ctx context.Context, year *int) ([]domain.LeaveRequest, error) {
	companyID, me, err := u.requireEmployeeActor(ctx)
	if err != nil {
		return nil, err
	}
	if year != nil && (*year < 2000 || *year > 2100) {
		return nil, validationErr(map[string]string{"year": "must be a valid year"})
	}
	return u.repo.ListMyLeaves(ctx, companyID, me.ID, year)
}

func (u *LeaveUsecase) GetAttachmentURL(ctx context.Context, requestID uuid.UUID) (*domain.LeaveAttachmentURL, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrLeaveRequestNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	req, err := u.repo.GetLeaveRequestByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if req.AttachmentURL == nil || strings.TrimSpace(*req.AttachmentURL) == "" {
		return nil, domain.ErrLeaveAttachmentMissing
	}

	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil && !errors.Is(err, domain.ErrEmployeeNotFound) {
		return nil, err
	}

	isOwner := me != nil && me.ID == req.EmployeeID
	isDirectManager := me != nil && req.EmployeeReportsToID != nil && *req.EmployeeReportsToID == me.ID
	if !isOwner && claims.Role != domain.RoleHC && !isDirectManager {
		return nil, domain.ErrCompanyAccessDenied
	}

	url, err := u.storage.GetPresignedURL(ctx, *req.AttachmentURL, presignedLeaveTTL)
	if err != nil {
		return nil, fmt.Errorf("presign leave attachment: %w", err)
	}

	return &domain.LeaveAttachmentURL{
		URL:       url,
		ExpiresIn: int64(presignedLeaveTTL.Seconds()),
	}, nil
}

func (u *LeaveUsecase) CancelLeave(ctx context.Context, requestID uuid.UUID) (*domain.LeaveRequest, error) {
	companyID, me, err := u.requireEmployeeActor(ctx)
	if err != nil {
		return nil, err
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrLeaveRequestNotFound
	}

	req, err := u.repo.GetLeaveRequestByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if req.EmployeeID != me.ID {
		return nil, domain.ErrLeaveOwnerMismatch
	}
	if req.Status != domain.LeaveStatusPending {
		return nil, domain.ErrLeaveNotPending
	}

	cancelled, err := u.repo.RejectOrCancelLeave(ctx, companyID, requestID, domain.LeaveStatusCancelled, nil, nil)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CANCEL_LEAVE_REQUEST", "leave_requests", cancelled.ID, map[string]any{
		"status": cancelled.Status,
	})
	return cancelled, nil
}

func (u *LeaveUsecase) ListApprovals(ctx context.Context, filter domain.LeaveApprovalFilter) ([]domain.LeaveRequest, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	isHC := claims.Role == domain.RoleHC
	var reviewerEmployeeID uuid.UUID
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err == nil && me != nil {
		reviewerEmployeeID = me.ID
	} else if err != nil && !errors.Is(err, domain.ErrEmployeeNotFound) {
		return nil, err
	}

	if !isHC && reviewerEmployeeID == uuid.Nil {
		return nil, domain.ErrLeaveNotAllowed
	}

	return u.repo.ListApprovalQueue(ctx, companyID, reviewerEmployeeID, isHC, filter)
}

func (u *LeaveUsecase) ReviewLeave(
	ctx context.Context,
	requestID uuid.UUID,
	input domain.ReviewLeaveInput,
) (*domain.LeaveRequest, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrLeaveRequestNotFound
	}

	decision := strings.ToUpper(strings.TrimSpace(input.Decision))
	if decision != domain.LeaveStatusApproved && decision != domain.LeaveStatusRejected {
		return nil, validationErr(map[string]string{
			"decision": "must be APPROVED or REJECTED",
		})
	}

	// input validation runs before state checks so errors stay deterministic
	reviewNote, noteFields := normalizeReviewNote(decision == domain.LeaveStatusRejected, input.ReviewNote)
	if noteFields != nil {
		return nil, validationErr(noteFields)
	}

	req, err := u.repo.GetLeaveRequestByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if req.Status != domain.LeaveStatusPending {
		return nil, domain.ErrLeaveAlreadyReviewed
	}

	var actorEmployeeID uuid.UUID
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err == nil && me != nil {
		if req.EmployeeID == me.ID {
			return nil, domain.ErrLeaveSelfReview
		}
		actorEmployeeID = me.ID
	} else if err != nil && !errors.Is(err, domain.ErrEmployeeNotFound) {
		return nil, err
	}

	isDirectManager := me != nil && req.EmployeeReportsToID != nil && *req.EmployeeReportsToID == me.ID
	// hc may decide any request (incl. legacy ones without a manager); others only as direct manager
	if claims.Role != domain.RoleHC && !isDirectManager {
		return nil, domain.ErrLeaveNotAllowed
	}
	if actorEmployeeID == uuid.Nil && claims.Role == domain.RoleHC {
		return nil, validationErr(map[string]string{
			"actor": "HC reviewer must have an employee profile to approve leave",
		})
	}

	var reviewed *domain.LeaveRequest
	if decision == domain.LeaveStatusApproved {
		reviewed, err = u.repo.ApproveLeaveTx(ctx, companyID, requestID, actorEmployeeID)
	} else {
		reviewed, err = u.repo.RejectOrCancelLeave(ctx, companyID, requestID, domain.LeaveStatusRejected, &actorEmployeeID, reviewNote)
	}
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "REVIEW_LEAVE_REQUEST", "leave_requests", reviewed.ID, map[string]any{
		"decision":    reviewed.Status,
		"review_note": reviewed.ReviewNote,
	})

	leaveLabel := strings.TrimSpace(reviewed.LeaveTypeName)
	if leaveLabel == "" {
		leaveLabel = "leave"
	}
	statusTitle := "Rejected"
	statusWord := "rejected"
	if reviewed.Status == domain.LeaveStatusApproved {
		statusTitle = "Approved"
		statusWord = "approved"
	}
	notifyEmployeeByID(
		ctx,
		u.notifier,
		u.employeeRepo,
		companyID,
		reviewed.EmployeeID,
		"Leave Request "+statusTitle,
		fmt.Sprintf("Your %s request (%s to %s) has been %s.%s", leaveLabel, reviewed.StartDate, reviewed.EndDate, statusWord, reviewNoteForNotification(reviewed.ReviewNote)),
		domain.NotificationTypeLeaveReviewed,
		"/leaves",
	)
	return reviewed, nil
}

func (u *LeaveUsecase) requireEmployeeActor(ctx context.Context) (uuid.UUID, *domain.EmployeeDetail, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return uuid.Nil, nil, domain.ErrUserNotFound
	}
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return uuid.Nil, nil, err
	}
	if me.Status != domain.EmployeeStatusActive {
		return uuid.Nil, nil, domain.ErrEmployeeInactive
	}
	return companyID, me, nil
}

func (u *LeaveUsecase) loadCalendarContext(
	ctx context.Context,
	companyID uuid.UUID,
	start, end time.Time,
) (int, []time.Time, error) {
	workDays, err := u.repo.GetCompanyWorkDaysPerWeek(ctx, companyID)
	if err != nil {
		return 0, nil, err
	}
	holidays, err := u.repo.ListHolidayDatesInRange(
		ctx,
		companyID,
		domain.FormatLeaveDate(start),
		domain.FormatLeaveDate(end),
	)
	if err != nil {
		return 0, nil, err
	}
	return workDays, holidays, nil
}

func (u *LeaveUsecase) nowWIB() time.Time {
	return time.Now().In(u.wibLoc)
}

func (u *LeaveUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}

func parseLeaveDateRange(startRaw, endRaw string) (time.Time, time.Time, map[string]string) {
	fields := make(map[string]string)
	startRaw = strings.TrimSpace(startRaw)
	endRaw = strings.TrimSpace(endRaw)

	var start, end time.Time
	if startRaw == "" {
		fields["start_date"] = "required"
	} else {
		parsed, err := domain.ParseLeaveDate(startRaw)
		if err != nil {
			fields["start_date"] = "must be YYYY-MM-DD"
		} else {
			start = parsed
		}
	}

	if endRaw == "" {
		fields["end_date"] = "required"
	} else {
		parsed, err := domain.ParseLeaveDate(endRaw)
		if err != nil {
			fields["end_date"] = "must be YYYY-MM-DD"
		} else {
			end = parsed
		}
	}

	if len(fields) == 0 && end.Before(start) {
		fields["end_date"] = "must be on or after start_date"
	}
	return start, end, fields
}

func mapWorkingDaysError(err error) error {
	switch {
	case errors.Is(err, domain.ErrLeaveInvalidDateRange):
		return validationErr(map[string]string{"end_date": "must be on or after start_date"})
	case errors.Is(err, domain.ErrLeaveInvalidWorkDaysWeek):
		return validationErr(map[string]string{"work_days_per_week": "must be 5 or 6"})
	case errors.Is(err, domain.ErrLeaveZeroWorkingDays):
		return validationErr(map[string]string{
			"date_range": "selected range has no effective working days after weekends and holidays",
		})
	default:
		return err
	}
}

func documentExtFromContentType(contentType string) string {
	switch strings.ToLower(strings.Split(contentType, ";")[0]) {
	case "application/pdf":
		return "pdf"
	case "image/jpeg":
		return "jpg"
	case "image/png":
		return "png"
	case "image/webp":
		return "webp"
	default:
		return "bin"
	}
}
