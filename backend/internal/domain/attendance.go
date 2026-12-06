package domain

import (
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"time"

	"github.com/google/uuid"
)

const earthRadiusMeters = 6371000.0

const (
	AttendanceStatusPresent = "PRESENT"
	AttendanceStatusLate    = "LATE"
	AttendanceStatusAlpha   = "ALPHA"
	AttendanceStatusLeave   = "LEAVE"
	AttendanceStatusSick    = "SICK"
)

const (
	CorrectionStatusPending  = "PENDING"
	CorrectionStatusApproved = "APPROVED"
	CorrectionStatusRejected = "REJECTED"
)

var (
	ErrAttendanceNotFound        = errors.New("attendance record not found")
	ErrAlreadyClockedIn          = errors.New("employee has already clocked in today")
	ErrNotClockedInToday         = errors.New("employee has not clocked in today")
	ErrAlreadyClockedOut         = errors.New("employee has already clocked out today")
	ErrFaceNotEnrolled           = errors.New("employee has not enrolled a master face biometric")
	ErrEmployeeInactive          = errors.New("only active employees can record attendance")
	ErrDayOffScheduled           = errors.New("today is scheduled as a day off")
	ErrCorrectionNotFound        = errors.New("attendance correction not found")
	ErrCorrectionAlreadyReviewed = errors.New("attendance correction has already been reviewed")
	ErrCorrectionSelfReview      = errors.New("cannot review your own attendance correction")
	ErrCorrectionNotAllowed      = errors.New("only HC or direct manager can review this correction")
	ErrCorrectionOwnerMismatch   = errors.New("attendance record does not belong to the employee")
	ErrCorrectionAlreadyPending  = errors.New("a pending correction already exists for this attendance record")
)

// GeofenceOutOfRangeError reports actual distance vs configured branch radius.
type GeofenceOutOfRangeError struct {
	DistanceMeters      float64
	AllowedRadiusMeters int
}

func (e *GeofenceOutOfRangeError) Error() string {
	return fmt.Sprintf(
		"Your location is %.1f meters away from the office branch (maximum allowed radius is %d meters)",
		e.DistanceMeters,
		e.AllowedRadiusMeters,
	)
}

// FaceMismatchError reports biometric similarity score against company threshold.
type FaceMismatchError struct {
	Score     float64
	Threshold float64
}

func (e *FaceMismatchError) Error() string {
	return fmt.Sprintf(
		"Face biometric mismatch (similarity score: %.4f, minimum threshold: %.2f)",
		e.Score,
		e.Threshold,
	)
}

// HaversineDistanceMeters computes great-circle distance in meters between two WGS84 coordinates.
func HaversineDistanceMeters(lat1, lng1, lat2, lng2 float64) float64 {
	lat1Rad := lat1 * math.Pi / 180.0
	lat2Rad := lat2 * math.Pi / 180.0
	dLat := (lat2 - lat1) * math.Pi / 180.0
	dLng := (lng2 - lng1) * math.Pi / 180.0

	sinHalfLat := math.Sin(dLat / 2.0)
	sinHalfLng := math.Sin(dLng / 2.0)

	a := sinHalfLat*sinHalfLat + math.Cos(lat1Rad)*math.Cos(lat2Rad)*sinHalfLng*sinHalfLng
	if a > 1.0 {
		a = 1.0
	}
	c := 2.0 * math.Atan2(math.Sqrt(a), math.Sqrt(1.0-a))
	return earthRadiusMeters * c
}

// CosineSimilarity computes cosine similarity between two equal-length non-zero vectors.
func CosineSimilarity(a, b []float64) (float64, error) {
	if len(a) == 0 || len(b) == 0 {
		return 0, errors.New("embedding vectors cannot be empty")
	}
	if len(a) != len(b) {
		return 0, fmt.Errorf("embedding vector length mismatch: got %d and %d", len(a), len(b))
	}

	var dot, normA, normB float64
	for i := range a {
		if math.IsNaN(a[i]) || math.IsInf(a[i], 0) || math.IsNaN(b[i]) || math.IsInf(b[i], 0) {
			return 0, fmt.Errorf("embedding vector contains non-finite value at index %d", i)
		}
		dot += a[i] * b[i]
		normA += a[i] * a[i]
		normB += b[i] * b[i]
	}

	if normA == 0 || normB == 0 {
		return 0, errors.New("embedding vector norm cannot be zero")
	}

	sim := dot / (math.Sqrt(normA) * math.Sqrt(normB))
	if sim > 1.0 {
		sim = 1.0
	} else if sim < -1.0 {
		sim = -1.0
	}
	return sim, nil
}

