package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type AttendanceHandler struct {
	attendanceUsecase domain.AttendanceUsecase
}

func NewAttendanceHandler(attendanceUsecase domain.AttendanceUsecase) *AttendanceHandler {
	return &AttendanceHandler{attendanceUsecase: attendanceUsecase}
}

type createCorrectionRequest struct {
	AttendanceID     string `json:"attendance_id"`
	ProposedClockIn  string `json:"proposed_clock_in"`
	ProposedClockOut string `json:"proposed_clock_out"`
	Reason           string `json:"reason"`
}

type reviewCorrectionRequest struct {
	Status     string  `json:"status"`
	ReviewNote *string `json:"review_note"`
}

type upsertScheduleItemRequest struct {
	EmployeeID   string `json:"employee_id"`
	ShiftID      string `json:"shift_id"`
	ScheduleDate string `json:"schedule_date"`
	IsDayOff     bool   `json:"is_day_off"`
}

type upsertSchedulesRequest struct {
	Items []upsertScheduleItemRequest `json:"items"`
}

func (h *AttendanceHandler) GetToday(w http.ResponseWriter, r *http.Request) {
	res, err := h.attendanceUsecase.GetTodayAttendance(r.Context())
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Today attendance fetched", res)
}

func (h *AttendanceHandler) ClockIn(w http.ResponseWriter, r *http.Request) {
	input, cleanup, ok := parseClockAttendanceMultipart(w, r)
	if !ok {
		return
	}
	defer cleanup()

	att, err := h.attendanceUsecase.ClockIn(r.Context(), input)
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Clock-in recorded successfully", att)
}

func (h *AttendanceHandler) ClockOut(w http.ResponseWriter, r *http.Request) {
	input, cleanup, ok := parseClockAttendanceMultipart(w, r)
	if !ok {
		return
	}
	defer cleanup()

	att, err := h.attendanceUsecase.ClockOut(r.Context(), input)
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Clock-out recorded successfully", att)
}

func (h *AttendanceHandler) ListMyHistory(w http.ResponseWriter, r *http.Request) {
	filter, ok := parseAttendanceListFilter(w, r, false)
	if !ok {
		return
	}

	res, err := h.attendanceUsecase.ListMyHistory(r.Context(), filter)
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Attendance history fetched", res)
}

func (h *AttendanceHandler) ListAttendances(w http.ResponseWriter, r *http.Request) {
	filter, ok := parseAttendanceListFilter(w, r, true)
	if !ok {
		return
	}

	res, err := h.attendanceUsecase.ListAttendances(r.Context(), filter)
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Attendances fetched", res)
}

func (h *AttendanceHandler) CreateCorrection(w http.ResponseWriter, r *http.Request) {
	var req createCorrectionRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)
	attendanceID := parseUUIDFieldIntoMap(req.AttendanceID, "attendance_id", true, fields)

	// omit / null / "" means that clock side is not requested
	var clockIn, clockOut *time.Time
	rawIn := strings.TrimSpace(req.ProposedClockIn)
	rawOut := strings.TrimSpace(req.ProposedClockOut)

	if rawIn != "" {
		parsed, err := time.Parse(time.RFC3339, rawIn)
		if err != nil {
			fields["proposed_clock_in"] = "must be a valid RFC3339 timestamp"
		} else {
			clockIn = &parsed
		}
	}
	if rawOut != "" {
		parsed, err := time.Parse(time.RFC3339, rawOut)
		if err != nil {
			fields["proposed_clock_out"] = "must be a valid RFC3339 timestamp"
		} else {
			clockOut = &parsed
		}
	}

	if clockIn == nil && clockOut == nil && fields["proposed_clock_in"] == "" && fields["proposed_clock_out"] == "" {
		fields["proposed_clock_in"] = "at least one of proposed_clock_in or proposed_clock_out is required"
		fields["proposed_clock_out"] = "at least one of proposed_clock_in or proposed_clock_out is required"
	}
	if clockIn != nil && clockOut != nil && !clockOut.After(*clockIn) {
		fields["proposed_clock_out"] = "must be after proposed_clock_in"
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	created, err := h.attendanceUsecase.CreateCorrection(r.Context(), domain.CreateCorrectionInput{
		AttendanceID:     attendanceID,
		ProposedClockIn:  clockIn,
		ProposedClockOut: clockOut,
		Reason:           req.Reason,
	})
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Attendance correction submitted", created)
}

