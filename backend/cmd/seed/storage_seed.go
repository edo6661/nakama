package main

import (
	"bytes"
	"context"
	_ "embed"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nakama-hris/backend/internal/config"
	"github.com/nakama-hris/backend/internal/domain"
	"github.com/nakama-hris/backend/internal/repository/storage"
	"github.com/nakama-hris/backend/internal/usecase"
)

// embedded so docker seed image does not depend on frontend/ public files
//
//go:embed assets/nakama-logo.png
var nakamaLogoPNG []byte

//go:embed assets/nusantara-logo.png
var nusantaraLogoPNG []byte

// syncSeededStorageAssets idempotently backfills company logos, finalized payslip PDFs, and applicant sample CVs into MinIO/R2.
func syncSeededStorageAssets(ctx context.Context, pool *pgxpool.Pool, cfg *config.Config, wibLoc *time.Location) {
	r2Storage, err := storage.NewR2Storage(ctx, storage.R2Config{
		Endpoint:        cfg.R2Endpoint,
		PresignEndpoint: cfg.R2PresignEndpoint,
		AccessKeyID:     cfg.R2AccessKeyID,
		SecretAccessKey: cfg.R2SecretAccessKey,
		Bucket:          cfg.R2Bucket,
		PublicURL:       cfg.R2PublicURL,
	})
	if err != nil {
		log.Printf("seed storage warning: skipping MinIO asset sync: %v", err)
		return
	}

	// logos first so payslip pdf headers can embed brand marks
	logoCount, err := backfillSeededCompanyLogos(ctx, pool, r2Storage)
	if err != nil {
		log.Printf("seed storage warning: company logo backfill skipped/failed: %v", err)
	}

	payslipCount, err := backfillSeededPayslipPDFs(ctx, pool, r2Storage, cfg.FrontendBaseURL, wibLoc)
	if err != nil {
		log.Printf("seed storage warning: payslip PDF backfill skipped/failed: %v", err)
	}

	resumeCount, err := backfillSeededApplicantResumes(ctx, pool, r2Storage)
	if err != nil {
		log.Printf("seed storage warning: applicant resume backfill skipped/failed: %v", err)
	}

	if logoCount > 0 || payslipCount > 0 || resumeCount > 0 {
		log.Printf("  - MinIO Assets Synced: company_logos=%d, payslip_pdfs=%d, applicant_resumes=%d", logoCount, payslipCount, resumeCount)
	}
}

func backfillSeededCompanyLogos(ctx context.Context, pool *pgxpool.Pool, r2 *storage.R2Storage) (int, error) {
	seeds := []struct {
		Code        string
		PNG         []byte
		ContentType string
	}{
		{Code: "NAKAMA", PNG: nakamaLogoPNG, ContentType: "image/png"},
		{Code: "NUSANTARA", PNG: nusantaraLogoPNG, ContentType: "image/png"},
	}

	uploaded := 0
	for _, seed := range seeds {
		if len(seed.PNG) == 0 {
			continue
		}
		if err := domain.ValidateFileUpload(seed.ContentType, int64(len(seed.PNG)), domain.AllowedLogoImageTypes, domain.MaxCompanyLogoBytes); err != nil {
			return uploaded, fmt.Errorf("validate seeded logo %s: %w", seed.Code, err)
		}

		var companyID uuid.UUID
		var logoURL *string
		err := pool.QueryRow(ctx, `
			SELECT id, logo_url
			FROM companies
			WHERE code = $1
			LIMIT 1
		`, seed.Code).Scan(&companyID, &logoURL)
		if err != nil {
			// tenant may be absent on partial environments; skip quietly
			if errors.Is(err, pgx.ErrNoRows) {
				continue
			}
			return uploaded, fmt.Errorf("lookup company %s for logo seed: %w", seed.Code, err)
		}

		if logoURL != nil {
			existingKey := strings.TrimSpace(*logoURL)
			if existingKey != "" && !strings.HasPrefix(strings.ToLower(existingKey), "http://") && !strings.HasPrefix(strings.ToLower(existingKey), "https://") {
				exists, existsErr := r2.Exists(ctx, existingKey)
				if existsErr != nil {
					return uploaded, fmt.Errorf("check existing logo for %s: %w", seed.Code, existsErr)
				}
				if exists {
					continue
				}
			}
		}

		key := r2.BuildObjectKey(companyID, domain.FolderCompanyLogo, "png")
		uploadedKey, upErr := r2.Upload(ctx, key, bytes.NewReader(seed.PNG), seed.ContentType, int64(len(seed.PNG)))
		if upErr != nil {
			return uploaded, fmt.Errorf("upload seeded logo %s: %w", seed.Code, upErr)
		}

		if _, execErr := pool.Exec(ctx, `
			UPDATE companies
			SET logo_url = $1, updated_at = NOW()
			WHERE id = $2
		`, uploadedKey, companyID); execErr != nil {
			_ = r2.Delete(ctx, uploadedKey)
			return uploaded, fmt.Errorf("update logo_url for %s: %w", seed.Code, execErr)
		}
		uploaded++
	}

	return uploaded, nil
}

