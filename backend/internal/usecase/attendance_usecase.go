package usecase

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	attendanceTimezone = "Asia/Jakarta"
	maxScheduleBatch   = 500
)

type AttendanceUsecase struct {
	repo         domain.AttendanceRepository
	employeeRepo domain.EmployeeRepository
	storage      domain.StorageService
	audit        domain.AuditService
	notifier     domain.NotificationService
	wibLoc       *time.Location
}

var _ domain.AttendanceUsecase = (*AttendanceUsecase)(nil)

func NewAttendanceUsecase(
	repo domain.AttendanceRepository,
	employeeRepo domain.EmployeeRepository,
	storage domain.StorageService,
	audit domain.AuditService,
	notifier domain.NotificationService,
) *AttendanceUsecase {
	loc, err := time.LoadLocation(attendanceTimezone)
	if err != nil {
		// fallback to fixed UTC+7 if tzdata is unavailable in constrained environments
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &AttendanceUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		storage:      storage,
		audit:        audit,
		notifier:     notifier,
		wibLoc:       loc,
	}
}

func (u *AttendanceUsecase) GetTodayAttendance(ctx context.Context) (*domain.TodayAttendanceResponse, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	todayDate := u.nowWIB().Format("2006-01-02")
	empCtx, err := u.repo.GetEmployeeAttendanceContext(ctx, companyID, claims.UserID, todayDate)
	if err != nil {
		return nil, err
	}

	att, err := u.repo.GetAttendanceByEmployeeDate(ctx, companyID, empCtx.EmployeeID, todayDate)
	if err != nil {
		if !errors.Is(err, domain.ErrAttendanceNotFound) {
			return nil, err
		}
		att = nil
	} else {
		u.resolveAttendancePhotoURLs(ctx, att)
	}

	return &domain.TodayAttendanceResponse{
		Attendance:          att,
		Branch:              empCtx.Branch,
		Shift:               empCtx.Shift,
		SimilarityThreshold: empCtx.SimilarityThreshold,
		HasFaceEnrolled:     empCtx.HasFaceEnrolled,
		IsDayOff:            empCtx.IsDayOff,
	}, nil
}

func (u *AttendanceUsecase) ClockIn(ctx context.Context, input domain.ClockAttendanceInput) (*domain.Attendance, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	notes, err := validateClockInput(input)
	if err != nil {
		return nil, err
	}

	nowWIB := u.nowWIB()
	todayDate := nowWIB.Format("2006-01-02")

	empCtx, err := u.repo.GetEmployeeAttendanceContext(ctx, companyID, claims.UserID, todayDate)
	if err != nil {
		return nil, err
	}
	if empCtx.EmployeeStatus != domain.EmployeeStatusActive {
		return nil, domain.ErrEmployeeInactive
	}
	if empCtx.IsDayOff {
		return nil, domain.ErrDayOffScheduled
	}

	existing, err := u.repo.GetAttendanceByEmployeeDate(ctx, companyID, empCtx.EmployeeID, todayDate)
	if err == nil && existing != nil {
		return nil, domain.ErrAlreadyClockedIn
	}
	if err != nil && !errors.Is(err, domain.ErrAttendanceNotFound) {
		return nil, err
	}

	if !empCtx.HasFaceEnrolled || len(empCtx.FaceEmbedding) == 0 {
		return nil, domain.ErrFaceNotEnrolled
	}

	distance := domain.HaversineDistanceMeters(input.Latitude, input.Longitude, empCtx.Branch.Latitude, empCtx.Branch.Longitude)
	if distance > float64(empCtx.Branch.RadiusMeters) {
		return nil, &domain.GeofenceOutOfRangeError{
			DistanceMeters:      distance,
			AllowedRadiusMeters: empCtx.Branch.RadiusMeters,
		}
	}

	similarity, err := domain.CosineSimilarity(empCtx.FaceEmbedding, input.Embedding)
	if err != nil {
		return nil, validationErr(map[string]string{"face_embedding": err.Error()})
	}
	if similarity < empCtx.SimilarityThreshold {
		return nil, &domain.FaceMismatchError{
			Score:     similarity,
			Threshold: empCtx.SimilarityThreshold,
		}
	}

	ext := imageExtFromContentType(input.ContentType)
	key := u.storage.BuildObjectKey(companyID, domain.FolderAttendanceSelfie, ext)
	uploadedKey, err := u.storage.Upload(ctx, key, input.FileContent, input.ContentType, input.FileSize)
	if err != nil {
		return nil, fmt.Errorf("upload clock-in selfie: %w", err)
	}

	status := u.evaluateClockInStatus(nowWIB, todayDate, empCtx.Shift)
	lat := input.Latitude
	lng := input.Longitude
	simRounded := math.Round(similarity*10000) / 10000

	created, err := u.repo.CreateClockIn(ctx, &domain.Attendance{
		CompanyID:        companyID,
		EmployeeID:       empCtx.EmployeeID,
		AttendanceDate:   todayDate,
		ClockIn:          &nowWIB,
		ClockInLatitude:  &lat,
		ClockInLongitude: &lng,
		ClockInPhotoURL:  &uploadedKey,
		SimilarityScore:  &simRounded,
		Status:           status,
		Notes:            notes,
	})
	if err != nil {
		_ = u.storage.Delete(ctx, uploadedKey)
		return nil, err
	}

	u.recordAudit(ctx, "CLOCK_IN", "attendances", created.ID, map[string]any{
		"employee_id":      empCtx.EmployeeID.String(),
		"attendance_date":  todayDate,
		"status":           status,
		"distance_meters":  math.Round(distance*10) / 10,
		"similarity_score": simRounded,
	})

	u.resolveAttendancePhotoURLs(ctx, created)
	return created, nil
}

