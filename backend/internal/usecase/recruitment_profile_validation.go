package usecase

import (
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/nakama-hris/backend/internal/domain"
)

const (
	maxApplicantSkills     = 30
	maxApplicantEducation  = 5
	maxApplicantExperience = 8
)

func validateApplicantProfile(input domain.ApplyPublicJobInput, fields map[string]string) *domain.ApplicantProfile {
	headline := validateCleanOptionalText(input.Headline, "headline", 150, false, fields)
	location := validateCleanOptionalText(input.Location, "location", 150, false, fields)
	linkedInURL := validateOptionalHTTPURL(input.LinkedInURL, "linkedin_url", fields)
	gitHubURL := validateOptionalHTTPURL(input.GitHubURL, "github_url", fields)
	portfolioURL := validateOptionalHTTPURL(input.PortfolioURL, "portfolio_url", fields)
	summary := validateCleanOptionalText(input.Summary, "summary", 1000, true, fields)
	yearsExp := validateOptionalYearsExperience(input.YearsExperienceRaw, fields)
	skills := validateSkillsJSON(input.SkillsRaw, fields)
	education := validateEducationJSON(input.EducationRaw, fields)
	experience := validateExperienceJSON(input.ExperienceRaw, fields)
	source := validateProfileSource(input.ProfileSource, fields)

	return &domain.ApplicantProfile{
		Headline:        headline,
		Location:        location,
		LinkedInURL:     linkedInURL,
		GitHubURL:       gitHubURL,
		PortfolioURL:    portfolioURL,
		YearsExperience: yearsExp,
		Skills:          skills,
		Education:       education,
		Experience:      experience,
		Summary:         summary,
		Source:          &source,
	}
}

func validateProfileSource(raw *string, fields map[string]string) string {
	if raw == nil {
		return domain.ProfileSourceManual
	}
	trimmed := strings.ToUpper(strings.TrimSpace(*raw))
	if trimmed == "" {
		return domain.ProfileSourceManual
	}
	if trimmed != domain.ProfileSourceManual && trimmed != domain.ProfileSourceCVAI {
		fields["profile_source"] = "must be MANUAL or CV_AI"
		return domain.ProfileSourceManual
	}
	return trimmed
}

func validateOptionalYearsExperience(raw *string, fields map[string]string) *float64 {
	if raw == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil
	}
	val, err := strconv.ParseFloat(trimmed, 64)
	if err != nil || math.IsNaN(val) || math.IsInf(val, 0) {
		fields["years_experience"] = "must be a valid number"
		return nil
	}
	if val < 0 || val > 70 {
		fields["years_experience"] = "must be between 0 and 70"
		return nil
	}
	rounded := math.Round(val*10) / 10
	return &rounded
}

func validateOptionalHTTPURL(raw *string, field string, fields map[string]string) *string {
	cleaned := validateCleanOptionalText(raw, field, 500, false, fields)
	if cleaned == nil {
		return nil
	}
	if strings.ContainsAny(*cleaned, " \t\n\r") {
		fields[field] = "must be a valid http(s) URL"
		return nil
	}
	parsed, err := url.Parse(*cleaned)
	if err != nil {
		fields[field] = "must be a valid http(s) URL"
		return nil
	}
	scheme := strings.ToLower(parsed.Scheme)
	host := strings.TrimSpace(parsed.Hostname())
	if (scheme != "http" && scheme != "https") || host == "" || !strings.Contains(host, ".") {
		fields[field] = "must be a valid http(s) URL"
		return nil
	}
	return cleaned
}

func validateSkillsJSON(raw *string, fields map[string]string) []string {
	result := make([]string, 0)
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return result
	}
	var items []string
	if err := json.Unmarshal([]byte(*raw), &items); err != nil {
		fields["skills"] = "must be a JSON array of strings"
		return result
	}
	if len(items) > maxApplicantSkills {
		fields["skills"] = fmt.Sprintf("must have at most %d items", maxApplicantSkills)
		return result
	}
	seen := make(map[string]struct{}, len(items))
	for _, item := range items {
		cleaned := stripControlChars(item, false)
		if cleaned == "" {
			continue
		}
		if utf8.RuneCountInString(cleaned) > 80 {
			fields["skills"] = "each skill must be at most 80 characters"
			return make([]string, 0)
		}
		key := strings.ToLower(cleaned)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		result = append(result, cleaned)
	}
	return result
}

