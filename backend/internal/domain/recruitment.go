package domain

import (
	"context"
	"errors"
	"io"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	ManpowerStatusPending  = "PENDING"
	ManpowerStatusApproved = "APPROVED"
	ManpowerStatusRejected = "REJECTED"
)

const (
	StageApplied   = "APPLIED"
	StageScreening = "SCREENING"
	StageInterview = "INTERVIEW"
	StageOffering  = "OFFERING"
	StageHired     = "HIRED"
	StageRejected  = "REJECTED"
)

const MaxResumeBytes = 5 * 1024 * 1024

// OnboardedGraceDays controls how long converted applicants stay visible on the default board.
const OnboardedGraceDays = 7

const (
	ApplicantConvertedRecent = "recent"
	ApplicantConvertedAll    = "all"
)

const (
	ProfileSourceManual = "MANUAL"
	ProfileSourceCVAI   = "CV_AI"
)

var ValidApplicantStages = []string{
	StageApplied,
	StageScreening,
	StageInterview,
	StageOffering,
	StageHired,
	StageRejected,
}

var (
	ErrManpowerRequestNotFound      = errors.New("manpower request not found")
	ErrManpowerAlreadyReviewed      = errors.New("manpower request has already been reviewed")
	ErrManpowerNotApproved          = errors.New("only approved manpower requests can be published")
	ErrManpowerNotAllowed           = errors.New("reviewer is not authorized to review this manpower request")
	ErrManpowerSelfReview           = errors.New("cannot review your own manpower request")
	ErrManpowerQuotaFull            = errors.New("this vacancy has reached its approved headcount quota")
	ErrPositionNotFound             = errors.New("position not found in this company")
	ErrVacancyNotAvailable          = errors.New("job vacancy is not open or published")
	ErrApplicantNotFound            = errors.New("applicant not found")
	ErrApplicantResumeMissing       = errors.New("applicant resume is missing")
	ErrApplicantOfferingMissing     = errors.New("applicant offering letter has not been generated yet")
	ErrApplicantRejectedForOffering = errors.New("cannot generate offering letter for a rejected applicant")
	ErrApplicantNotHired            = errors.New("applicant must be in HIRED stage before converting to employee")
	ErrApplicantAlreadyConverted    = errors.New("applicant has already been converted to an employee")
	ErrInvalidStageTransition       = errors.New("invalid applicant stage transition")
)

func IsValidApplicantStage(stage string) bool {
	return slices.Contains(ValidApplicantStages, strings.ToUpper(strings.TrimSpace(stage)))
}

// CanTransitionApplicantStage enforces valid recruitment pipeline progression while allowing Kanban movement before HIRED.
func CanTransitionApplicantStage(fromStage, toStage string) bool {
	from := strings.ToUpper(strings.TrimSpace(fromStage))
	to := strings.ToUpper(strings.TrimSpace(toStage))
	if from == to {
		return true
	}
	switch from {
	case StageApplied, StageScreening:
		return to == StageApplied || to == StageScreening || to == StageInterview || to == StageOffering || to == StageRejected
	case StageInterview:
		return to == StageScreening || to == StageInterview || to == StageOffering || to == StageHired || to == StageRejected
	case StageOffering:
		return to == StageInterview || to == StageOffering || to == StageHired || to == StageRejected
	case StageHired, StageRejected:
		return false
	default:
		return false
	}
}

// CanAdvanceStageToOffering checks whether an applicant is still before the offering stage.
func CanAdvanceStageToOffering(stage string) bool {
	switch strings.ToUpper(strings.TrimSpace(stage)) {
	case StageApplied, StageScreening, StageInterview:
		return true
	default:
		return false
	}
}

