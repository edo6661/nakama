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
	maxOffboardingReasonRunes    = 1000
	maxOffboardingClearanceItems = 50
	maxClearanceKeyRunes         = 64
	maxClearanceLabelRunes       = 150
	maxClearanceNoteRunes        = 500
)

type OffboardingUsecase struct {
	repo         domain.OffboardingRepository
	employeeRepo domain.EmployeeRepository
	audit        domain.AuditService
	notifier     domain.NotificationService
}

var _ domain.OffboardingUsecase = (*OffboardingUsecase)(nil)

func NewOffboardingUsecase(
	repo domain.OffboardingRepository,
	employeeRepo domain.EmployeeRepository,
	audit domain.AuditService,
	notifier domain.NotificationService,
) *OffboardingUsecase {
	return &OffboardingUsecase{
		repo:         repo,
		employeeRepo: employeeRepo,
		audit:        audit,
		notifier:     notifier,
	}
}

func (u *OffboardingUsecase) SubmitRequest(
	ctx context.Context,
	input domain.CreateOffboardingRequestInput,
) (*domain.OffboardingRequest, error) {
	companyID, me, err := u.requireEmployeeActor(ctx)
	if err != nil {
		return nil, err
	}
	if me.Status == domain.EmployeeStatusResigned || me.Status == domain.EmployeeStatusTerminated {
		return nil, domain.ErrOffboardingForbidden
	}

	fields := make(map[string]string)
	resignDateStr := strings.TrimSpace(input.ResignationDate)
	lastDayStr := strings.TrimSpace(input.LastWorkingDay)
	reason := strings.TrimSpace(input.Reason)

	resignDate, err := time.Parse("2006-01-02", resignDateStr)
	if err != nil {
		fields["resignation_date"] = "must be YYYY-MM-DD"
	}

	lastDay, err := time.Parse("2006-01-02", lastDayStr)
	if err != nil {
		fields["last_working_day"] = "must be YYYY-MM-DD"
	}

	if len(fields) == 0 && lastDay.Before(resignDate) {
		fields["last_working_day"] = "must be on or after resignation_date"
	}

	if reason == "" {
		fields["reason"] = "required"
	} else if utf8.RuneCountInString(reason) > maxOffboardingReasonRunes {
		fields["reason"] = fmt.Sprintf("must be at most %d characters", maxOffboardingReasonRunes)
	}

	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	hasActive, err := u.repo.HasActiveRequest(ctx, companyID, me.ID)
	if err != nil {
		return nil, err
	}
	if hasActive {
		return nil, domain.ErrOffboardingActiveExists
	}

	created, err := u.repo.Create(ctx, &domain.OffboardingRequest{
		CompanyID:       companyID,
		EmployeeID:      me.ID,
		ResignationDate: resignDateStr,
		LastWorkingDay:  lastDayStr,
		Reason:          reason,
		Status:          domain.OffboardingStatusPending,
		ClearanceItems:  defaultOffboardingClearance(),
	})
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "SUBMIT_OFFBOARDING_REQUEST", "offboarding_requests", created.ID, map[string]any{
		"employee_id":      me.ID.String(),
		"resignation_date": created.ResignationDate,
		"last_working_day": created.LastWorkingDay,
	})
	u.notifyOffboardingSubmitted(ctx, companyID, me, created)

	return created, nil
}

func (u *OffboardingUsecase) ListMyRequests(ctx context.Context) ([]domain.OffboardingRequest, error) {
	companyID, me, err := u.requireEmployeeActor(ctx)
	if err != nil {
		return nil, err
	}
	return u.repo.ListByEmployee(ctx, companyID, me.ID)
}

