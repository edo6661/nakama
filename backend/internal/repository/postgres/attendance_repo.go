package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/domain"
)

const (
	defaultAttendanceLimit = 20
	maxAttendanceLimit     = 100
)

type AttendanceRepository struct {
	pool *pgxpool.Pool
}

var _ domain.AttendanceRepository = (*AttendanceRepository)(nil)

func NewAttendanceRepository(pool *pgxpool.Pool) *AttendanceRepository {
	return &AttendanceRepository{pool: pool}
}

func (r *AttendanceRepository) GetEmployeeAttendanceContext(
	ctx context.Context,
	companyID, userID uuid.UUID,
	date string,
) (*domain.EmployeeAttendanceContext, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			e.id,
			e.status,
			e.reports_to_id,
			e.face_embedding,
			b.id,
			b.name,
			b.latitude::float8,
			b.longitude::float8,
			b.radius_meters,
			COALESCE(sch_s.id, s.id),
			COALESCE(sch_s.name, s.name),
			TO_CHAR(COALESCE(sch_s.start_time, s.start_time), 'HH24:MI'),
			TO_CHAR(COALESCE(sch_s.end_time, s.end_time), 'HH24:MI'),
			COALESCE(sch_s.late_tolerance_minutes, s.late_tolerance_minutes),
			COALESCE(es.is_day_off, FALSE),
			COALESCE(cs.face_similarity_threshold, 0.80)::float8
		FROM employees e
		INNER JOIN branches b ON b.id = e.branch_id AND b.company_id = e.company_id
		INNER JOIN shifts s ON s.id = e.shift_id AND s.company_id = e.company_id
		LEFT JOIN employee_schedules es ON es.company_id = e.company_id AND es.employee_id = e.id AND es.schedule_date = $3::date
		LEFT JOIN shifts sch_s ON sch_s.id = es.shift_id AND sch_s.company_id = e.company_id
		LEFT JOIN company_settings cs ON cs.company_id = e.company_id
		WHERE e.company_id = $1 AND e.user_id = $2
		LIMIT 1
	`

	var res domain.EmployeeAttendanceContext
	var rawEmbedding []byte

	err := r.pool.QueryRow(ctx, query, companyID, userID, date).Scan(
		&res.EmployeeID,
		&res.EmployeeStatus,
		&res.ReportsToID,
		&rawEmbedding,
		&res.Branch.ID,
		&res.Branch.Name,
		&res.Branch.Latitude,
		&res.Branch.Longitude,
		&res.Branch.RadiusMeters,
		&res.Shift.ID,
		&res.Shift.Name,
		&res.Shift.StartTime,
		&res.Shift.EndTime,
		&res.Shift.LateToleranceMinutes,
		&res.IsDayOff,
		&res.SimilarityThreshold,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeNotFound
		}
		return nil, fmt.Errorf("get employee attendance context: %w", err)
	}

	if len(rawEmbedding) > 0 {
		var vec []float64
		if err := json.Unmarshal(rawEmbedding, &vec); err != nil {
			return nil, fmt.Errorf("decode stored face embedding: %w", err)
		}
		if len(vec) > 0 {
			res.FaceEmbedding = vec
			res.HasFaceEnrolled = true
		}
	}

	return &res, nil
}

func (r *AttendanceRepository) GetEffectiveShiftForEmployeeDate(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	date string,
) (*domain.TodayShiftInfo, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			COALESCE(sch_s.id, s.id),
			COALESCE(sch_s.name, s.name),
			TO_CHAR(COALESCE(sch_s.start_time, s.start_time), 'HH24:MI'),
			TO_CHAR(COALESCE(sch_s.end_time, s.end_time), 'HH24:MI'),
			COALESCE(sch_s.late_tolerance_minutes, s.late_tolerance_minutes)
		FROM employees e
		INNER JOIN shifts s ON s.id = e.shift_id AND s.company_id = e.company_id
		LEFT JOIN employee_schedules es ON es.company_id = e.company_id AND es.employee_id = e.id AND es.schedule_date = $3::date
		LEFT JOIN shifts sch_s ON sch_s.id = es.shift_id AND sch_s.company_id = e.company_id
		WHERE e.company_id = $1 AND e.id = $2
		LIMIT 1
	`

	var shift domain.TodayShiftInfo
	err := r.pool.QueryRow(ctx, query, companyID, employeeID, date).Scan(
		&shift.ID,
		&shift.Name,
		&shift.StartTime,
		&shift.EndTime,
		&shift.LateToleranceMinutes,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrEmployeeNotFound
		}
		return nil, fmt.Errorf("get effective shift: %w", err)
	}

	return &shift, nil
}