func (u *AttendanceUsecase) ClockOut(ctx context.Context, input domain.ClockAttendanceInput) (*domain.Attendance, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if u.storage == nil {
		return nil, domain.ErrStorageUnavailable
	}

	notes, err := validateClockInput(input)
	if err != nil {
		return nil, err
	}

	nowWIB := u.nowWIB()
	todayDate := nowWIB.Format("2006-01-02")

	empCtx, err := u.repo.GetEmployeeAttendanceContext(ctx, companyID, claims.UserID, todayDate)
	if err != nil {
		return nil, err
	}
	if empCtx.EmployeeStatus != domain.EmployeeStatusActive {
		return nil, domain.ErrEmployeeInactive
	}
	if empCtx.IsDayOff {
		return nil, domain.ErrDayOffScheduled
	}

	existing, err := u.repo.GetAttendanceByEmployeeDate(ctx, companyID, empCtx.EmployeeID, todayDate)
	if err != nil {
		if errors.Is(err, domain.ErrAttendanceNotFound) {
			return nil, domain.ErrNotClockedInToday
		}
		return nil, err
	}
	if existing.ClockIn == nil {
		return nil, domain.ErrNotClockedInToday
	}
	if existing.ClockOut != nil {
		return nil, domain.ErrAlreadyClockedOut
	}

	if !empCtx.HasFaceEnrolled || len(empCtx.FaceEmbedding) == 0 {
		return nil, domain.ErrFaceNotEnrolled
	}

	distance := domain.HaversineDistanceMeters(input.Latitude, input.Longitude, empCtx.Branch.Latitude, empCtx.Branch.Longitude)
	if distance > float64(empCtx.Branch.RadiusMeters) {
		return nil, &domain.GeofenceOutOfRangeError{
			DistanceMeters:      distance,
			AllowedRadiusMeters: empCtx.Branch.RadiusMeters,
		}
	}

	similarity, err := domain.CosineSimilarity(empCtx.FaceEmbedding, input.Embedding)
	if err != nil {
		return nil, validationErr(map[string]string{"face_embedding": err.Error()})
	}
	if similarity < empCtx.SimilarityThreshold {
		return nil, &domain.FaceMismatchError{
			Score:     similarity,
			Threshold: empCtx.SimilarityThreshold,
		}
	}

	ext := imageExtFromContentType(input.ContentType)
	key := u.storage.BuildObjectKey(companyID, domain.FolderAttendanceSelfie, ext)
	uploadedKey, err := u.storage.Upload(ctx, key, input.FileContent, input.ContentType, input.FileSize)
	if err != nil {
		return nil, fmt.Errorf("upload clock-out selfie: %w", err)
	}

	updated, err := u.repo.UpdateClockOut(ctx, companyID, existing.ID, domain.ClockOutUpdate{
		ClockOutTime: nowWIB,
		Latitude:     input.Latitude,
		Longitude:    input.Longitude,
		PhotoURL:     uploadedKey,
		Notes:        notes,
	})
	if err != nil {
		_ = u.storage.Delete(ctx, uploadedKey)
		return nil, err
	}

	u.recordAudit(ctx, "CLOCK_OUT", "attendances", updated.ID, map[string]any{
		"employee_id":      empCtx.EmployeeID.String(),
		"attendance_date":  todayDate,
		"distance_meters":  math.Round(distance*10) / 10,
		"similarity_score": math.Round(similarity*10000) / 10000,
	})

	u.resolveAttendancePhotoURLs(ctx, updated)
	return updated, nil
}