func (u *OffboardingUsecase) CancelRequest(ctx context.Context, requestID uuid.UUID) (*domain.OffboardingRequest, error) {
	companyID, me, err := u.requireEmployeeActor(ctx)
	if err != nil {
		return nil, err
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrOffboardingNotFound
	}

	req, err := u.repo.GetByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if req.EmployeeID != me.ID {
		return nil, domain.ErrOffboardingOwnerMismatch
	}
	if req.Status != domain.OffboardingStatusPending {
		return nil, domain.ErrOffboardingNotPending
	}

	cancelled, err := u.repo.UpdateReview(ctx, companyID, requestID, domain.OffboardingStatusCancelled, nil, nil)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "CANCEL_OFFBOARDING_REQUEST", "offboarding_requests", cancelled.ID, map[string]any{
		"status": cancelled.Status,
	})
	return cancelled, nil
}

func (u *OffboardingUsecase) ListRequests(ctx context.Context, filter domain.OffboardingFilter) ([]domain.OffboardingRequest, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}

	if status := strings.ToUpper(strings.TrimSpace(filter.Status)); status != "" {
		if !isValidOffboardingStatus(status) {
			return nil, validationErr(map[string]string{"status": "invalid offboarding status"})
		}
		filter.Status = status
	} else {
		filter.Status = ""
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
		return nil, domain.ErrOffboardingForbidden
	}

	return u.repo.ListQueue(ctx, companyID, reviewerEmployeeID, isHC, filter)
}

func (u *OffboardingUsecase) ReviewRequest(
	ctx context.Context,
	requestID uuid.UUID,
	input domain.ReviewOffboardingInput,
) (*domain.OffboardingRequest, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrOffboardingNotFound
	}

	decision := strings.ToUpper(strings.TrimSpace(input.Decision))
	if decision != domain.OffboardingStatusApproved && decision != domain.OffboardingStatusRejected {
		return nil, validationErr(map[string]string{
			"decision": "must be APPROVED or REJECTED",
		})
	}

	// validate review_note before state checks so errors remain deterministic
	reviewNote, noteFields := normalizeReviewNote(decision == domain.OffboardingStatusRejected, input.ReviewNote)
	if noteFields != nil {
		return nil, validationErr(noteFields)
	}

	req, err := u.repo.GetByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if req.Status != domain.OffboardingStatusPending {
		return nil, domain.ErrOffboardingNotPending
	}

	var reviewerEmployeeID *uuid.UUID
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err == nil && me != nil {
		if req.EmployeeID == me.ID {
			return nil, domain.ErrOffboardingSelfReview
		}
		reviewerEmployeeID = &me.ID
	} else if err != nil && !errors.Is(err, domain.ErrEmployeeNotFound) {
		return nil, err
	}

	isDirectManager := me != nil && req.EmployeeReportsToID != nil && *req.EmployeeReportsToID == me.ID
	if claims.Role != domain.RoleHC && !isDirectManager {
		return nil, domain.ErrOffboardingForbidden
	}

	reviewed, err := u.repo.UpdateReview(ctx, companyID, requestID, decision, reviewerEmployeeID, reviewNote)
	if err != nil {
		return nil, err
	}

	action := "APPROVE_OFFBOARDING_REQUEST"
	if decision == domain.OffboardingStatusRejected {
		action = "REJECT_OFFBOARDING_REQUEST"
	}
	auditPayload := map[string]any{
		"employee_id": req.EmployeeID.String(),
		"status":      reviewed.Status,
	}
	if reviewNote != nil {
		auditPayload["review_note"] = *reviewNote
	}
	u.recordAudit(ctx, action, "offboarding_requests", reviewed.ID, auditPayload)
	u.notifyOffboardingReviewed(ctx, companyID, reviewed)

	return reviewed, nil
}