type ManpowerRequest struct {
	ID                 uuid.UUID  `json:"id"`
	CompanyID          uuid.UUID  `json:"company_id"`
	RequestedBy        uuid.UUID  `json:"requested_by"`
	RequestedByName    string     `json:"requested_by_name,omitempty"`
	RequesterManagerID *uuid.UUID `json:"-"`
	// computed per caller in usecase; manager name comes from the list select
	RequesterManagerName *string `json:"requester_manager_name"`
	ApprovalPolicy       string  `json:"approval_policy,omitempty"`
	CanReview            bool    `json:"can_review"`
	PositionID         uuid.UUID  `json:"position_id"`
	PositionName       string     `json:"position_name,omitempty"`
	DepartmentID       uuid.UUID  `json:"department_id,omitempty"`
	DepartmentName     string     `json:"department_name,omitempty"`
	Headcount          int        `json:"headcount"`
	Reason             string     `json:"reason"`
	JobTitle           *string    `json:"job_title"`
	JobDescription     *string    `json:"job_description"`
	IsPublished        bool       `json:"is_published"`
	Status             string     `json:"status"`
	ApprovedBy         *uuid.UUID `json:"approved_by"`
	ApprovedByName     *string    `json:"approved_by_name,omitempty"`
	ActionAt           *time.Time `json:"action_at"`
	ReviewNote         *string    `json:"review_note"`
	ApplicantCount     int        `json:"applicant_count"`
	HiredCount         int        `json:"hired_count"`
	CreatedAt          time.Time  `json:"created_at"`
}

type PublicCompanyProfile struct {
	Name       string  `json:"name"`
	Code       string  `json:"code"`
	LogoURL    *string `json:"logo_url"`
	BrandColor *string `json:"brand_color"`
}

type PublicVacancy struct {
	ID             uuid.UUID `json:"id"`
	PositionID     uuid.UUID `json:"position_id"`
	PositionName   string    `json:"position_name"`
	DepartmentName string    `json:"department_name"`
	JobTitle       string    `json:"job_title"`
	JobDescription *string   `json:"job_description"`
	Headcount      int       `json:"headcount"`
	ApplicantCount int       `json:"applicant_count"`
	HiredCount     int       `json:"hired_count"`
	RemainingQuota int       `json:"remaining_quota"`
	CreatedAt      time.Time `json:"created_at"`
}

type PublicCareersResponse struct {
	Company   PublicCompanyProfile `json:"company"`
	Vacancies []PublicVacancy      `json:"vacancies"`
}

type ApplicantOffer struct {
	PositionTitle        string    `json:"position_title"`
	BasicSalary          float64   `json:"basic_salary"`
	FixedAllowance       float64   `json:"fixed_allowance"`
	StartDate            string    `json:"start_date"`
	ConfirmationDeadline string    `json:"confirmation_deadline"`
	Notes                *string   `json:"notes"`
	GeneratedAt          time.Time `json:"generated_at"`
}

type ApplicantProfile struct {
	Headline        *string            `json:"headline"`
	Location        *string            `json:"location"`
	LinkedInURL     *string            `json:"linkedin_url"`
	GitHubURL       *string            `json:"github_url"`
	PortfolioURL    *string            `json:"portfolio_url"`
	YearsExperience *float64           `json:"years_experience"`
	Skills          []string           `json:"skills"`
	Education       []CVEducationItem  `json:"education"`
	Experience      []CVExperienceItem `json:"experience"`
	Summary         *string            `json:"summary"`
	Source          *string            `json:"source"`
}

type Applicant struct {
	ID                  uuid.UUID         `json:"id"`
	CompanyID           uuid.UUID         `json:"company_id"`
	ManpowerRequestID   *uuid.UUID        `json:"manpower_request_id"`
	JobTitle            *string           `json:"job_title,omitempty"`
	PositionName        *string           `json:"position_name,omitempty"`
	FullName            string            `json:"full_name"`
	Email               string            `json:"email"`
	Phone               string            `json:"phone"`
	ResumeURL           string            `json:"resume_url"`
	Stage               string            `json:"stage"`
	Notes               *string           `json:"notes"`
	OfferingLetterURL   *string           `json:"offering_letter_url"`
	VerificationCode    *string           `json:"verification_code,omitempty"`
	Offer               *ApplicantOffer   `json:"offer"`
	Profile             *ApplicantProfile `json:"profile"`
	ConvertedEmployeeID *uuid.UUID        `json:"converted_employee_id"`
	ConvertedAt         *time.Time        `json:"converted_at"`
	CreatedAt           time.Time         `json:"created_at"`
	UpdatedAt           time.Time         `json:"updated_at"`
}

type ApplicantFileURL struct {
	URL       string `json:"url"`
	ExpiresIn int64  `json:"expires_in"`
}

type GenerateOfferingResult struct {
	Applicant         *Applicant `json:"applicant"`
	OfferingLetterURL string     `json:"offering_letter_url"`
	ExpiresIn         int64      `json:"expires_in"`
}