func backfillSeededPayslipPDFs(
	ctx context.Context,
	pool *pgxpool.Pool,
	r2 *storage.R2Storage,
	frontendBaseURL string,
	wibLoc *time.Location,
) (int, error) {
	rows, err := pool.Query(ctx, `
		SELECT
			ps.id,
			ps.company_id,
			ps.payroll_period_id,
			ps.employee_id,
			c.name,
			c.logo_url,
			c.address,
			c.tax_id,
			c.signatory_name,
			c.signatory_title,
			c.brand_color,
			pp.period_month,
			pp.period_year,
			pp.status,
			pp.finalized_at,
			e.nik,
			e.full_name,
			d.name,
			pos.name,
			COALESCE(NULLIF(TRIM(ps.ptkp_status), ''), ebt.ptkp_status),
			ebt.bank_name,
			ebt.bank_account_number,
			ebt.npwp,
			ps.basic_salary::float8,
			ps.allowance::float8,
			ps.working_days,
			ps.alpha_count,
			ps.alpha_cut::float8,
			ps.bpjs_kes_cut::float8,
			ps.bpjs_tk_cut::float8,
			ps.pph21_ter_cut::float8,
			ps.take_home_pay::float8,
			ps.verification_code,
			ps.created_at
		FROM payslips ps
		JOIN payroll_periods pp ON pp.id = ps.payroll_period_id
		JOIN companies c ON c.id = ps.company_id
		JOIN employees e ON e.id = ps.employee_id
		JOIN departments d ON d.id = e.department_id
		JOIN positions pos ON pos.id = e.position_id
		LEFT JOIN employee_bank_tax ebt ON ebt.employee_id = e.id AND ebt.company_id = ps.company_id
		WHERE pp.status = $1
		  AND (ps.payslip_pdf_url IS NULL OR BTRIM(ps.payslip_pdf_url) = '')
		ORDER BY pp.period_year ASC, pp.period_month ASC, e.nik ASC
	`, domain.PayrollStatusFinalized)
	if err != nil {
		return 0, fmt.Errorf("query finalized payslips without pdf: %w", err)
	}
	defer rows.Close()

	var pending []domain.PayslipDetail
	for rows.Next() {
		var p domain.PayslipDetail
		var ptkp *string
		if err := rows.Scan(
			&p.ID,
			&p.CompanyID,
			&p.PayrollPeriodID,
			&p.EmployeeID,
			&p.CompanyName,
			&p.CompanyLogoURL,
			&p.CompanyAddress,
			&p.CompanyTaxID,
			&p.CompanySignatoryName,
			&p.CompanySignatoryTitle,
			&p.CompanyBrandColor,
			&p.PeriodMonth,
			&p.PeriodYear,
			&p.PeriodStatus,
			&p.FinalizedAt,
			&p.EmployeeNIK,
			&p.EmployeeName,
			&p.DepartmentName,
			&p.PositionName,
			&ptkp,
			&p.BankName,
			&p.BankAccountNumber,
			&p.NPWP,
			&p.BasicSalary,
			&p.Allowance,
			&p.WorkingDays,
			&p.AlphaCount,
			&p.AlphaCut,
			&p.BpjsKesCut,
			&p.BpjsTkCut,
			&p.Pph21TerCut,
			&p.TakeHomePay,
			&p.VerificationCode,
			&p.CreatedAt,
		); err != nil {
			return 0, fmt.Errorf("scan payslip detail: %w", err)
		}
		if ptkp != nil && strings.TrimSpace(*ptkp) != "" {
			p.PTKPStatus = *ptkp
		} else {
			p.PTKPStatus = "TK/0"
		}
		pending = append(pending, p)
	}
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("iterate payslip rows: %w", err)
	}

	if len(pending) == 0 {
		return 0, nil
	}

	pdfGen := usecase.NewPayslipPDFGenerator(frontendBaseURL)
	logoCache := make(map[uuid.UUID]struct {
		bytes []byte
		typ   string
	})
	uploaded := 0
	for _, p := range pending {
		issuedAt := time.Now().In(wibLoc)
		if p.FinalizedAt != nil {
			issuedAt = p.FinalizedAt.In(wibLoc)
		}
		if p.VerificationCode == nil || strings.TrimSpace(*p.VerificationCode) == "" {
			code := uuid.NewString()
			p.VerificationCode = &code
		}
		if cached, ok := logoCache[p.CompanyID]; ok {
			p.CompanyLogoBytes = cached.bytes
			p.CompanyLogoType = cached.typ
		} else if p.CompanyLogoURL != nil {
			key := strings.TrimSpace(*p.CompanyLogoURL)
			if key != "" && !strings.HasPrefix(strings.ToLower(key), "http://") && !strings.HasPrefix(strings.ToLower(key), "https://") {
				if logoBytes, dlErr := r2.Download(ctx, key); dlErr == nil && len(logoBytes) > 0 {
					p.CompanyLogoBytes = logoBytes
					p.CompanyLogoType = "PNG"
					logoCache[p.CompanyID] = struct {
						bytes []byte
						typ   string
					}{bytes: logoBytes, typ: "PNG"}
				}
			}
		}
		pdfBytes, genErr := pdfGen.Generate(p, issuedAt)
		if genErr != nil {
			return uploaded, fmt.Errorf("generate seeded payslip pdf %s: %w", p.ID, genErr)
		}

		key := r2.BuildObjectKey(p.CompanyID, domain.FolderPayslip, "pdf")
		uploadedKey, upErr := r2.Upload(ctx, key, bytes.NewReader(pdfBytes), "application/pdf", int64(len(pdfBytes)))
		if upErr != nil {
			return uploaded, fmt.Errorf("upload seeded payslip pdf %s: %w", p.ID, upErr)
		}

		if _, execErr := pool.Exec(ctx, `
			UPDATE payslips
			SET payslip_pdf_url = $1,
			    verification_code = COALESCE(NULLIF(BTRIM(verification_code), ''), $2)
			WHERE company_id = $3 AND id = $4
		`, uploadedKey, *p.VerificationCode, p.CompanyID, p.ID); execErr != nil {
			return uploaded, fmt.Errorf("update payslip_pdf_url %s: %w", p.ID, execErr)
		}
		uploaded++
	}

	return uploaded, nil
}