func (r *AttendanceRepository) GetAttendanceByID(ctx context.Context, companyID, attendanceID uuid.UUID) (*domain.Attendance, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			a.id,
			a.company_id,
			a.employee_id,
			e.nik,
			e.full_name,
			TO_CHAR(a.attendance_date, 'YYYY-MM-DD'),
			a.clock_in,
			a.clock_out,
			a.clock_in_latitude::float8,
			a.clock_in_longitude::float8,
			a.clock_in_photo_url,
			a.clock_out_latitude::float8,
			a.clock_out_longitude::float8,
			a.clock_out_photo_url,
			a.similarity_score::float8,
			a.status,
			a.notes,
			a.corrected_at,
			a.created_at
		FROM attendances a
		INNER JOIN employees e ON e.id = a.employee_id AND e.company_id = a.company_id
		WHERE a.company_id = $1 AND a.id = $2
		LIMIT 1
	`

	att, err := scanAttendance(r.pool.QueryRow(ctx, query, companyID, attendanceID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrAttendanceNotFound
		}
		return nil, fmt.Errorf("get attendance by id: %w", err)
	}
	return att, nil
}

func (r *AttendanceRepository) GetAttendanceByEmployeeDate(
	ctx context.Context,
	companyID, employeeID uuid.UUID,
	date string,
) (*domain.Attendance, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			a.id,
			a.company_id,
			a.employee_id,
			e.nik,
			e.full_name,
			TO_CHAR(a.attendance_date, 'YYYY-MM-DD'),
			a.clock_in,
			a.clock_out,
			a.clock_in_latitude::float8,
			a.clock_in_longitude::float8,
			a.clock_in_photo_url,
			a.clock_out_latitude::float8,
			a.clock_out_longitude::float8,
			a.clock_out_photo_url,
			a.similarity_score::float8,
			a.status,
			a.notes,
			a.corrected_at,
			a.created_at
		FROM attendances a
		INNER JOIN employees e ON e.id = a.employee_id AND e.company_id = a.company_id
		WHERE a.company_id = $1 AND a.employee_id = $2 AND a.attendance_date = $3::date
		LIMIT 1
	`

	att, err := scanAttendance(r.pool.QueryRow(ctx, query, companyID, employeeID, date))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrAttendanceNotFound
		}
		return nil, fmt.Errorf("get attendance by employee date: %w", err)
	}
	return att, nil
}