type ConvertToEmployeeResult struct {
	Applicant      *Applicant      `json:"applicant"`
	Employee       *EmployeeDetail `json:"employee"`
	AccountCreated bool            `json:"account_created"`
}

type ManpowerRequestFilter struct {
	Status string
}

type ApplicantFilter struct {
	ManpowerRequestID *uuid.UUID
	Stage             string
	Search            string
	Converted         string
}

type ApplicantListResult struct {
	Items                []Applicant `json:"items"`
	HiddenOnboardedCount int         `json:"hidden_onboarded_count"`
}

type CreateManpowerRequestInput struct {
	PositionID     uuid.UUID
	Headcount      int
	Reason         string
	JobTitle       *string
	JobDescription *string
}

type ReviewManpowerRequestInput struct {
	Decision   string
	ReviewNote *string
}

type PublishManpowerRequestInput struct {
	IsPublished    bool
	JobTitle       *string
	JobDescription *string
}

type CVParseInput struct {
	FileBytes   []byte
	ContentType string
	Lang        string
}

type CVEducationItem struct {
	Institution *string `json:"institution"`
	Degree      *string `json:"degree"`
	Field       *string `json:"field"`
	StartYear   *string `json:"start_year"`
	EndYear     *string `json:"end_year"`
}

type CVExperienceItem struct {
	Company     *string `json:"company"`
	Title       *string `json:"title"`
	Start       *string `json:"start"`
	End         *string `json:"end"`
	Description *string `json:"description"`
}

type CVConfidence struct {
	Overall float64 `json:"overall"`
}

type CVProfile struct {
	FullName        *string            `json:"full_name"`
	Email           *string            `json:"email"`
	Phone           *string            `json:"phone"`
	Location        *string            `json:"location"`
	Headline        *string            `json:"headline"`
	Summary         *string            `json:"summary"`
	YearsExperience *float64           `json:"years_experience"`
	LinkedInURL     *string            `json:"linkedin_url"`
	GitHubURL       *string            `json:"github_url"`
	PortfolioURL    *string            `json:"portfolio_url"`
	Skills          []string           `json:"skills"`
	Education       []CVEducationItem  `json:"education"`
	Experience      []CVExperienceItem `json:"experience"`
	Languages       []string           `json:"languages"`
	Confidence      CVConfidence       `json:"confidence"`
	TextExtracted   bool               `json:"text_extracted"`
	TextTruncated   bool               `json:"text_truncated"`
}

type AITokenUsage struct {
	PromptTokens     int `json:"prompt_tokens"`
	CompletionTokens int `json:"completion_tokens"`
	TotalTokens      int `json:"total_tokens"`
}

type CVExtractResult struct {
	Profile      CVProfile    `json:"profile"`
	Usage        AITokenUsage `json:"usage"`
	ModelUsed    string       `json:"model_used"`
	FallbackUsed bool         `json:"fallback_used"`
}

type CVParserService interface {
	ExtractCV(ctx context.Context, fileBytes []byte, contentType, lang string) (*CVExtractResult, error)
}

type ApplyPublicJobInput struct {
	ManpowerRequestID  uuid.UUID
	FullName           string
	Email              string
	Phone              string
	Notes              *string
	Headline           *string
	Location           *string
	LinkedInURL        *string
	GitHubURL          *string
	PortfolioURL       *string
	YearsExperienceRaw *string
	SkillsRaw          *string
	Summary            *string
	EducationRaw       *string
	ExperienceRaw      *string
	ProfileSource      *string
	FileContent        io.Reader
	FileSize           int64
	ContentType        string
	OriginalFilename   string
}

type UpdateApplicantStageInput struct {
	Stage string
	Notes *string
}

type GenerateOfferingInput struct {
	PositionTitle        string
	StartDate            string
	BasicSalary          float64
	FixedAllowance       float64
	ConfirmationDeadline string
	Notes                *string
}

type SaveOfferingLetterInput struct {
	OfferingKey          string
	VerificationCode     string
	PositionTitle        string
	BasicSalary          float64
	FixedAllowance       float64
	StartDate            string
	ConfirmationDeadline string
	Notes                *string
	GeneratedAt          time.Time
	PromoteToOffering    bool
}