func (u *AttendanceUsecase) ListMyHistory(ctx context.Context, filter domain.AttendanceListFilter) (*domain.AttendanceListResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	normalized, err := normalizeAttendanceFilter(filter)
	if err != nil {
		return nil, err
	}
	normalized.EmployeeID = &me.ID
	normalized.ManagerEmployeeID = nil

	items, total, err := u.repo.ListAttendances(ctx, companyID, normalized)
	if err != nil {
		return nil, err
	}
	u.resolveAttendanceListPhotoURLs(ctx, items)

	return &domain.AttendanceListResult{
		Items:  items,
		Total:  total,
		Limit:  normalized.Limit,
		Offset: normalized.Offset,
	}, nil
}

func (u *AttendanceUsecase) ListAttendances(ctx context.Context, filter domain.AttendanceListFilter) (*domain.AttendanceListResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	normalized, err := normalizeAttendanceFilter(filter)
	if err != nil {
		return nil, err
	}

	if claims.Role != domain.RoleHC {
		me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
		if err != nil {
			if errors.Is(err, domain.ErrEmployeeNotFound) {
				return nil, domain.ErrCompanyAccessDenied
			}
			return nil, err
		}
		if !me.IsManager {
			return nil, domain.ErrCompanyAccessDenied
		}
		normalized.ManagerEmployeeID = &me.ID
	} else {
		normalized.ManagerEmployeeID = nil
	}

	items, total, err := u.repo.ListAttendances(ctx, companyID, normalized)
	if err != nil {
		return nil, err
	}
	u.resolveAttendanceListPhotoURLs(ctx, items)

	return &domain.AttendanceListResult{
		Items:  items,
		Total:  total,
		Limit:  normalized.Limit,
		Offset: normalized.Offset,
	}, nil
}