func (r *AttendanceRepository) CreateClockIn(ctx context.Context, att *domain.Attendance) (*domain.Attendance, error) {
	if att == nil || att.CompanyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		INSERT INTO attendances (
			company_id,
			employee_id,
			attendance_date,
			clock_in,
			clock_in_latitude,
			clock_in_longitude,
			clock_in_photo_url,
			similarity_score,
			status,
			notes
		)
		VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10)
		RETURNING id
	`

	var id uuid.UUID
	err := r.pool.QueryRow(
		ctx,
		query,
		att.CompanyID,
		att.EmployeeID,
		att.AttendanceDate,
		att.ClockIn,
		att.ClockInLatitude,
		att.ClockInLongitude,
		att.ClockInPhotoURL,
		att.SimilarityScore,
		att.Status,
		att.Notes,
	).Scan(&id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return nil, domain.ErrAlreadyClockedIn
		}
		return nil, fmt.Errorf("create clock in: %w", err)
	}

	return r.GetAttendanceByID(ctx, att.CompanyID, id)
}

func (r *AttendanceRepository) UpdateClockOut(
	ctx context.Context,
	companyID, attendanceID uuid.UUID,
	update domain.ClockOutUpdate,
) (*domain.Attendance, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		UPDATE attendances
		SET
			clock_out = $3,
			clock_out_latitude = $4,
			clock_out_longitude = $5,
			clock_out_photo_url = $6,
			notes = COALESCE($7, notes)
		WHERE company_id = $1 AND id = $2 AND clock_out IS NULL
	`

	tag, err := r.pool.Exec(
		ctx,
		query,
		companyID,
		attendanceID,
		update.ClockOutTime,
		update.Latitude,
		update.Longitude,
		update.PhotoURL,
		update.Notes,
	)
	if err != nil {
		return nil, fmt.Errorf("update clock out: %w", err)
	}
	if tag.RowsAffected() == 0 {
		existing, getErr := r.GetAttendanceByID(ctx, companyID, attendanceID)
		if getErr != nil {
			return nil, getErr
		}
		if existing.ClockOut != nil {
			return nil, domain.ErrAlreadyClockedOut
		}
		return nil, domain.ErrAttendanceNotFound
	}

	return r.GetAttendanceByID(ctx, companyID, attendanceID)
}