type Attendance struct {
	ID                uuid.UUID  `json:"id"`
	CompanyID         uuid.UUID  `json:"company_id"`
	EmployeeID        uuid.UUID  `json:"employee_id"`
	EmployeeNIK       string     `json:"employee_nik,omitempty"`
	EmployeeName      string     `json:"employee_name,omitempty"`
	AttendanceDate    string     `json:"attendance_date"`
	ClockIn           *time.Time `json:"clock_in"`
	ClockOut          *time.Time `json:"clock_out"`
	ClockInLatitude   *float64   `json:"clock_in_latitude"`
	ClockInLongitude  *float64   `json:"clock_in_longitude"`
	ClockInPhotoURL   *string    `json:"clock_in_photo_url"`
	ClockOutLatitude  *float64   `json:"clock_out_latitude"`
	ClockOutLongitude *float64   `json:"clock_out_longitude"`
	ClockOutPhotoURL  *string    `json:"clock_out_photo_url"`
	SimilarityScore   *float64   `json:"similarity_score"`
	Status            string     `json:"status"`
	Notes             *string    `json:"notes"`
	CorrectedAt       *time.Time `json:"corrected_at"`
	CreatedAt         time.Time  `json:"created_at"`
}

type TodayBranchInfo struct {
	ID           uuid.UUID `json:"id"`
	Name         string    `json:"name"`
	Latitude     float64   `json:"latitude"`
	Longitude    float64   `json:"longitude"`
	RadiusMeters int       `json:"radius_meters"`
}

type TodayShiftInfo struct {
	ID                   uuid.UUID `json:"id"`
	Name                 string    `json:"name"`
	StartTime            string    `json:"start_time"`
	EndTime              string    `json:"end_time"`
	LateToleranceMinutes int       `json:"late_tolerance_minutes"`
}

type TodayAttendanceResponse struct {
	Attendance          *Attendance     `json:"attendance"`
	Branch              TodayBranchInfo `json:"branch"`
	Shift               TodayShiftInfo  `json:"shift"`
	SimilarityThreshold float64         `json:"similarity_threshold"`
	HasFaceEnrolled     bool            `json:"has_face_enrolled"`
	IsDayOff            bool            `json:"is_day_off"`
}

type EmployeeAttendanceContext struct {
	EmployeeID          uuid.UUID
	EmployeeStatus      string
	ReportsToID         *uuid.UUID
	FaceEmbedding       []float64
	HasFaceEnrolled     bool
	Branch              TodayBranchInfo
	Shift               TodayShiftInfo
	IsDayOff            bool
	SimilarityThreshold float64
}

type AttendanceCorrection struct {
	ID                    uuid.UUID  `json:"id"`
	CompanyID             uuid.UUID  `json:"company_id"`
	AttendanceID          uuid.UUID  `json:"attendance_id"`
	AttendanceDate        string     `json:"attendance_date,omitempty"`
	AttendanceStatus      string     `json:"attendance_status,omitempty"`
	EmployeeID            uuid.UUID  `json:"employee_id"`
	EmployeeNIK           string     `json:"employee_nik,omitempty"`
	EmployeeName          string     `json:"employee_name,omitempty"`
	EmployeeReportsToID   *uuid.UUID `json:"-"`
	ProposedClockIn       *time.Time `json:"proposed_clock_in"`
	ProposedClockOut      *time.Time `json:"proposed_clock_out"`
	Reason                string     `json:"reason"`
	Status                string     `json:"status"`
	ApprovedBy            *uuid.UUID `json:"approved_by"`
	ApprovedByName        *string    `json:"approved_by_name,omitempty"`
	ActionAt              *time.Time `json:"action_at"`
	ReviewNote            *string    `json:"review_note"`
	CreatedAt             time.Time  `json:"created_at"`
}

type EmployeeSchedule struct {
	ID           uuid.UUID `json:"id"`
	CompanyID    uuid.UUID `json:"company_id"`
	EmployeeID   uuid.UUID `json:"employee_id"`
	EmployeeNIK  string    `json:"employee_nik,omitempty"`
	EmployeeName string    `json:"employee_name,omitempty"`
	ShiftID      uuid.UUID `json:"shift_id"`
	ShiftName    string    `json:"shift_name,omitempty"`
	StartTime    string    `json:"start_time,omitempty"`
	EndTime      string    `json:"end_time,omitempty"`
	ScheduleDate string    `json:"schedule_date"`
	IsDayOff     bool      `json:"is_day_off"`
	CreatedAt    time.Time `json:"created_at"`
}

type ClockAttendanceInput struct {
	Latitude    float64
	Longitude   float64
	Embedding   []float64
	FileContent io.Reader
	FileSize    int64
	ContentType string
	Notes       *string
}