func (h *AttendanceHandler) ListCorrections(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	fields := make(map[string]string)

	filter := domain.CorrectionListFilter{
		Status: strings.TrimSpace(q.Get("status")),
		Limit:  20,
		Offset: 0,
	}

	if rawEmpID := strings.TrimSpace(q.Get("employee_id")); rawEmpID != "" {
		parsed, err := uuid.Parse(rawEmpID)
		if err != nil || parsed == uuid.Nil {
			fields["employee_id"] = "must be a valid UUID"
		} else {
			filter.EmployeeID = &parsed
		}
	}

	if rawLimit := strings.TrimSpace(q.Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			fields["limit"] = "must be a positive integer"
		} else {
			filter.Limit = parsed
		}
	}

	if rawOffset := strings.TrimSpace(q.Get("offset")); rawOffset != "" {
		parsed, err := strconv.Atoi(rawOffset)
		if err != nil || parsed < 0 {
			fields["offset"] = "must be a non-negative integer"
		} else {
			filter.Offset = parsed
		}
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	res, err := h.attendanceUsecase.ListCorrections(r.Context(), filter)
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Attendance corrections fetched", res)
}

func (h *AttendanceHandler) ReviewCorrection(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	var req reviewCorrectionRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	reviewed, err := h.attendanceUsecase.ReviewCorrection(r.Context(), id, domain.ReviewCorrectionInput{
		Status:     req.Status,
		ReviewNote: req.ReviewNote,
	})
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Attendance correction reviewed", reviewed)
}