func (r *AttendanceRepository) ListAttendances(
	ctx context.Context,
	companyID uuid.UUID,
	filter domain.AttendanceListFilter,
) ([]domain.Attendance, int64, error) {
	if companyID == uuid.Nil {
		return nil, 0, domain.ErrTenantContextRequired
	}

	limit, offset := normalizeAttendancePage(filter.Limit, filter.Offset)

	conditions := []string{"a.company_id = $1"}
	args := []any{companyID}

	if filter.EmployeeID != nil && *filter.EmployeeID != uuid.Nil {
		args = append(args, *filter.EmployeeID)
		conditions = append(conditions, fmt.Sprintf("a.employee_id = $%d", len(args)))
	}
	if filter.ManagerEmployeeID != nil && *filter.ManagerEmployeeID != uuid.Nil {
		args = append(args, *filter.ManagerEmployeeID)
		conditions = append(conditions, fmt.Sprintf("e.reports_to_id = $%d", len(args)))
	}
	if startDate := strings.TrimSpace(filter.StartDate); startDate != "" {
		args = append(args, startDate)
		conditions = append(conditions, fmt.Sprintf("a.attendance_date >= $%d::date", len(args)))
	}
	if endDate := strings.TrimSpace(filter.EndDate); endDate != "" {
		args = append(args, endDate)
		conditions = append(conditions, fmt.Sprintf("a.attendance_date <= $%d::date", len(args)))
	}
	if status := strings.ToUpper(strings.TrimSpace(filter.Status)); status != "" {
		args = append(args, status)
		conditions = append(conditions, fmt.Sprintf("a.status = $%d", len(args)))
	}

	whereClause := strings.Join(conditions, " AND ")

	countQuery := fmt.Sprintf(`
		SELECT COUNT(*)
		FROM attendances a
		INNER JOIN employees e ON e.id = a.employee_id AND e.company_id = a.company_id
		WHERE %s
	`, whereClause)

	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count attendances: %w", err)
	}

	argOffset := len(args) + 1
	listQuery := fmt.Sprintf(`
		SELECT
			a.id,
			a.company_id,
			a.employee_id,
			e.nik,
			e.full_name,
			TO_CHAR(a.attendance_date, 'YYYY-MM-DD'),
			a.clock_in,
			a.clock_out,
			a.clock_in_latitude::float8,
			a.clock_in_longitude::float8,
			a.clock_in_photo_url,
			a.clock_out_latitude::float8,
			a.clock_out_longitude::float8,
			a.clock_out_photo_url,
			a.similarity_score::float8,
			a.status,
			a.notes,
			a.corrected_at,
			a.created_at
		FROM attendances a
		INNER JOIN employees e ON e.id = a.employee_id AND e.company_id = a.company_id
		WHERE %s
		ORDER BY a.attendance_date DESC, a.clock_in DESC NULLS LAST, a.created_at DESC
		LIMIT $%d OFFSET $%d
	`, whereClause, argOffset, argOffset+1)

	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := r.pool.Query(ctx, listQuery, queryArgs...)
	if err != nil {
		return nil, 0, fmt.Errorf("list attendances: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Attendance, 0)
	for rows.Next() {
		att, err := scanAttendance(rows)
		if err != nil {
			return nil, 0, fmt.Errorf("scan attendance row: %w", err)
		}
		items = append(items, *att)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate attendance rows: %w", err)
	}

	return items, total, nil
}

func (r *AttendanceRepository) CreateCorrection(
	ctx context.Context,
	companyID uuid.UUID,
	corr *domain.AttendanceCorrection,
) (*domain.AttendanceCorrection, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin create correction tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var lockedAttID uuid.UUID
	if err := tx.QueryRow(ctx, `
		SELECT id FROM attendances WHERE company_id = $1 AND id = $2 FOR UPDATE
	`, companyID, corr.AttendanceID).Scan(&lockedAttID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrAttendanceNotFound
		}
		return nil, fmt.Errorf("lock attendance for correction: %w", err)
	}

	var hasPending bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM attendance_corrections
			WHERE company_id = $1 AND attendance_id = $2 AND status = 'PENDING'
		)
	`, companyID, corr.AttendanceID).Scan(&hasPending); err != nil {
		return nil, fmt.Errorf("check pending correction: %w", err)
	}
	if hasPending {
		return nil, domain.ErrCorrectionAlreadyPending
	}

	const query = `
		INSERT INTO attendance_corrections (
			company_id,
			attendance_id,
			employee_id,
			proposed_clock_in,
			proposed_clock_out,
			reason,
			status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id
	`

	var id uuid.UUID
	err = tx.QueryRow(
		ctx,
		query,
		companyID,
		corr.AttendanceID,
		corr.EmployeeID,
		corr.ProposedClockIn,
		corr.ProposedClockOut,
		corr.Reason,
		corr.Status,
	).Scan(&id)
	if err != nil {
		return nil, fmt.Errorf("create attendance correction: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit create correction tx: %w", err)
	}

	return r.GetCorrectionByID(ctx, companyID, id)
}

func (r *AttendanceRepository) GetCorrectionByID(
	ctx context.Context,
	companyID, correctionID uuid.UUID,
) (*domain.AttendanceCorrection, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	const query = `
		SELECT
			ac.id,
			ac.company_id,
			ac.attendance_id,
			TO_CHAR(a.attendance_date, 'YYYY-MM-DD'),
			a.status,
			ac.employee_id,
			e.nik,
			e.full_name,
			e.reports_to_id,
			ac.proposed_clock_in,
			ac.proposed_clock_out,
			ac.reason,
			ac.status,
			ac.approved_by,
			mgr.full_name,
			ac.action_at,
			ac.review_note,
			ac.created_at
		FROM attendance_corrections ac
		INNER JOIN attendances a ON a.id = ac.attendance_id AND a.company_id = ac.company_id
		INNER JOIN employees e ON e.id = ac.employee_id AND e.company_id = ac.company_id
		LEFT JOIN employees mgr ON mgr.id = ac.approved_by AND mgr.company_id = ac.company_id
		WHERE ac.company_id = $1 AND ac.id = $2
		LIMIT 1
	`

	corr, err := scanCorrection(r.pool.QueryRow(ctx, query, companyID, correctionID))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCorrectionNotFound
		}
		return nil, fmt.Errorf("get attendance correction: %w", err)
	}
	return corr, nil
}

func (r *AttendanceRepository) ListCorrections(
	ctx context.Context,
	companyID uuid.UUID,
	filter domain.CorrectionListFilter,
) ([]domain.AttendanceCorrection, int64, error) {
	if companyID == uuid.Nil {
		return nil, 0, domain.ErrTenantContextRequired
	}

	limit, offset := normalizeAttendancePage(filter.Limit, filter.Offset)

	conditions := []string{"ac.company_id = $1"}
	args := []any{companyID}

	if filter.EmployeeID != nil && *filter.EmployeeID != uuid.Nil {
		args = append(args, *filter.EmployeeID)
		conditions = append(conditions, fmt.Sprintf("ac.employee_id = $%d", len(args)))
	}
	if filter.ManagerEmployeeID != nil && *filter.ManagerEmployeeID != uuid.Nil {
		// manager sees direct reports plus their own correction requests
		args = append(args, *filter.ManagerEmployeeID)
		conditions = append(conditions, fmt.Sprintf("(ac.employee_id = $%d OR e.reports_to_id = $%d)", len(args), len(args)))
	}
	if status := strings.ToUpper(strings.TrimSpace(filter.Status)); status != "" {
		args = append(args, status)
		conditions = append(conditions, fmt.Sprintf("ac.status = $%d", len(args)))
	}

	whereClause := strings.Join(conditions, " AND ")

	countQuery := fmt.Sprintf(`
		SELECT COUNT(*)
		FROM attendance_corrections ac
		INNER JOIN employees e ON e.id = ac.employee_id AND e.company_id = ac.company_id
		WHERE %s
	`, whereClause)

	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count attendance corrections: %w", err)
	}

	argOffset := len(args) + 1
	listQuery := fmt.Sprintf(`
		SELECT
			ac.id,
			ac.company_id,
			ac.attendance_id,
			TO_CHAR(a.attendance_date, 'YYYY-MM-DD'),
			a.status,
			ac.employee_id,
			e.nik,
			e.full_name,
			e.reports_to_id,
			ac.proposed_clock_in,
			ac.proposed_clock_out,
			ac.reason,
			ac.status,
			ac.approved_by,
			mgr.full_name,
			ac.action_at,
			ac.review_note,
			ac.created_at
		FROM attendance_corrections ac
		INNER JOIN attendances a ON a.id = ac.attendance_id AND a.company_id = ac.company_id
		INNER JOIN employees e ON e.id = ac.employee_id AND e.company_id = ac.company_id
		LEFT JOIN employees mgr ON mgr.id = ac.approved_by AND mgr.company_id = ac.company_id
		WHERE %s
		ORDER BY CASE WHEN ac.status = 'PENDING' THEN 0 ELSE 1 END, ac.created_at DESC
		LIMIT $%d OFFSET $%d
	`, whereClause, argOffset, argOffset+1)

	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := r.pool.Query(ctx, listQuery, queryArgs...)
	if err != nil {
		return nil, 0, fmt.Errorf("list attendance corrections: %w", err)
	}
	defer rows.Close()

	items := make([]domain.AttendanceCorrection, 0)
	for rows.Next() {
		corr, err := scanCorrection(rows)
		if err != nil {
			return nil, 0, fmt.Errorf("scan correction row: %w", err)
		}
		items = append(items, *corr)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate correction rows: %w", err)
	}

	return items, total, nil
}

func (r *AttendanceRepository) ApproveOrRejectCorrectionTx(
	ctx context.Context,
	companyID, correctionID uuid.UUID,
	reviewerEmployeeID *uuid.UUID,
	newStatus string,
	evaluatedAttendanceStatus string,
	reviewNote *string,
) (*domain.AttendanceCorrection, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin correction review tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var attendanceID uuid.UUID
	var currentCorrectionStatus string
	var proposedClockIn *time.Time
	var proposedClockOut *time.Time
	var currentAttendanceStatus string

	const lockQuery = `
		SELECT
			ac.attendance_id,
			ac.status,
			ac.proposed_clock_in,
			ac.proposed_clock_out,
			a.status
		FROM attendance_corrections ac
		INNER JOIN attendances a ON a.id = ac.attendance_id AND a.company_id = ac.company_id
		WHERE ac.company_id = $1 AND ac.id = $2
		FOR UPDATE
	`
	if err := tx.QueryRow(ctx, lockQuery, companyID, correctionID).Scan(
		&attendanceID,
		&currentCorrectionStatus,
		&proposedClockIn,
		&proposedClockOut,
		&currentAttendanceStatus,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrCorrectionNotFound
		}
		return nil, fmt.Errorf("lock attendance correction: %w", err)
	}

	if currentCorrectionStatus != domain.CorrectionStatusPending {
		return nil, domain.ErrCorrectionAlreadyReviewed
	}

	const updateCorrectionQuery = `
		UPDATE attendance_corrections
		SET status = $3, approved_by = $4, review_note = $5, action_at = NOW()
		WHERE company_id = $1 AND id = $2
	`
	// note is only kept for rejections
	var note *string
	if newStatus == domain.CorrectionStatusRejected {
		note = reviewNote
	}
	if _, err := tx.Exec(ctx, updateCorrectionQuery, companyID, correctionID, newStatus, reviewerEmployeeID, note); err != nil {
		return nil, fmt.Errorf("update attendance correction status: %w", err)
	}

	if newStatus == domain.CorrectionStatusApproved {
		nextStatus := currentAttendanceStatus
		if evaluatedAttendanceStatus != "" {
			nextStatus = evaluatedAttendanceStatus
		}

		// coalesce keeps the untouched clock side when the proposal is partial
		const updateAttendanceQuery = `
			UPDATE attendances
			SET
				clock_in = COALESCE($3, clock_in),
				clock_out = COALESCE($4, clock_out),
				status = $5,
				corrected_at = NOW()
			WHERE company_id = $1 AND id = $2
		`
		if _, err := tx.Exec(
			ctx,
			updateAttendanceQuery,
			companyID,
			attendanceID,
			proposedClockIn,
			proposedClockOut,
			nextStatus,
		); err != nil {
			return nil, fmt.Errorf("apply approved correction to attendance: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit correction review tx: %w", err)
	}

	return r.GetCorrectionByID(ctx, companyID, correctionID)
}

func (r *AttendanceRepository) ValidateScheduleRelations(
	ctx context.Context,
	companyID uuid.UUID,
	items []domain.UpsertScheduleItemInput,
) (map[string]string, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	empIDs := make([]uuid.UUID, 0, len(items))
	shiftIDs := make([]uuid.UUID, 0, len(items))
	empSeen := make(map[uuid.UUID]struct{}, len(items))
	shiftSeen := make(map[uuid.UUID]struct{}, len(items))

	for _, item := range items {
		if item.EmployeeID != uuid.Nil {
			if _, ok := empSeen[item.EmployeeID]; !ok {
				empSeen[item.EmployeeID] = struct{}{}
				empIDs = append(empIDs, item.EmployeeID)
			}
		}
		if item.ShiftID != uuid.Nil {
			if _, ok := shiftSeen[item.ShiftID]; !ok {
				shiftSeen[item.ShiftID] = struct{}{}
				shiftIDs = append(shiftIDs, item.ShiftID)
			}
		}
	}

	fields := make(map[string]string)

	if len(empIDs) > 0 {
		rows, err := r.pool.Query(
			ctx,
			`SELECT id FROM employees WHERE company_id = $1 AND id = ANY($2)`,
			companyID,
			empIDs,
		)
		if err != nil {
			return nil, fmt.Errorf("validate schedule employees: %w", err)
		}
		defer rows.Close()

		found := make(map[uuid.UUID]struct{}, len(empIDs))
		for rows.Next() {
			var id uuid.UUID
			if err := rows.Scan(&id); err != nil {
				return nil, fmt.Errorf("scan schedule employee id: %w", err)
			}
			found[id] = struct{}{}
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("iterate schedule employee ids: %w", err)
		}

		for idx, item := range items {
			if item.EmployeeID != uuid.Nil {
				if _, ok := found[item.EmployeeID]; !ok {
					fields[fmt.Sprintf("items[%d].employee_id", idx)] = "employee not found in this company"
				}
			}
		}
	}

	if len(shiftIDs) > 0 {
		rows, err := r.pool.Query(
			ctx,
			`SELECT id FROM shifts WHERE company_id = $1 AND id = ANY($2)`,
			companyID,
			shiftIDs,
		)
		if err != nil {
			return nil, fmt.Errorf("validate schedule shifts: %w", err)
		}
		defer rows.Close()

		found := make(map[uuid.UUID]struct{}, len(shiftIDs))
		for rows.Next() {
			var id uuid.UUID
			if err := rows.Scan(&id); err != nil {
				return nil, fmt.Errorf("scan schedule shift id: %w", err)
			}
			found[id] = struct{}{}
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("iterate schedule shift ids: %w", err)
		}

		for idx, item := range items {
			if item.ShiftID != uuid.Nil {
				if _, ok := found[item.ShiftID]; !ok {
					fields[fmt.Sprintf("items[%d].shift_id", idx)] = "shift not found in this company"
				}
			}
		}
	}

	return fields, nil
}

func (r *AttendanceRepository) UpsertSchedulesBatch(
	ctx context.Context,
	companyID uuid.UUID,
	items []domain.UpsertScheduleItemInput,
) ([]domain.EmployeeSchedule, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if len(items) == 0 {
		return []domain.EmployeeSchedule{}, nil
	}

	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin schedules upsert tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	const upsertQuery = `
		INSERT INTO employee_schedules (
			company_id,
			employee_id,
			shift_id,
			schedule_date,
			is_day_off
		)
		VALUES ($1, $2, $3, $4::date, $5)
		ON CONFLICT (employee_id, schedule_date) DO UPDATE
		SET
			shift_id = EXCLUDED.shift_id,
			is_day_off = EXCLUDED.is_day_off
		WHERE employee_schedules.company_id = $1
		RETURNING id
	`

	upsertedIDs := make([]uuid.UUID, 0, len(items))
	for _, item := range items {
		var id uuid.UUID
		if err := tx.QueryRow(
			ctx,
			upsertQuery,
			companyID,
			item.EmployeeID,
			item.ShiftID,
			item.ScheduleDate,
			item.IsDayOff,
		).Scan(&id); err != nil {
			return nil, fmt.Errorf("upsert schedule item: %w", err)
		}
		upsertedIDs = append(upsertedIDs, id)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit schedules upsert tx: %w", err)
	}

	const fetchQuery = `
		SELECT
			es.id,
			es.company_id,
			es.employee_id,
			e.nik,
			e.full_name,
			es.shift_id,
			s.name,
			TO_CHAR(s.start_time, 'HH24:MI'),
			TO_CHAR(s.end_time, 'HH24:MI'),
			TO_CHAR(es.schedule_date, 'YYYY-MM-DD'),
			es.is_day_off,
			es.created_at
		FROM employee_schedules es
		INNER JOIN employees e ON e.id = es.employee_id AND e.company_id = es.company_id
		INNER JOIN shifts s ON s.id = es.shift_id AND s.company_id = es.company_id
		WHERE es.company_id = $1 AND es.id = ANY($2)
		ORDER BY es.schedule_date ASC, e.full_name ASC
	`

	rows, err := r.pool.Query(ctx, fetchQuery, companyID, upsertedIDs)
	if err != nil {
		return nil, fmt.Errorf("fetch upserted schedules: %w", err)
	}
	defer rows.Close()

	return scanSchedules(rows)
}

func (r *AttendanceRepository) ListSchedules(
	ctx context.Context,
	companyID uuid.UUID,
	filter domain.ScheduleFilter,
) ([]domain.EmployeeSchedule, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	conditions := []string{"es.company_id = $1"}
	args := []any{companyID}

	if filter.EmployeeID != nil && *filter.EmployeeID != uuid.Nil {
		args = append(args, *filter.EmployeeID)
		conditions = append(conditions, fmt.Sprintf("es.employee_id = $%d", len(args)))
	}
	if startDate := strings.TrimSpace(filter.StartDate); startDate != "" {
		args = append(args, startDate)
		conditions = append(conditions, fmt.Sprintf("es.schedule_date >= $%d::date", len(args)))
	}
	if endDate := strings.TrimSpace(filter.EndDate); endDate != "" {
		args = append(args, endDate)
		conditions = append(conditions, fmt.Sprintf("es.schedule_date <= $%d::date", len(args)))
	}

	query := fmt.Sprintf(`
		SELECT
			es.id,
			es.company_id,
			es.employee_id,
			e.nik,
			e.full_name,
			es.shift_id,
			s.name,
			TO_CHAR(s.start_time, 'HH24:MI'),
			TO_CHAR(s.end_time, 'HH24:MI'),
			TO_CHAR(es.schedule_date, 'YYYY-MM-DD'),
			es.is_day_off,
			es.created_at
		FROM employee_schedules es
		INNER JOIN employees e ON e.id = es.employee_id AND e.company_id = es.company_id
		INNER JOIN shifts s ON s.id = es.shift_id AND s.company_id = es.company_id
		WHERE %s
		ORDER BY es.schedule_date ASC, e.full_name ASC
	`, strings.Join(conditions, " AND "))

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list schedules: %w", err)
	}
	defer rows.Close()

	return scanSchedules(rows)
}

type attendanceRowScanner interface {
	Scan(dest ...any) error
}

func scanAttendance(row attendanceRowScanner) (*domain.Attendance, error) {
	var att domain.Attendance
	err := row.Scan(
		&att.ID,
		&att.CompanyID,
		&att.EmployeeID,
		&att.EmployeeNIK,
		&att.EmployeeName,
		&att.AttendanceDate,
		&att.ClockIn,
		&att.ClockOut,
		&att.ClockInLatitude,
		&att.ClockInLongitude,
		&att.ClockInPhotoURL,
		&att.ClockOutLatitude,
		&att.ClockOutLongitude,
		&att.ClockOutPhotoURL,
		&att.SimilarityScore,
		&att.Status,
		&att.Notes,
		&att.CorrectedAt,
		&att.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &att, nil
}

func scanCorrection(row attendanceRowScanner) (*domain.AttendanceCorrection, error) {
	var corr domain.AttendanceCorrection
	err := row.Scan(
		&corr.ID,
		&corr.CompanyID,
		&corr.AttendanceID,
		&corr.AttendanceDate,
		&corr.AttendanceStatus,
		&corr.EmployeeID,
		&corr.EmployeeNIK,
		&corr.EmployeeName,
		&corr.EmployeeReportsToID,
		&corr.ProposedClockIn,
		&corr.ProposedClockOut,
		&corr.Reason,
		&corr.Status,
		&corr.ApprovedBy,
		&corr.ApprovedByName,
		&corr.ActionAt,
		&corr.ReviewNote,
		&corr.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &corr, nil
}

func scanSchedules(rows pgx.Rows) ([]domain.EmployeeSchedule, error) {
	items := make([]domain.EmployeeSchedule, 0)
	for rows.Next() {
		var item domain.EmployeeSchedule
		if err := rows.Scan(
			&item.ID,
			&item.CompanyID,
			&item.EmployeeID,
			&item.EmployeeNIK,
			&item.EmployeeName,
			&item.ShiftID,
			&item.ShiftName,
			&item.StartTime,
			&item.EndTime,
			&item.ScheduleDate,
			&item.IsDayOff,
			&item.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan employee schedule: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate employee schedules: %w", err)
	}
	return items, nil
}

func normalizeAttendancePage(limit, offset int) (int, int) {
	if limit <= 0 {
		limit = defaultAttendanceLimit
	} else if limit > maxAttendanceLimit {
		limit = maxAttendanceLimit
	}
	if offset < 0 {
		offset = 0
	}
	return limit, offset
}
