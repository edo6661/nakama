package usecase

import (
	"bytes"
	"context"
	"fmt"
	"math"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
	"golang.org/x/crypto/bcrypt"
)

const (
	defaultListLimit     = 20
	maxListLimit         = 100
	minAdminPasswordLen  = 8
	maxBcryptPasswordLen = 72

	defaultWorkDaysPerWeek         = 5
	defaultFaceSimilarityThreshold = 0.80
	defaultPayrollCutoffDay        = 25
	presignedCompanyLogoTTL        = 15 * time.Minute
)

// uppercase alphanumeric slug pattern (e.g. NAKAMA, PT-MAJU-01)
var companyCodePattern = regexp.MustCompile(`^[A-Z0-9]+(?:[-_][A-Z0-9]+)*$`)
var hexColorPattern = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)

type CompanyUsecase struct {
	repo    domain.CompanyRepository
	storage domain.StorageService
	audit   domain.AuditService
}

var _ domain.CompanyUsecase = (*CompanyUsecase)(nil)

func NewCompanyUsecase(repo domain.CompanyRepository, storage domain.StorageService, audit domain.AuditService) *CompanyUsecase {
	return &CompanyUsecase{
		repo:    repo,
		storage: storage,
		audit:   audit,
	}
}

func (u *CompanyUsecase) ListCompanies(ctx context.Context, search string, limit, offset int) (*domain.CompanyListResult, error) {
	if limit <= 0 {
		limit = defaultListLimit
	} else if limit > maxListLimit {
		limit = maxListLimit
	}
	if offset < 0 {
		offset = 0
	}

	items, total, err := u.repo.ListCompanies(ctx, strings.TrimSpace(search), limit, offset)
	if err != nil {
		return nil, err
	}

	return &domain.CompanyListResult{
		Items:  items,
		Total:  total,
		Limit:  limit,
		Offset: offset,
	}, nil
}

func (u *CompanyUsecase) GetCompanyByID(ctx context.Context, id uuid.UUID) (*domain.CompanyDetail, error) {
	if id == uuid.Nil {
		return nil, domain.ErrCompanyNotFound
	}
	return u.repo.GetCompanyByID(ctx, id)
}

func (u *CompanyUsecase) CreateCompany(ctx context.Context, input domain.CreateCompanyInput) (*domain.CompanyDetail, error) {
	fields := make(map[string]string)

	name, code, logoURL := validateCompanyIdentity(input.Name, input.Code, input.LogoURL, fields)
	adminEmail := validateEmail(input.AdminEmail, "admin_email", fields)
	validateAdminPassword(input.AdminPassword, fields)

	settings := domain.CompanySettings{
		WorkDaysPerWeek:         defaultWorkDaysPerWeek,
		FaceSimilarityThreshold: defaultFaceSimilarityThreshold,
		PayrollCutoffDay:        defaultPayrollCutoffDay,
		ManpowerApprovalPolicy:  domain.ManpowerPolicyDirectManager,
	}
	applyAndValidateSettings(
		&settings,
		input.WorkDaysPerWeek,
		input.FaceSimilarityThreshold,
		input.PayrollCutoffDay,
		input.ManpowerApprovalPolicy,
		fields,
	)

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	passwordHash, err := bcrypt.GenerateFromPassword([]byte(input.AdminPassword), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("hash admin password: %w", err)
	}

	company := &domain.Company{
		Name:    name,
		Code:    code,
		LogoURL: logoURL,
	}
	adminUser := &domain.User{
		Email: adminEmail,
	}

	detail, err := u.repo.CreateCompanyWithAdmin(ctx, company, &settings, adminUser, string(passwordHash))
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.RecordWithCompany(ctx, &detail.ID, "CREATE_COMPANY", "companies", detail.ID, map[string]any{
			"name":        detail.Name,
			"code":        detail.Code,
			"admin_email": adminEmail,
			"settings": map[string]any{
				"work_days_per_week":         detail.Settings.WorkDaysPerWeek,
				"face_similarity_threshold":  detail.Settings.FaceSimilarityThreshold,
				"payroll_cutoff_day":         detail.Settings.PayrollCutoffDay,
				"manpower_approval_policy":   detail.Settings.ManpowerApprovalPolicy,
			},
		})
	}

	return detail, nil
}