func (u *OffboardingUsecase) UpdateClearance(
	ctx context.Context,
	requestID uuid.UUID,
	input domain.UpdateOffboardingClearanceInput,
) (*domain.OffboardingRequest, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}
	if claims.Role != domain.RoleHC {
		return nil, domain.ErrOffboardingForbidden
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrOffboardingNotFound
	}

	sanitized, fields := validateClearanceItems(input.ClearanceItems)
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	req, err := u.repo.GetByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if req.Status != domain.OffboardingStatusPending && req.Status != domain.OffboardingStatusApproved {
		return nil, domain.ErrOffboardingClearanceLocked
	}

	updated, err := u.repo.UpdateClearance(ctx, companyID, requestID, sanitized)
	if err != nil {
		return nil, err
	}

	doneCount := 0
	for _, item := range updated.ClearanceItems {
		if item.Done {
			doneCount++
		}
	}
	u.recordAudit(ctx, "UPDATE_OFFBOARDING_CLEARANCE", "offboarding_requests", updated.ID, map[string]any{
		"employee_id": req.EmployeeID.String(),
		"total_items": len(updated.ClearanceItems),
		"done_items":  doneCount,
	})

	return updated, nil
}

func (u *OffboardingUsecase) CompleteRequest(ctx context.Context, requestID uuid.UUID) (*domain.OffboardingRequest, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return nil, err
	}
	if claims.Role != domain.RoleHC {
		return nil, domain.ErrOffboardingForbidden
	}
	if requestID == uuid.Nil {
		return nil, domain.ErrOffboardingNotFound
	}

	req, err := u.repo.GetByID(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}
	if req.Status != domain.OffboardingStatusApproved {
		return nil, domain.ErrOffboardingNotApproved
	}

	completed, err := u.repo.CompleteTx(ctx, companyID, requestID)
	if err != nil {
		return nil, err
	}

	u.recordAudit(ctx, "COMPLETE_OFFBOARDING", "offboarding_requests", completed.ID, map[string]any{
		"employee_id":     completed.EmployeeID.String(),
		"employee_status": domain.EmployeeStatusResigned,
	})
	u.notifyOffboardingCompleted(ctx, companyID, completed)

	return completed, nil
}

func (u *OffboardingUsecase) requireEmployeeActor(ctx context.Context) (uuid.UUID, *domain.EmployeeDetail, error) {
	companyID, claims, err := requireTenantClaims(ctx)
	if err != nil {
		return uuid.Nil, nil, err
	}
	me, err := u.employeeRepo.GetEmployeeByUserID(ctx, companyID, claims.UserID)
	if err != nil {
		return uuid.Nil, nil, err
	}
	return companyID, me, nil
}

func (u *OffboardingUsecase) recordAudit(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) {
	if u.audit == nil {
		return
	}
	_ = u.audit.Record(ctx, action, entity, entityID, payload)
}

func (u *OffboardingUsecase) notifyOffboardingSubmitted(
	ctx context.Context,
	companyID uuid.UUID,
	emp *domain.EmployeeDetail,
	req *domain.OffboardingRequest,
) {
	if u.notifier == nil {
		return
	}
	linkPath := "/offboarding"
	title := "New Resignation Request"
	msg := fmt.Sprintf("%s submitted a resignation request (last working day: %s).", emp.FullName, req.LastWorkingDay)

	if emp.ReportsToID != nil {
		mgr, err := u.employeeRepo.GetEmployeeByID(ctx, companyID, *emp.ReportsToID, false)
		if err == nil && mgr != nil && mgr.UserID != uuid.Nil && mgr.UserID != emp.UserID {
			_, _ = u.notifier.Notify(ctx, domain.CreateNotificationInput{
				CompanyID: companyID,
				UserID:    mgr.UserID,
				Title:     title,
				Message:   msg,
				Type:      domain.NotificationTypeOffboardingSubmitted,
				LinkPath:  &linkPath,
			})
		}
	}

	_ = u.notifier.NotifyRole(ctx, companyID, domain.RoleHC, &emp.UserID, title, msg, domain.NotificationTypeOffboardingSubmitted, &linkPath)
}