func backfillSeededApplicantResumes(
	ctx context.Context,
	pool *pgxpool.Pool,
	r2 *storage.R2Storage,
) (int, error) {
	rows, err := pool.Query(ctx, `
		SELECT
			a.id,
			a.full_name,
			a.email,
			a.phone,
			a.resume_url,
			a.stage,
			a.notes,
			COALESCE(mr.job_title, p.name, 'Open Position')
		FROM applicants a
		JOIN manpower_requests mr ON mr.id = a.manpower_request_id
		LEFT JOIN positions p ON p.id = mr.position_id
		WHERE BTRIM(a.resume_url) <> ''
	`)
	if err != nil {
		return 0, fmt.Errorf("query seeded applicants: %w", err)
	}
	defer rows.Close()

	type resumeItem struct {
		id       uuid.UUID
		fullName string
		email    string
		phone    string
		key      string
		stage    string
		notes    *string
		jobTitle string
	}

	var items []resumeItem
	for rows.Next() {
		var it resumeItem
		if err := rows.Scan(&it.id, &it.fullName, &it.email, &it.phone, &it.key, &it.stage, &it.notes, &it.jobTitle); err != nil {
			return 0, fmt.Errorf("scan applicant resume: %w", err)
		}
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("iterate applicant rows: %w", err)
	}

	uploaded := 0
	for _, it := range items {
		exists, existsErr := r2.Exists(ctx, it.key)
		if existsErr != nil {
			return uploaded, existsErr
		}
		if exists {
			continue
		}

		notesText := ""
		if it.notes != nil {
			notesText = strings.TrimSpace(*it.notes)
		}
		pdfBytes, genErr := buildSampleResumePDF(it.fullName, it.email, it.phone, it.jobTitle, it.stage, notesText)
		if genErr != nil {
			return uploaded, fmt.Errorf("build sample resume pdf %s: %w", it.id, genErr)
		}

		if _, upErr := r2.Upload(ctx, it.key, bytes.NewReader(pdfBytes), "application/pdf", int64(len(pdfBytes))); upErr != nil {
			return uploaded, fmt.Errorf("upload sample resume %s: %w", it.key, upErr)
		}
		uploaded++
	}

	return uploaded, nil
}

func buildSampleResumePDF(fullName, email, phone, jobTitle, stage, notes string) ([]byte, error) {
	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(18, 18, 18)
	pdf.AddPage()

	pdf.SetFont("Helvetica", "B", 18)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(0, 10, fullName, "", 1, "L", false, 0, "")

	pdf.SetFont("Helvetica", "", 10)
	pdf.SetTextColor(71, 85, 105)
	pdf.CellFormat(0, 6, fmt.Sprintf("%s  |  %s", email, phone), "", 1, "L", false, 0, "")
	pdf.Ln(4)

	pdf.SetDrawColor(203, 213, 225)
	pdf.Line(18, pdf.GetY(), 192, pdf.GetY())
	pdf.Ln(6)

	pdf.SetFont("Helvetica", "B", 11)
	pdf.SetTextColor(30, 41, 59)
	pdf.CellFormat(0, 7, "Target Position", "", 1, "L", false, 0, "")
	pdf.SetFont("Helvetica", "", 10)
	pdf.CellFormat(0, 6, fmt.Sprintf("%s (Pipeline Stage: %s)", jobTitle, stage), "", 1, "L", false, 0, "")
	pdf.Ln(4)

	if notes != "" {
		pdf.SetFont("Helvetica", "B", 11)
		pdf.CellFormat(0, 7, "Candidate Summary", "", 1, "L", false, 0, "")
		pdf.SetFont("Helvetica", "", 10)
		pdf.MultiCell(0, 6, notes, "", "L", false)
		pdf.Ln(4)
	}

	pdf.SetFont("Helvetica", "I", 9)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(0, 6, "Generated sample portfolio resume for Nakama HRIS evaluation.", "", 1, "L", false, 0, "")

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