func (u *CompanyUsecase) UpdateCompany(ctx context.Context, id uuid.UUID, input domain.UpdateCompanyInput) (*domain.CompanyDetail, error) {
	if id == uuid.Nil {
		return nil, domain.ErrCompanyNotFound
	}

	existing, err := u.repo.GetCompanyByID(ctx, id)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	name, code, logoURL := validateCompanyIdentity(input.Name, input.Code, input.LogoURL, fields)
	// preserve existing logo_url when omitted (nil) on PUT
	if input.LogoURL == nil {
		logoURL = existing.LogoURL
	}

	settings := existing.Settings
	applyAndValidateSettings(
		&settings,
		input.WorkDaysPerWeek,
		input.FaceSimilarityThreshold,
		input.PayrollCutoffDay,
		input.ManpowerApprovalPolicy,
		fields,
	)

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	company := &domain.Company{
		ID:      id,
		Name:    name,
		Code:    code,
		LogoURL: logoURL,
	}

	updated, err := u.repo.UpdateCompanyAndSettings(ctx, company, &settings)
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.RecordWithCompany(ctx, &updated.ID, "UPDATE_COMPANY", "companies", updated.ID, map[string]any{
			"name": updated.Name,
			"code": updated.Code,
			"settings": map[string]any{
				"work_days_per_week":        updated.Settings.WorkDaysPerWeek,
				"face_similarity_threshold": updated.Settings.FaceSimilarityThreshold,
				"payroll_cutoff_day":        updated.Settings.PayrollCutoffDay,
				"manpower_approval_policy":  updated.Settings.ManpowerApprovalPolicy,
			},
		})
	}

	return updated, nil
}

func (u *CompanyUsecase) DeleteCompany(ctx context.Context, id uuid.UUID) error {
	if id == uuid.Nil {
		return domain.ErrCompanyNotFound
	}

	existing, err := u.repo.GetCompanyByID(ctx, id)
	if err != nil {
		return err
	}

	if err := u.repo.DeleteCompany(ctx, id); err != nil {
		return err
	}

	if u.audit != nil {
		// keep company_id nil so deletion audit survives ON DELETE CASCADE
		_ = u.audit.RecordWithCompany(ctx, nil, "DELETE_COMPANY", "companies", id, map[string]any{
			"deleted_company_id": id.String(),
			"name":               existing.Name,
			"code":               existing.Code,
		})
	}

	return nil
}

func (u *CompanyUsecase) GetCompanyProfile(ctx context.Context, companyID uuid.UUID) (*domain.CompanyDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	detail, err := u.repo.GetCompanyByID(ctx, companyID)
	if err != nil {
		return nil, err
	}
	u.presignCompanyLogo(ctx, detail)
	return detail, nil
}

func (u *CompanyUsecase) UpdateCompanyProfile(ctx context.Context, companyID uuid.UUID, input domain.UpdateCompanyProfileInput) (*domain.CompanyDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	fields := make(map[string]string)
	name := strings.TrimSpace(input.Name)
	if name == "" {
		fields["name"] = "required"
	} else if utf8.RuneCountInString(name) > 150 {
		fields["name"] = "must be at most 150 characters"
	}

	address := sanitizeOptionalProfileText(input.Address, "address", 500, fields)
	taxID := sanitizeOptionalProfileText(input.TaxID, "tax_id", 50, fields)
	signatoryName := sanitizeOptionalProfileText(input.SignatoryName, "signatory_name", 150, fields)
	signatoryTitle := sanitizeOptionalProfileText(input.SignatoryTitle, "signatory_title", 150, fields)

	var brandColor *string
	if input.BrandColor != nil {
		trimmed := strings.TrimSpace(*input.BrandColor)
		if trimmed != "" {
			if !hexColorPattern.MatchString(trimmed) {
				fields["brand_color"] = "must be a valid 6-digit hex color (e.g. #0F172A)"
			} else {
				normalized := strings.ToUpper(trimmed)
				brandColor = &normalized
			}
		}
	}

	if len(fields) > 0 {
		return nil, &domain.ValidationError{
			Message: "Validation failed",
			Fields:  fields,
		}
	}

	updated, err := u.repo.UpdateCompanyProfile(ctx, &domain.Company{
		ID:             companyID,
		Name:           name,
		Address:        address,
		TaxID:          taxID,
		SignatoryName:  signatoryName,
		SignatoryTitle: signatoryTitle,
		BrandColor:     brandColor,
	})
	if err != nil {
		return nil, err
	}

	if u.audit != nil {
		_ = u.audit.RecordWithCompany(ctx, &updated.ID, "UPDATE_COMPANY_PROFILE", "companies", updated.ID, map[string]any{
			"name":            updated.Name,
			"address":         updated.Address,
			"tax_id":          updated.TaxID,
			"signatory_name":  updated.SignatoryName,
			"signatory_title": updated.SignatoryTitle,
			"brand_color":     updated.BrandColor,
		})
	}

	u.presignCompanyLogo(ctx, updated)
	return updated, nil
}