type ConvertToEmployeeInput struct {
	NIK              string
	Email            string
	BranchID         uuid.UUID
	DepartmentID     uuid.UUID
	PositionID       uuid.UUID
	ShiftID          uuid.UUID
	ReportsToID      *uuid.UUID
	JoinDate         string
	EmploymentStatus string
	BasicSalary      *float64
	FixedAllowance   *float64
	PtkpStatus       string
	InitialPassword  string
}

type RecruitmentRepository interface {
	GetCompanyByCode(ctx context.Context, code string) (*Company, error)
	GetManpowerApprovalPolicy(ctx context.Context, companyID uuid.UUID) (string, error)
	PositionExistsInCompany(ctx context.Context, companyID, positionID uuid.UUID) (bool, error)

	ListManpowerRequests(ctx context.Context, companyID uuid.UUID, filter ManpowerRequestFilter) ([]ManpowerRequest, error)
	GetManpowerRequestByID(ctx context.Context, companyID, requestID uuid.UUID) (*ManpowerRequest, error)
	CreateManpowerRequest(ctx context.Context, req *ManpowerRequest) (*ManpowerRequest, error)
	ReviewManpowerRequest(ctx context.Context, companyID, requestID, approverEmployeeID uuid.UUID, status string, reviewNote *string) (*ManpowerRequest, error)
	UpdateManpowerPublish(ctx context.Context, companyID, requestID uuid.UUID, isPublished bool, jobTitle, jobDescription *string) (*ManpowerRequest, error)

	ListPublicVacancies(ctx context.Context, companyID uuid.UUID) ([]PublicVacancy, error)
	GetPublishedVacancyByID(ctx context.Context, companyID, requestID uuid.UUID) (*PublicVacancy, error)

	ListApplicants(ctx context.Context, companyID uuid.UUID, filter ApplicantFilter) (*ApplicantListResult, error)
	GetApplicantByID(ctx context.Context, companyID, applicantID uuid.UUID) (*Applicant, error)
	CreateApplicant(ctx context.Context, applicant *Applicant) (*Applicant, error)
	UpdateApplicantStage(ctx context.Context, companyID, applicantID uuid.UUID, stage string, notes *string) (*Applicant, error)
	SaveOfferingLetter(ctx context.Context, companyID, applicantID uuid.UUID, input SaveOfferingLetterInput) (*Applicant, error)
	ConvertApplicantToEmployeeTx(ctx context.Context, companyID, applicantID uuid.UUID, input ConvertToEmployeeInput, passwordHash string, periodYear int) (*Applicant, uuid.UUID, bool, error)
}

type RecruitmentUsecase interface {
	GetPublicCareers(ctx context.Context, companyCode string) (*PublicCareersResponse, error)
	VerifyPublicCareersOpen(ctx context.Context, companyCode string) error
	ParsePublicCV(ctx context.Context, companyCode string, input CVParseInput) (*CVExtractResult, error)
	ApplyPublicJob(ctx context.Context, companyCode string, input ApplyPublicJobInput) (*Applicant, error)

	ListManpowerRequests(ctx context.Context, filter ManpowerRequestFilter) ([]ManpowerRequest, error)
	CreateManpowerRequest(ctx context.Context, input CreateManpowerRequestInput) (*ManpowerRequest, error)
	ReviewManpowerRequest(ctx context.Context, requestID uuid.UUID, input ReviewManpowerRequestInput) (*ManpowerRequest, error)
	PublishManpowerRequest(ctx context.Context, requestID uuid.UUID, input PublishManpowerRequestInput) (*ManpowerRequest, error)

	ListApplicants(ctx context.Context, filter ApplicantFilter) (*ApplicantListResult, error)
	GetApplicantResumeURL(ctx context.Context, applicantID uuid.UUID) (*ApplicantFileURL, error)
	GetApplicantOfferingLetterURL(ctx context.Context, applicantID uuid.UUID) (*ApplicantFileURL, error)
	UpdateApplicantStage(ctx context.Context, applicantID uuid.UUID, input UpdateApplicantStageInput) (*Applicant, error)
	GenerateOfferingLetter(ctx context.Context, applicantID uuid.UUID, input GenerateOfferingInput) (*GenerateOfferingResult, error)
	ConvertToEmployee(ctx context.Context, applicantID uuid.UUID, input ConvertToEmployeeInput) (*ConvertToEmployeeResult, error)
}