func (h *AttendanceHandler) ListSchedules(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	fields := make(map[string]string)

	filter := domain.ScheduleFilter{
		StartDate: strings.TrimSpace(q.Get("start_date")),
		EndDate:   strings.TrimSpace(q.Get("end_date")),
	}

	if rawEmpID := strings.TrimSpace(q.Get("employee_id")); rawEmpID != "" {
		parsed, err := uuid.Parse(rawEmpID)
		if err != nil || parsed == uuid.Nil {
			fields["employee_id"] = "must be a valid UUID"
		} else {
			filter.EmployeeID = &parsed
		}
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	items, err := h.attendanceUsecase.ListSchedules(r.Context(), filter)
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Schedules fetched", items)
}

func (h *AttendanceHandler) UpsertSchedules(w http.ResponseWriter, r *http.Request) {
	var req upsertSchedulesRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	fields := make(map[string]string)
	items := make([]domain.UpsertScheduleItemInput, 0, len(req.Items))
	for i, raw := range req.Items {
		empID := parseUUIDFieldIntoMap(raw.EmployeeID, fmt.Sprintf("items[%d].employee_id", i), true, fields)
		shiftID := parseUUIDFieldIntoMap(raw.ShiftID, fmt.Sprintf("items[%d].shift_id", i), true, fields)
		items = append(items, domain.UpsertScheduleItemInput{
			EmployeeID:   empID,
			ShiftID:      shiftID,
			ScheduleDate: raw.ScheduleDate,
			IsDayOff:     raw.IsDayOff,
		})
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	saved, err := h.attendanceUsecase.UpsertSchedules(r.Context(), items)
	if err != nil {
		h.handleAttendanceError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Schedules updated successfully", saved)
}

func (h *AttendanceHandler) handleAttendanceError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	var geoErr *domain.GeofenceOutOfRangeError
	var faceErr *domain.FaceMismatchError

	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.As(err, &geoErr):
		response.Error(w, http.StatusBadRequest, geoErr.Error(), &response.ErrorDetail{
			Code:    "OUT_OF_GEOFENCE",
			Details: fmt.Sprintf("distance_meters=%.1f allowed_radius_meters=%d", geoErr.DistanceMeters, geoErr.AllowedRadiusMeters),
		})
	case errors.As(err, &faceErr):
		response.Error(w, http.StatusBadRequest, faceErr.Error(), &response.ErrorDetail{
			Code:    "FACE_MISMATCH",
			Details: fmt.Sprintf("similarity_score=%.4f threshold=%.2f", faceErr.Score, faceErr.Threshold),
		})
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
	case errors.Is(err, domain.ErrCompanyAccessDenied), errors.Is(err, domain.ErrCorrectionNotAllowed):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_ROLE",
		})
	case errors.Is(err, domain.ErrCorrectionSelfReview):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "SELF_REVIEW_FORBIDDEN",
		})
	case errors.Is(err, domain.ErrCorrectionOwnerMismatch):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_ATTENDANCE_ACCESS",
		})
	case errors.Is(err, domain.ErrEmployeeInactive):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "EMPLOYEE_INACTIVE",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "User not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrAttendanceNotFound):
		response.Error(w, http.StatusNotFound, "Attendance record not found", &response.ErrorDetail{
			Code: "ATTENDANCE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrCorrectionNotFound):
		response.Error(w, http.StatusNotFound, "Attendance correction not found", &response.ErrorDetail{
			Code: "CORRECTION_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrAlreadyClockedIn):
		response.Error(w, http.StatusConflict, "Employee has already clocked in today", &response.ErrorDetail{
			Code: "ALREADY_CLOCKED_IN",
		})
	case errors.Is(err, domain.ErrAlreadyClockedOut):
		response.Error(w, http.StatusConflict, "Employee has already clocked out today", &response.ErrorDetail{
			Code: "ALREADY_CLOCKED_OUT",
		})
	case errors.Is(err, domain.ErrCorrectionAlreadyReviewed):
		response.Error(w, http.StatusConflict, "Attendance correction has already been reviewed", &response.ErrorDetail{
			Code: "CORRECTION_ALREADY_REVIEWED",
		})
	case errors.Is(err, domain.ErrCorrectionAlreadyPending):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "CORRECTION_ALREADY_PENDING",
		})
	case errors.Is(err, domain.ErrNotClockedInToday):
		response.Error(w, http.StatusBadRequest, "You must clock in before clocking out", &response.ErrorDetail{
			Code: "NOT_CLOCKED_IN_TODAY",
		})
	case errors.Is(err, domain.ErrFaceNotEnrolled):
		response.Error(w, http.StatusBadRequest, "Master face biometric has not been enrolled", &response.ErrorDetail{
			Code: "FACE_NOT_ENROLLED",
		})
	case errors.Is(err, domain.ErrDayOffScheduled):
		response.Error(w, http.StatusBadRequest, "Today is scheduled as a day off", &response.ErrorDetail{
			Code: "DAY_OFF_SCHEDULED",
		})
	case errors.Is(err, domain.ErrInvalidFaceEmbedding):
		response.Error(w, http.StatusBadRequest, "Invalid face embedding vector", &response.ErrorDetail{
			Code:   "INVALID_FACE_EMBEDDING",
			Fields: map[string]string{"face_embedding": err.Error()},
		})
	case errors.Is(err, domain.ErrFileEmpty), errors.Is(err, domain.ErrFileTooLarge), errors.Is(err, domain.ErrUnsupportedFileType):
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"photo": err.Error()},
		})
	case errors.Is(err, domain.ErrStorageUnavailable):
		response.Error(w, http.StatusServiceUnavailable, "Object storage service is not configured", &response.ErrorDetail{
			Code: "STORAGE_UNAVAILABLE",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}

func parseAttendanceListFilter(w http.ResponseWriter, r *http.Request, allowEmployeeFilter bool) (domain.AttendanceListFilter, bool) {
	q := r.URL.Query()
	fields := make(map[string]string)

	filter := domain.AttendanceListFilter{
		StartDate: strings.TrimSpace(q.Get("start_date")),
		EndDate:   strings.TrimSpace(q.Get("end_date")),
		Status:    strings.TrimSpace(q.Get("status")),
		Limit:     20,
		Offset:    0,
	}

	if allowEmployeeFilter {
		if rawEmpID := strings.TrimSpace(q.Get("employee_id")); rawEmpID != "" {
			parsed, err := uuid.Parse(rawEmpID)
			if err != nil || parsed == uuid.Nil {
				fields["employee_id"] = "must be a valid UUID"
			} else {
				filter.EmployeeID = &parsed
			}
		}
	}

	if rawLimit := strings.TrimSpace(q.Get("limit")); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			fields["limit"] = "must be a positive integer"
		} else {
			filter.Limit = parsed
		}
	}

	if rawOffset := strings.TrimSpace(q.Get("offset")); rawOffset != "" {
		parsed, err := strconv.Atoi(rawOffset)
		if err != nil || parsed < 0 {
			fields["offset"] = "must be a non-negative integer"
		} else {
			filter.Offset = parsed
		}
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.AttendanceListFilter{}, false
	}

	return filter, true
}