func (u *OffboardingUsecase) notifyOffboardingReviewed(
	ctx context.Context,
	companyID uuid.UUID,
	req *domain.OffboardingRequest,
) {
	if u.notifier == nil || req.EmployeeUserID == uuid.Nil {
		return
	}
	linkPath := "/offboarding"
	title := "Resignation Request Approved"
	msg := fmt.Sprintf("Your resignation request (last working day: %s) has been approved.", req.LastWorkingDay)
	if req.Status == domain.OffboardingStatusRejected {
		title = "Resignation Request Rejected"
		msg = fmt.Sprintf("Your resignation request (last working day: %s) was rejected.%s", req.LastWorkingDay, reviewNoteForNotification(req.ReviewNote))
	}
	_, _ = u.notifier.Notify(ctx, domain.CreateNotificationInput{
		CompanyID: companyID,
		UserID:    req.EmployeeUserID,
		Title:     title,
		Message:   msg,
		Type:      domain.NotificationTypeOffboardingReviewed,
		LinkPath:  &linkPath,
	})
}

func (u *OffboardingUsecase) notifyOffboardingCompleted(
	ctx context.Context,
	companyID uuid.UUID,
	req *domain.OffboardingRequest,
) {
	if u.notifier == nil || req.EmployeeUserID == uuid.Nil {
		return
	}
	linkPath := "/offboarding"
	_, _ = u.notifier.Notify(ctx, domain.CreateNotificationInput{
		CompanyID: companyID,
		UserID:    req.EmployeeUserID,
		Title:     "Offboarding Completed",
		Message:   "Your offboarding process has been completed and your account status is now RESIGNED.",
		Type:      domain.NotificationTypeOffboardingCompleted,
		LinkPath:  &linkPath,
	})
}

func validateClearanceItems(items []domain.ClearanceItem) ([]domain.ClearanceItem, map[string]string) {
	if items == nil {
		return nil, map[string]string{"clearance_items": "required"}
	}
	if len(items) > maxOffboardingClearanceItems {
		return nil, map[string]string{"clearance_items": fmt.Sprintf("must be at most %d items", maxOffboardingClearanceItems)}
	}
	sanitized := make([]domain.ClearanceItem, 0, len(items))
	seen := make(map[string]struct{}, len(items))
	for i, item := range items {
		key := strings.TrimSpace(item.Key)
		label := strings.TrimSpace(item.Label)
		note := strings.TrimSpace(item.Note)
		if key == "" || utf8.RuneCountInString(key) > maxClearanceKeyRunes {
			return nil, map[string]string{"clearance_items": fmt.Sprintf("item %d key must be 1-%d characters", i+1, maxClearanceKeyRunes)}
		}
		if _, dup := seen[key]; dup {
			return nil, map[string]string{"clearance_items": fmt.Sprintf("duplicate key %q", key)}
		}
		seen[key] = struct{}{}
		if label == "" || utf8.RuneCountInString(label) > maxClearanceLabelRunes {
			return nil, map[string]string{"clearance_items": fmt.Sprintf("item %d label must be 1-%d characters", i+1, maxClearanceLabelRunes)}
		}
		if utf8.RuneCountInString(note) > maxClearanceNoteRunes {
			return nil, map[string]string{"clearance_items": fmt.Sprintf("item %d note must be at most %d characters", i+1, maxClearanceNoteRunes)}
		}
		sanitized = append(sanitized, domain.ClearanceItem{
			Key:   key,
			Label: label,
			Done:  item.Done,
			Note:  note,
		})
	}
	return sanitized, nil
}

func isValidOffboardingStatus(status string) bool {
	switch status {
	case domain.OffboardingStatusPending,
		domain.OffboardingStatusApproved,
		domain.OffboardingStatusRejected,
		domain.OffboardingStatusCancelled,
		domain.OffboardingStatusCompleted:
		return true
	default:
		return false
	}
}

func defaultOffboardingClearance() []domain.ClearanceItem {
	return []domain.ClearanceItem{
		{Key: "laptop_return", Label: "Return company laptop & charger", Done: false},
		{Key: "id_card_return", Label: "Return office access card & ID badge", Done: false},
		{Key: "knowledge_transfer", Label: "Complete handover & knowledge transfer", Done: false},
		{Key: "email_revocation", Label: "Revoke corporate email & SaaS access", Done: false},
	}
}