type ClockOutUpdate struct {
	ClockOutTime time.Time
	Latitude     float64
	Longitude    float64
	PhotoURL     string
	Notes        *string
}

type AttendanceListFilter struct {
	EmployeeID        *uuid.UUID
	ManagerEmployeeID *uuid.UUID
	StartDate         string
	EndDate           string
	Status            string
	Limit             int
	Offset            int
}

type AttendanceListResult struct {
	Items  []Attendance `json:"items"`
	Total  int64        `json:"total"`
	Limit  int          `json:"limit"`
	Offset int          `json:"offset"`
}

type CreateCorrectionInput struct {
	AttendanceID     uuid.UUID
	ProposedClockIn  *time.Time
	ProposedClockOut *time.Time
	Reason           string
}

type ReviewCorrectionInput struct {
	Status     string
	ReviewNote *string
}

type CorrectionListFilter struct {
	EmployeeID        *uuid.UUID
	ManagerEmployeeID *uuid.UUID
	Status            string
	Limit             int
	Offset            int
}

type CorrectionListResult struct {
	Items  []AttendanceCorrection `json:"items"`
	Total  int64                  `json:"total"`
	Limit  int                    `json:"limit"`
	Offset int                    `json:"offset"`
}

type ScheduleFilter struct {
	EmployeeID *uuid.UUID
	StartDate  string
	EndDate    string
}

type UpsertScheduleItemInput struct {
	EmployeeID   uuid.UUID
	ShiftID      uuid.UUID
	ScheduleDate string
	IsDayOff     bool
}

type AttendanceRepository interface {
	GetEmployeeAttendanceContext(ctx context.Context, companyID, userID uuid.UUID, date string) (*EmployeeAttendanceContext, error)
	GetEffectiveShiftForEmployeeDate(ctx context.Context, companyID, employeeID uuid.UUID, date string) (*TodayShiftInfo, error)
	GetAttendanceByID(ctx context.Context, companyID, attendanceID uuid.UUID) (*Attendance, error)
	GetAttendanceByEmployeeDate(ctx context.Context, companyID, employeeID uuid.UUID, date string) (*Attendance, error)
	CreateClockIn(ctx context.Context, att *Attendance) (*Attendance, error)
	UpdateClockOut(ctx context.Context, companyID, attendanceID uuid.UUID, update ClockOutUpdate) (*Attendance, error)
	ListAttendances(ctx context.Context, companyID uuid.UUID, filter AttendanceListFilter) ([]Attendance, int64, error)
	CreateCorrection(ctx context.Context, companyID uuid.UUID, corr *AttendanceCorrection) (*AttendanceCorrection, error)
	GetCorrectionByID(ctx context.Context, companyID, correctionID uuid.UUID) (*AttendanceCorrection, error)
	ListCorrections(ctx context.Context, companyID uuid.UUID, filter CorrectionListFilter) ([]AttendanceCorrection, int64, error)
	ApproveOrRejectCorrectionTx(ctx context.Context, companyID, correctionID uuid.UUID, reviewerEmployeeID *uuid.UUID, newStatus string, evaluatedAttendanceStatus string, reviewNote *string) (*AttendanceCorrection, error)
	ValidateScheduleRelations(ctx context.Context, companyID uuid.UUID, items []UpsertScheduleItemInput) (map[string]string, error)
	UpsertSchedulesBatch(ctx context.Context, companyID uuid.UUID, items []UpsertScheduleItemInput) ([]EmployeeSchedule, error)
	ListSchedules(ctx context.Context, companyID uuid.UUID, filter ScheduleFilter) ([]EmployeeSchedule, error)
}

type AttendanceUsecase interface {
	GetTodayAttendance(ctx context.Context) (*TodayAttendanceResponse, error)
	ClockIn(ctx context.Context, input ClockAttendanceInput) (*Attendance, error)
	ClockOut(ctx context.Context, input ClockAttendanceInput) (*Attendance, error)
	ListMyHistory(ctx context.Context, filter AttendanceListFilter) (*AttendanceListResult, error)
	ListAttendances(ctx context.Context, filter AttendanceListFilter) (*AttendanceListResult, error)
	CreateCorrection(ctx context.Context, input CreateCorrectionInput) (*AttendanceCorrection, error)
	ListCorrections(ctx context.Context, filter CorrectionListFilter) (*CorrectionListResult, error)
	ReviewCorrection(ctx context.Context, correctionID uuid.UUID, input ReviewCorrectionInput) (*AttendanceCorrection, error)
	ListSchedules(ctx context.Context, filter ScheduleFilter) ([]EmployeeSchedule, error)
	UpsertSchedules(ctx context.Context, items []UpsertScheduleItemInput) ([]EmployeeSchedule, error)
}
