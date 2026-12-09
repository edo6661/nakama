package domain

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
)

const (
	OffboardingStatusPending   = "PENDING"
	OffboardingStatusApproved  = "APPROVED"
	OffboardingStatusRejected  = "REJECTED"
	OffboardingStatusCancelled = "CANCELLED"
	OffboardingStatusCompleted = "COMPLETED"
)

var (
	ErrOffboardingNotFound        = errors.New("offboarding request not found")
	ErrOffboardingActiveExists    = errors.New("an active offboarding request already exists")
	ErrOffboardingNotPending      = errors.New("offboarding request is not in pending status")
	ErrOffboardingNotApproved     = errors.New("offboarding request must be approved before completion")
	ErrOffboardingClearanceLocked = errors.New("clearance checklist can only be updated while request is pending or approved")
	ErrOffboardingSelfReview      = errors.New("cannot review your own offboarding request")
	ErrOffboardingForbidden       = errors.New("not authorized to access or review this offboarding request")
	ErrOffboardingOwnerMismatch   = errors.New("cannot cancel another employee's offboarding request")
)

type ClearanceItem struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Done  bool   `json:"done"`
	Note  string `json:"note,omitempty"`
}

type OffboardingRequest struct {
	ID                  uuid.UUID       `json:"id"`
	CompanyID           uuid.UUID       `json:"company_id"`
	EmployeeID          uuid.UUID       `json:"employee_id"`
	EmployeeName        string          `json:"employee_name,omitempty"`
	EmployeeNIK         string          `json:"employee_nik,omitempty"`
	EmployeeUserID      uuid.UUID       `json:"-"`
	EmployeeReportsToID *uuid.UUID      `json:"-"`
	DepartmentName      string          `json:"department_name,omitempty"`
	PositionName        string          `json:"position_name,omitempty"`
	ResignationDate     string          `json:"resignation_date"`
	LastWorkingDay      string          `json:"last_working_day"`
	Reason              string          `json:"reason"`
	Status              string          `json:"status"`
	ReviewNote          *string         `json:"review_note"`
	ReviewedBy          *uuid.UUID      `json:"reviewed_by"`
	ReviewerName        *string         `json:"reviewer_name,omitempty"`
	ReviewedAt          *time.Time      `json:"reviewed_at"`
	ClearanceItems      []ClearanceItem `json:"clearance_items"`
	CompletedAt         *time.Time      `json:"completed_at"`
	CreatedAt           time.Time       `json:"created_at"`
	UpdatedAt           time.Time       `json:"updated_at"`
}

type CreateOffboardingRequestInput struct {
	ResignationDate string `json:"resignation_date"`
	LastWorkingDay  string `json:"last_working_day"`
	Reason          string `json:"reason"`
}

type ReviewOffboardingInput struct {
	Decision   string  `json:"decision"`
	ReviewNote *string `json:"review_note"`
}

type UpdateOffboardingClearanceInput struct {
	ClearanceItems []ClearanceItem `json:"clearance_items"`
}

type OffboardingFilter struct {
	Status string
}

type OffboardingRepository interface {
	Create(ctx context.Context, req *OffboardingRequest) (*OffboardingRequest, error)
	GetByID(ctx context.Context, companyID, requestID uuid.UUID) (*OffboardingRequest, error)
	HasActiveRequest(ctx context.Context, companyID, employeeID uuid.UUID) (bool, error)
	ListByEmployee(ctx context.Context, companyID, employeeID uuid.UUID) ([]OffboardingRequest, error)
	ListQueue(ctx context.Context, companyID, reviewerEmployeeID uuid.UUID, isHC bool, filter OffboardingFilter) ([]OffboardingRequest, error)
	UpdateReview(ctx context.Context, companyID, requestID uuid.UUID, status string, reviewedBy *uuid.UUID, reviewNote *string) (*OffboardingRequest, error)
	UpdateClearance(ctx context.Context, companyID, requestID uuid.UUID, items []ClearanceItem) (*OffboardingRequest, error)
	CompleteTx(ctx context.Context, companyID, requestID uuid.UUID) (*OffboardingRequest, error)
}

type OffboardingUsecase interface {
	SubmitRequest(ctx context.Context, input CreateOffboardingRequestInput) (*OffboardingRequest, error)
	ListMyRequests(ctx context.Context) ([]OffboardingRequest, error)
	CancelRequest(ctx context.Context, requestID uuid.UUID) (*OffboardingRequest, error)
	ListRequests(ctx context.Context, filter OffboardingFilter) ([]OffboardingRequest, error)
	ReviewRequest(ctx context.Context, requestID uuid.UUID, input ReviewOffboardingInput) (*OffboardingRequest, error)
	UpdateClearance(ctx context.Context, requestID uuid.UUID, input UpdateOffboardingClearanceInput) (*OffboardingRequest, error)
	CompleteRequest(ctx context.Context, requestID uuid.UUID) (*OffboardingRequest, error)
}