func (u *AttendanceUsecase) CreateCorrection(ctx context.Context, input domain.CreateCorrectionInput) (*domain.AttendanceCorrection, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	if input.AttendanceID == uuid.Nil {
		fields["attendance_id"] = "required"
	}
	if input.ProposedClockIn == nil && input.ProposedClockOut == nil {
		fields["proposed_clock_in"] = "at least one of proposed_clock_in or proposed_clock_out is required"
		fields["proposed_clock_out"] = "at least one of proposed_clock_in or proposed_clock_out is required"
	}
	if input.ProposedClockIn != nil && input.ProposedClockOut != nil && !input.ProposedClockOut.After(*input.ProposedClockIn) {
		fields["proposed_clock_out"] = "must be after proposed_clock_in"
	}

	reason := strings.TrimSpace(input.Reason)
	if reason == "" {
		fields["reason"] = "required"
	} else if utf8.RuneCountInString(reason) > 1000 {
		fields["reason"] = "must be at most 1000 characters"
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	att, err := u.repo.GetAttendanceByID(ctx, companyID, input.AttendanceID)
	if err != nil {
		return nil, err
	}
	if att.EmployeeID != me.ID {
		return nil, domain.ErrCorrectionOwnerMismatch
	}

	var proposedInWIB, proposedOutWIB *time.Time
	if input.ProposedClockIn != nil {
		inWIB := input.ProposedClockIn.In(u.wibLoc)
		proposedInWIB = &inWIB
		if inWIB.Format("2006-01-02") != att.AttendanceDate {
			return nil, validationErr(map[string]string{
				"proposed_clock_in": fmt.Sprintf("must match attendance date (%s WIB)", att.AttendanceDate),
			})
		}
	}
	if input.ProposedClockOut != nil {
		outWIB := input.ProposedClockOut.In(u.wibLoc)
		proposedOutWIB = &outWIB
	}

	// effective span after approve must stay chronological and within 24h
	effectiveIn := proposedInWIB
	if effectiveIn == nil {
		effectiveIn = att.ClockIn
	}
	effectiveOut := proposedOutWIB
	if effectiveOut == nil {
		effectiveOut = att.ClockOut
	}
	if effectiveIn != nil && effectiveOut != nil {
		inWIB := effectiveIn.In(u.wibLoc)
		outWIB := effectiveOut.In(u.wibLoc)
		if !outWIB.After(inWIB) {
			if proposedOutWIB != nil {
				return nil, validationErr(map[string]string{
					"proposed_clock_out": "must be after clock-in",
				})
			}
			return nil, validationErr(map[string]string{
				"proposed_clock_in": "must be before clock-out",
			})
		}
		if outWIB.Sub(inWIB) > 24*time.Hour {
			if proposedOutWIB != nil {
				return nil, validationErr(map[string]string{
					"proposed_clock_out": "cannot be more than 24 hours after clock-in",
				})
			}
			return nil, validationErr(map[string]string{
				"proposed_clock_in": "cannot leave more than 24 hours before clock-out",
			})
		}
	}

	created, err := u.repo.CreateCorrection(ctx, companyID, &domain.AttendanceCorrection{
		CompanyID:        companyID,
		AttendanceID:     att.ID,
		EmployeeID:       me.ID,
		ProposedClockIn:  proposedInWIB,
		ProposedClockOut: proposedOutWIB,
		Reason:           reason,
		Status:           domain.CorrectionStatusPending,
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CREATE_ATTENDANCE_CORRECTION", "attendance_corrections", created.ID, map[string]any{
		"attendance_id": att.ID.String(),
		"employee_id":   me.ID.String(),
	})

	applicantName := strings.TrimSpace(me.FullName)
	if applicantName == "" {
		applicantName = "An employee"
	}
	notifySupervisorOrHC(
		ctx,
		u.notifier,
		u.employeeRepo,
		companyID,
		me,
		"New Attendance Correction",
		fmt.Sprintf("%s requested an attendance correction for %s.", applicantName, att.AttendanceDate),
		domain.NotificationTypeCorrectionSubmitted,
		"/attendance/manage",
	)
	return created, nil
}

func (u *AttendanceUsecase) ListCorrections(ctx context.Context, filter domain.CorrectionListFilter) (*domain.CorrectionListResult, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	fields := make(map[string]string)
	status := strings.ToUpper(strings.TrimSpace(filter.Status))
	if status != "" {
		switch status {
		case domain.CorrectionStatusPending, domain.CorrectionStatusApproved, domain.CorrectionStatusRejected:
		default:
			fields["status"] = "must be PENDING, APPROVED, or REJECTED"
		}
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	limit := filter.Limit
	if limit <= 0 {
		limit = defaultListLimit
	} else if limit > maxListLimit {
		limit = maxListLimit
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	normalized := domain.CorrectionListFilter{
		EmployeeID: filter.EmployeeID,
		Status:     status,
		Limit:      limit,
		Offset:     offset,
	}

	if claims.Role != domain.RoleHC {
		me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
		if err != nil {
			if errors.Is(err, domain.ErrEmployeeNotFound) {
				return &domain.CorrectionListResult{
					Items:  []domain.AttendanceCorrection{},
					Total:  0,
					Limit:  limit,
					Offset: offset,
				}, nil
			}
			return nil, err
		}

		if me.IsManager {
			if normalized.EmployeeID != nil && *normalized.EmployeeID == me.ID {
				normalized.ManagerEmployeeID = nil
			} else {
				normalized.ManagerEmployeeID = &me.ID
			}
		} else {
			normalized.EmployeeID = &me.ID
			normalized.ManagerEmployeeID = nil
		}
	}

	items, total, err := u.repo.ListCorrections(ctx, companyID, normalized)
	if err != nil {
		return nil, err
	}

	return &domain.CorrectionListResult{
		Items:  items,
		Total:  total,
		Limit:  limit,
		Offset: offset,
	}, nil
}

func (u *AttendanceUsecase) ReviewCorrection(
	ctx context.Context,
	correctionID uuid.UUID,
	input domain.ReviewCorrectionInput,
) (*domain.AttendanceCorrection, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}
	if correctionID == uuid.Nil {
		return nil, domain.ErrCorrectionNotFound
	}

	nextStatus := strings.ToUpper(strings.TrimSpace(input.Status))
	if nextStatus != domain.CorrectionStatusApproved && nextStatus != domain.CorrectionStatusRejected {
		return nil, validationErr(map[string]string{
			"status": "must be APPROVED or REJECTED",
		})
	}

	// input validation runs before state checks so errors stay deterministic
	reviewNote, noteFields := normalizeReviewNote(nextStatus == domain.CorrectionStatusRejected, input.ReviewNote)
	if noteFields != nil {
		return nil, validationErr(noteFields)
	}

	corr, err := u.repo.GetCorrectionByID(ctx, companyID, correctionID)
	if err != nil {
		return nil, err
	}
	if corr.Status != domain.CorrectionStatusPending {
		return nil, domain.ErrCorrectionAlreadyReviewed
	}

	var reviewerEmployeeID *uuid.UUID
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err == nil && me != nil {
		if corr.EmployeeID == me.ID {
			return nil, domain.ErrCorrectionSelfReview
		}
		reviewerEmployeeID = &me.ID
	} else if err != nil && !errors.Is(err, domain.ErrEmployeeNotFound) {
		return nil, err
	}

	isDirectManager := me != nil && corr.EmployeeReportsToID != nil && *corr.EmployeeReportsToID == me.ID
	if claims.Role != domain.RoleHC && !isDirectManager {
		return nil, domain.ErrCorrectionNotAllowed
	}

	// re-evaluate PRESENT/LATE only when the approved correction supplies a new clock-in
	var evaluatedAttendanceStatus string
	if nextStatus == domain.CorrectionStatusApproved &&
		corr.ProposedClockIn != nil &&
		(corr.AttendanceStatus == domain.AttendanceStatusAlpha || corr.AttendanceStatus == domain.AttendanceStatusLate) {
		shift, err := u.repo.GetEffectiveShiftForEmployeeDate(ctx, companyID, corr.EmployeeID, corr.AttendanceDate)
		if err != nil {
			return nil, err
		}
		evaluatedAttendanceStatus = u.evaluateClockInStatus(*corr.ProposedClockIn, corr.AttendanceDate, *shift)
	}

	reviewed, err := u.repo.ApproveOrRejectCorrectionTx(
		ctx,
		companyID,
		correctionID,
		reviewerEmployeeID,
		nextStatus,
		evaluatedAttendanceStatus,
		reviewNote,
	)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "REVIEW_ATTENDANCE_CORRECTION", "attendance_corrections", reviewed.ID, map[string]any{
		"status":                     reviewed.Status,
		"review_note":                reviewed.ReviewNote,
		"attendance_id":              reviewed.AttendanceID.String(),
		"evaluated_attendance_state": evaluatedAttendanceStatus,
	})

	statusTitle := "Rejected"
	statusWord := "rejected"
	if reviewed.Status == domain.CorrectionStatusApproved {
		statusTitle = "Approved"
		statusWord = "approved"
	}
	attDate := strings.TrimSpace(reviewed.AttendanceDate)
	if attDate == "" {
		attDate = corr.AttendanceDate
	}
	notifyEmployeeByID(
		ctx,
		u.notifier,
		u.employeeRepo,
		companyID,
		reviewed.EmployeeID,
		"Attendance Correction "+statusTitle,
		fmt.Sprintf("Your attendance correction for %s has been %s.%s", attDate, statusWord, reviewNoteForNotification(reviewed.ReviewNote)),
		domain.NotificationTypeCorrectionReviewed,
		"/attendance",
	)
	return reviewed, nil
}

func (u *AttendanceUsecase) ListSchedules(ctx context.Context, filter domain.ScheduleFilter) ([]domain.EmployeeSchedule, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok || claims.UserID == uuid.Nil {
		return nil, domain.ErrUserNotFound
	}

	fields := make(map[string]string)
	startDate := validateOptionalDate(filter.StartDate, "start_date", fields)
	endDate := validateOptionalDate(filter.EndDate, "end_date", fields)
	if startDate != "" && endDate != "" && endDate < startDate {
		fields["end_date"] = "must be on or after start_date"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	empID := filter.EmployeeID
	if claims.Role == domain.RoleEmployee {
		me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
		if err != nil {
			return nil, err
		}
		empID = &me.ID
	}

	return u.repo.ListSchedules(ctx, companyID, domain.ScheduleFilter{
		EmployeeID: empID,
		StartDate:  startDate,
		EndDate:    endDate,
	})
}

func (u *AttendanceUsecase) UpsertSchedules(
	ctx context.Context,
	items []domain.UpsertScheduleItemInput,
) ([]domain.EmployeeSchedule, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	if len(items) == 0 {
		fields["items"] = "must contain at least one schedule item"
	} else if len(items) > maxScheduleBatch {
		fields["items"] = fmt.Sprintf("must contain at most %d items per batch", maxScheduleBatch)
	}

	cleaned := make([]domain.UpsertScheduleItemInput, 0, len(items))
	for i, item := range items {
		if item.EmployeeID == uuid.Nil {
			fields[fmt.Sprintf("items[%d].employee_id", i)] = "required"
		}
		if item.ShiftID == uuid.Nil {
			fields[fmt.Sprintf("items[%d].shift_id", i)] = "required"
		}
		dateStr := strings.TrimSpace(item.ScheduleDate)
		if dateStr == "" {
			fields[fmt.Sprintf("items[%d].schedule_date", i)] = "required"
		} else if len(dateStr) != 10 {
			fields[fmt.Sprintf("items[%d].schedule_date", i)] = "must use YYYY-MM-DD format"
		} else if _, err := time.Parse("2006-01-02", dateStr); err != nil {
			fields[fmt.Sprintf("items[%d].schedule_date", i)] = "must use YYYY-MM-DD format"
		}
		cleaned = append(cleaned, domain.UpsertScheduleItemInput{
			EmployeeID:   item.EmployeeID,
			ShiftID:      item.ShiftID,
			ScheduleDate: dateStr,
			IsDayOff:     item.IsDayOff,
		})
	}

	if len(items) > 0 && len(items) <= maxScheduleBatch {
		relFields, err := u.repo.ValidateScheduleRelations(ctx, companyID, cleaned)
		if err != nil {
			return nil, err
		}
		for k, v := range relFields {
			if _, exists := fields[k]; !exists {
				fields[k] = v
			}
		}
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	saved, err := u.repo.UpsertSchedulesBatch(ctx, companyID, cleaned)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "UPSERT_ATTENDANCE_SCHEDULES", "employee_schedules", companyID, map[string]any{
		"count": len(saved),
	})
	return saved, nil
}

func (u *AttendanceUsecase) nowWIB() time.Time {
	return time.Now().In(u.wibLoc)
}

func (u *AttendanceUsecase) evaluateClockInStatus(clockIn time.Time, dateStr string, shift domain.TodayShiftInfo) string {
	shiftStart, err := time.ParseInLocation("2006-01-02 15:04", dateStr+" "+shift.StartTime, u.wibLoc)
	if err != nil {
		return domain.AttendanceStatusPresent
	}
	deadline := shiftStart.Add(time.Duration(shift.LateToleranceMinutes) * time.Minute)
	if clockIn.In(u.wibLoc).After(deadline) {
		return domain.AttendanceStatusLate
	}
	return domain.AttendanceStatusPresent
}

func (u *AttendanceUsecase) resolveAttendancePhotoURLs(ctx context.Context, att *domain.Attendance) {
	if att == nil || u.storage == nil {
		return
	}
	if att.ClockInPhotoURL != nil && *att.ClockInPhotoURL != "" {
		if presigned, err := u.storage.GetPresignedURL(ctx, *att.ClockInPhotoURL, presignedPhotoTTL); err == nil && presigned != "" {
			att.ClockInPhotoURL = &presigned
		}
	}
	if att.ClockOutPhotoURL != nil && *att.ClockOutPhotoURL != "" {
		if presigned, err := u.storage.GetPresignedURL(ctx, *att.ClockOutPhotoURL, presignedPhotoTTL); err == nil && presigned != "" {
			att.ClockOutPhotoURL = &presigned
		}
	}
}

func (u *AttendanceUsecase) resolveAttendanceListPhotoURLs(ctx context.Context, items []domain.Attendance) {
	if u.storage == nil {
		return
	}
	for i := range items {
		u.resolveAttendancePhotoURLs(ctx, &items[i])
	}
}

func (u *AttendanceUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}

func validateClockInput(input domain.ClockAttendanceInput) (*string, error) {
	fields := make(map[string]string)

	if math.IsNaN(input.Latitude) || math.IsInf(input.Latitude, 0) || input.Latitude < -90 || input.Latitude > 90 {
		fields["lat"] = "must be a valid latitude between -90 and 90"
	}
	if math.IsNaN(input.Longitude) || math.IsInf(input.Longitude, 0) || input.Longitude < -180 || input.Longitude > 180 {
		fields["lng"] = "must be a valid longitude between -180 and 180"
	}
	if err := domain.ValidateFaceEmbedding(input.Embedding); err != nil {
		fields["face_embedding"] = err.Error()
	}
	if input.FileContent == nil || input.FileSize <= 0 {
		fields["photo"] = "photo file is required"
	} else if err := domain.ValidateFileUpload(input.ContentType, input.FileSize, domain.AllowedImageTypes, domain.MaxFacePhotoBytes); err != nil {
		fields["photo"] = err.Error()
	}

	notes := validateOptionalString(input.Notes, "notes", 500, fields)

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}
	return notes, nil
}

func normalizeAttendanceFilter(filter domain.AttendanceListFilter) (domain.AttendanceListFilter, error) {
	fields := make(map[string]string)

	startDate := validateOptionalDate(filter.StartDate, "start_date", fields)
	endDate := validateOptionalDate(filter.EndDate, "end_date", fields)
	if startDate != "" && endDate != "" && endDate < startDate {
		fields["end_date"] = "must be on or after start_date"
	}

	status := strings.ToUpper(strings.TrimSpace(filter.Status))
	if status != "" {
		switch status {
		case domain.AttendanceStatusPresent,
			domain.AttendanceStatusLate,
			domain.AttendanceStatusAlpha,
			domain.AttendanceStatusLeave,
			domain.AttendanceStatusSick:
		default:
			fields["status"] = "must be PRESENT, LATE, ALPHA, LEAVE, or SICK"
		}
	}

	if len(fields) > 0 {
		return domain.AttendanceListFilter{}, validationErr(fields)
	}

	limit := filter.Limit
	if limit <= 0 {
		limit = defaultListLimit
	} else if limit > maxListLimit {
		limit = maxListLimit
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	return domain.AttendanceListFilter{
		EmployeeID:        filter.EmployeeID,
		ManagerEmployeeID: filter.ManagerEmployeeID,
		StartDate:         startDate,
		EndDate:           endDate,
		Status:            status,
		Limit:             limit,
		Offset:            offset,
	}, nil
}

func validateOptionalDate(raw, field string, fields map[string]string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if len(trimmed) != 10 {
		fields[field] = "must use YYYY-MM-DD format"
		return ""
	}
	if _, err := time.Parse("2006-01-02", trimmed); err != nil {
		fields[field] = "must use YYYY-MM-DD format"
		return ""
	}
	return trimmed
}