func (u *CompanyUsecase) UploadCompanyLogo(ctx context.Context, companyID uuid.UUID, input domain.UploadCompanyLogoInput) (*domain.CompanyDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}
	if u.storage == nil {
		return nil, fmt.Errorf("storage service is not configured")
	}

	if err := domain.ValidateFileUpload(input.ContentType, int64(len(input.FileBytes)), domain.AllowedLogoImageTypes, domain.MaxCompanyLogoBytes); err != nil {
		return nil, err
	}

	existing, err := u.repo.GetCompanyByID(ctx, companyID)
	if err != nil {
		return nil, err
	}

	ext := "png"
	if strings.EqualFold(strings.TrimSpace(strings.Split(input.ContentType, ";")[0]), "image/jpeg") {
		ext = "jpg"
	}

	key := u.storage.BuildObjectKey(companyID, domain.FolderCompanyLogo, ext)
	uploadedKey, err := u.storage.Upload(ctx, key, bytes.NewReader(input.FileBytes), input.ContentType, int64(len(input.FileBytes)))
	if err != nil {
		return nil, fmt.Errorf("upload company logo: %w", err)
	}

	if err := u.repo.UpdateCompanyLogo(ctx, companyID, &uploadedKey); err != nil {
		_ = u.storage.Delete(ctx, uploadedKey)
		return nil, err
	}

	if existing.LogoURL != nil && isStorageObjectKey(*existing.LogoURL) && *existing.LogoURL != uploadedKey {
		_ = u.storage.Delete(ctx, *existing.LogoURL)
	}

	if u.audit != nil {
		_ = u.audit.RecordWithCompany(ctx, &companyID, "UPLOAD_COMPANY_LOGO", "companies", companyID, map[string]any{
			"logo_key": uploadedKey,
		})
	}

	return u.GetCompanyProfile(ctx, companyID)
}

func (u *CompanyUsecase) DeleteCompanyLogo(ctx context.Context, companyID uuid.UUID) (*domain.CompanyDetail, error) {
	if companyID == uuid.Nil {
		return nil, domain.ErrTenantContextRequired
	}

	existing, err := u.repo.GetCompanyByID(ctx, companyID)
	if err != nil {
		return nil, err
	}

	if err := u.repo.UpdateCompanyLogo(ctx, companyID, nil); err != nil {
		return nil, err
	}

	if existing.LogoURL != nil && isStorageObjectKey(*existing.LogoURL) && u.storage != nil {
		_ = u.storage.Delete(ctx, *existing.LogoURL)
	}

	if u.audit != nil {
		_ = u.audit.RecordWithCompany(ctx, &companyID, "DELETE_COMPANY_LOGO", "companies", companyID, map[string]any{
			"deleted_logo": existing.LogoURL != nil,
		})
	}

	return u.GetCompanyProfile(ctx, companyID)
}

func (u *CompanyUsecase) presignCompanyLogo(ctx context.Context, detail *domain.CompanyDetail) {
	if detail == nil || detail.LogoURL == nil || u.storage == nil {
		return
	}
	if !isStorageObjectKey(*detail.LogoURL) {
		return
	}
	if presigned, err := u.storage.GetPresignedURL(ctx, *detail.LogoURL, presignedCompanyLogoTTL); err == nil && presigned != "" {
		detail.LogoURL = &presigned
	}
}

func isStorageObjectKey(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return false
	}
	lower := strings.ToLower(trimmed)
	return !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://")
}