func parseClockAttendanceMultipart(w http.ResponseWriter, r *http.Request) (domain.ClockAttendanceInput, func(), bool) {
	const maxRequestBytes = domain.MaxFacePhotoBytes + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	if err := r.ParseMultipartForm(maxRequestBytes); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid multipart form data or file exceeds 5MB limit", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return domain.ClockAttendanceInput{}, func() {}, false
	}

	fields := make(map[string]string)

	var lat, lng float64
	rawLat := strings.TrimSpace(r.FormValue("lat"))
	if rawLat == "" {
		fields["lat"] = "required"
	} else {
		parsed, err := strconv.ParseFloat(rawLat, 64)
		if err != nil {
			fields["lat"] = "must be a valid number"
		} else {
			lat = parsed
		}
	}

	rawLng := strings.TrimSpace(r.FormValue("lng"))
	if rawLng == "" {
		fields["lng"] = "required"
	} else {
		parsed, err := strconv.ParseFloat(rawLng, 64)
		if err != nil {
			fields["lng"] = "must be a valid number"
		} else {
			lng = parsed
		}
	}

	rawEmbedding := strings.TrimSpace(r.FormValue("face_embedding"))
	var embedding []float64
	if rawEmbedding == "" {
		fields["face_embedding"] = "required"
	} else if err := json.Unmarshal([]byte(rawEmbedding), &embedding); err != nil {
		fields["face_embedding"] = "must be a valid JSON array of numbers"
	}

	var notes *string
	if rawNotes := strings.TrimSpace(r.FormValue("notes")); rawNotes != "" {
		notes = &rawNotes
	}

	file, header, err := r.FormFile("photo")
	if err != nil {
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
		fields["photo"] = "photo file is required"
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.ClockAttendanceInput{}, func() {}, false
	}

	cleanup := func() {
		_ = file.Close()
		if r.MultipartForm != nil {
			_ = r.MultipartForm.RemoveAll()
		}
	}

	if len(fields) > 0 {
		cleanup()
		response.Error(w, http.StatusBadRequest, "Validation failed", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return domain.ClockAttendanceInput{}, func() {}, false
	}

	// sniff magic bytes so spoofed multipart content-type headers are rejected
	head, readErr := sniffMultipartFileHead(file)
	if readErr != nil {
		cleanup()
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded photo", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return domain.ClockAttendanceInput{}, func() {}, false
	}

	detectedType := http.DetectContentType(head)

	return domain.ClockAttendanceInput{
		Latitude:    lat,
		Longitude:   lng,
		Embedding:   embedding,
		FileContent: file,
		FileSize:    header.Size,
		ContentType: detectedType,
		Notes:       notes,
	}, cleanup, true
}