func validateEducationJSON(raw *string, fields map[string]string) []domain.CVEducationItem {
	result := make([]domain.CVEducationItem, 0)
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return result
	}
	var items []domain.CVEducationItem
	if err := json.Unmarshal([]byte(*raw), &items); err != nil {
		fields["education"] = "must be a valid JSON array"
		return result
	}
	if len(items) > maxApplicantEducation {
		fields["education"] = fmt.Sprintf("must have at most %d items", maxApplicantEducation)
		return result
	}
	for i, item := range items {
		inst := validateCleanOptionalText(item.Institution, fmt.Sprintf("education.%d.institution", i), 150, false, fields)
		deg := validateCleanOptionalText(item.Degree, fmt.Sprintf("education.%d.degree", i), 120, false, fields)
		fld := validateCleanOptionalText(item.Field, fmt.Sprintf("education.%d.field", i), 120, false, fields)
		startYr := validateCleanOptionalText(item.StartYear, fmt.Sprintf("education.%d.start_year", i), 20, false, fields)
		endYr := validateCleanOptionalText(item.EndYear, fmt.Sprintf("education.%d.end_year", i), 20, false, fields)
		if inst == nil && deg == nil && fld == nil && startYr == nil && endYr == nil {
			continue
		}
		result = append(result, domain.CVEducationItem{
			Institution: inst,
			Degree:      deg,
			Field:       fld,
			StartYear:   startYr,
			EndYear:     endYr,
		})
	}
	return result
}

func validateExperienceJSON(raw *string, fields map[string]string) []domain.CVExperienceItem {
	result := make([]domain.CVExperienceItem, 0)
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return result
	}
	var items []domain.CVExperienceItem
	if err := json.Unmarshal([]byte(*raw), &items); err != nil {
		fields["experience"] = "must be a valid JSON array"
		return result
	}
	if len(items) > maxApplicantExperience {
		fields["experience"] = fmt.Sprintf("must have at most %d items", maxApplicantExperience)
		return result
	}
	for i, item := range items {
		company := validateCleanOptionalText(item.Company, fmt.Sprintf("experience.%d.company", i), 150, false, fields)
		title := validateCleanOptionalText(item.Title, fmt.Sprintf("experience.%d.title", i), 150, false, fields)
		start := validateCleanOptionalText(item.Start, fmt.Sprintf("experience.%d.start", i), 32, false, fields)
		end := validateCleanOptionalText(item.End, fmt.Sprintf("experience.%d.end", i), 32, false, fields)
		desc := validateCleanOptionalText(item.Description, fmt.Sprintf("experience.%d.description", i), 600, true, fields)
		if company == nil && title == nil && start == nil && end == nil && desc == nil {
			continue
		}
		if company == nil && title == nil {
			fields[fmt.Sprintf("experience.%d", i)] = "company or title is required"
			continue
		}
		result = append(result, domain.CVExperienceItem{
			Company:     company,
			Title:       title,
			Start:       start,
			End:         end,
			Description: desc,
		})
	}
	return result
}

func validateCleanOptionalText(
	raw *string,
	field string,
	maxLen int,
	preserveNewlines bool,
	fields map[string]string,
) *string {
	if raw == nil {
		return nil
	}
	cleaned := stripControlChars(*raw, preserveNewlines)
	if cleaned == "" {
		return nil
	}
	if utf8.RuneCountInString(cleaned) > maxLen {
		fields[field] = fmt.Sprintf("must be at most %d characters", maxLen)
		return nil
	}
	return &cleaned
}

// stripControlChars removes unsafe ASCII control characters from untrusted text while keeping printable text.
func stripControlChars(raw string, preserveNewlines bool) string {
	var b strings.Builder
	b.Grow(len(raw))
	for _, r := range raw {
		if r == '\n' && preserveNewlines {
			b.WriteRune(r)
			continue
		}
		if r == '\r' || r == '\t' || r == '\n' {
			b.WriteByte(' ')
			continue
		}
		if r < 0x20 || r == 0x7f {
			continue
		}
		b.WriteRune(r)
	}
	return strings.TrimSpace(b.String())
}