func sanitizeOptionalProfileText(raw *string, field string, maxLen int, fields map[string]string) *string {
	if raw == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil
	}
	if utf8.RuneCountInString(trimmed) > maxLen {
		fields[field] = fmt.Sprintf("must be at most %d characters", maxLen)
		return nil
	}
	return &trimmed
}

func validateCompanyIdentity(rawName, rawCode string, rawLogoURL *string, fields map[string]string) (string, string, *string) {
	name := strings.TrimSpace(rawName)
	if name == "" {
		fields["name"] = "required"
	} else if utf8.RuneCountInString(name) > 150 {
		fields["name"] = "must be at most 150 characters"
	}

	code := strings.TrimSpace(rawCode)
	if code == "" {
		fields["code"] = "required"
	} else if utf8.RuneCountInString(code) > 50 {
		fields["code"] = "must be at most 50 characters"
	} else if !companyCodePattern.MatchString(code) {
		fields["code"] = "must be uppercase alphanumeric or slug (e.g. NAKAMA-01)"
	}

	var logoURL *string
	if rawLogoURL != nil {
		trimmed := strings.TrimSpace(*rawLogoURL)
		if trimmed != "" {
			if utf8.RuneCountInString(trimmed) > 500 {
				fields["logo_url"] = "must be at most 500 characters"
			} else if parsedURL, err := url.ParseRequestURI(trimmed); err != nil || (parsedURL.Scheme != "http" && parsedURL.Scheme != "https") || parsedURL.Host == "" {
				fields["logo_url"] = "must be a valid http:// or https:// URL"
			} else {
				logoURL = &trimmed
			}
		}
	}

	return name, code, logoURL
}

func validateEmail(rawEmail, fieldName string, fields map[string]string) string {
	email := strings.TrimSpace(strings.ToLower(rawEmail))
	if email == "" {
		fields[fieldName] = "required"
		return ""
	}
	if utf8.RuneCountInString(email) > 150 {
		fields[fieldName] = "must be at most 150 characters"
		return ""
	}
	parsed, err := mail.ParseAddress(email)
	if err != nil || parsed.Address != email || !strings.Contains(parsed.Address, "@") {
		fields[fieldName] = "must be a valid email address"
		return ""
	}
	return email
}

func validateAdminPassword(password string, fields map[string]string) {
	if password == "" {
		fields["admin_password"] = "required"
		return
	}
	if len(password) < minAdminPasswordLen {
		fields["admin_password"] = fmt.Sprintf("must be at least %d characters", minAdminPasswordLen)
		return
	}
	if len([]byte(password)) > maxBcryptPasswordLen {
		fields["admin_password"] = fmt.Sprintf("must be at most %d bytes", maxBcryptPasswordLen)
	}
}

func applyAndValidateSettings(
	settings *domain.CompanySettings,
	workDays *int,
	similarityThreshold *float64,
	cutoffDay *int,
	approvalPolicy *string,
	fields map[string]string,
) {
	if workDays != nil {
		if *workDays != 5 && *workDays != 6 {
			fields["work_days_per_week"] = "must be 5 or 6"
		} else {
			settings.WorkDaysPerWeek = *workDays
		}
	}

	if similarityThreshold != nil {
		val := *similarityThreshold
		if math.IsNaN(val) || math.IsInf(val, 0) || val < 0.50 || val > 0.99 {
			fields["face_similarity_threshold"] = "must be between 0.50 and 0.99"
		} else {
			settings.FaceSimilarityThreshold = math.Round(val*100) / 100
		}
	}

	if cutoffDay != nil {
		if *cutoffDay < 1 || *cutoffDay > 28 {
			fields["payroll_cutoff_day"] = "must be between 1 and 28"
		} else {
			settings.PayrollCutoffDay = *cutoffDay
		}
	}

	if approvalPolicy != nil {
		policy := strings.TrimSpace(*approvalPolicy)
		if policy != domain.ManpowerPolicyDirectManager && policy != domain.ManpowerPolicyHC {
			fields["manpower_approval_policy"] = "must be DIRECT_MANAGER or HC_DEPARTMENT"
		} else {
			settings.ManpowerApprovalPolicy = policy
		}
	}
}
