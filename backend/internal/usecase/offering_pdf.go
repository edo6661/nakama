package usecase

import (
	"bytes"
	"fmt"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
)

type OfferingLetterData struct {
	CompanyName          string
	CompanyCode          string
	CompanyLogoBytes     []byte
	CompanyLogoType      string
	CompanyAddress       *string
	CompanyTaxID         *string
	SignatoryName        *string
	SignatoryTitle       *string
	BrandColor           *string
	ApplicantName        string
	ApplicantEmail       string
	PositionTitle        string
	StartDate            string
	BasicSalary          float64
	FixedAllowance       float64
	ConfirmationDeadline string
	Notes                *string
	IssuedAt             time.Time
	VerificationCode     *string
}

type OfferingPDFGenerator struct {
	wibLoc          *time.Location
	frontendBaseURL string
}

func NewOfferingPDFGenerator(frontendBaseURL ...string) *OfferingPDFGenerator {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	baseURL := "http://localhost:5173"
	if len(frontendBaseURL) > 0 && strings.TrimSpace(frontendBaseURL[0]) != "" {
		baseURL = strings.TrimRight(strings.TrimSpace(frontendBaseURL[0]), "/")
	}
	return &OfferingPDFGenerator{wibLoc: loc, frontendBaseURL: baseURL}
}

// Generate renders an official single-page A4 offering letter PDF buffer.
func (g *OfferingPDFGenerator) Generate(data OfferingLetterData) ([]byte, error) {
	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(pdfMargin, pdfMargin, pdfMargin)
	pdf.SetAutoPageBreak(false, pdfMargin)
	pdf.AddPage()

	g.renderHeader(pdf, data)
	g.renderRecipientAndGreeting(pdf, data)
	g.renderCompensationTable(pdf, data)
	g.renderTermsAndConfirmation(pdf, data)
	g.renderSignatureBlock(pdf, data)

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, fmt.Errorf("render offering letter pdf: %w", err)
	}
	return buf.Bytes(), nil
}

func (g *OfferingPDFGenerator) renderHeader(pdf *fpdf.Fpdf, data OfferingLetterData) {
	companyName := fallbackText(data.CompanyName, "Nakama HRIS")
	wibTime := data.IssuedAt.In(g.wibLoc)
	companyCode := strings.ToUpper(strings.TrimSpace(data.CompanyCode))

	logoW := registerAndDrawPDFLogo(pdf, data.CompanyLogoBytes, data.CompanyLogoType, pdfMargin, pdfMargin, 16, 14)
	textX := pdfMargin
	leftColW := 110.0
	if logoW > 0 {
		textX = pdfMargin + logoW + 3.5
		leftColW = 110.0 - logoW - 3.5
	}

	pdf.SetXY(textX, pdfMargin)
	pdf.SetFont("Helvetica", "B", 15)
	if r, gCol, b, ok := parseHexColor(data.BrandColor); ok {
		pdf.SetTextColor(r, gCol, b)
	} else {
		pdf.SetTextColor(15, 23, 42)
	}
	pdf.CellFormat(leftColW, 7, fitPDFText(pdf, companyName, leftColW-2), "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 11)
	pdf.SetTextColor(51, 65, 85)
	pdf.CellFormat(70, 7, "OFFER OF EMPLOYMENT", "", 1, "R", false, 0, "")

	pdf.SetX(textX)
	pdf.SetFont("Helvetica", "", 9)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(leftColW, 4.5, "Human Capital Department", "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "", 8.5)
	pdf.SetTextColor(71, 85, 105)
	pdf.CellFormat(70, 4.5, fmt.Sprintf("Date: %s", wibTime.Format("02 Jan 2006")), "", 1, "R", false, 0, "")

	metaLine := formatCompanyMetaLine(data.CompanyAddress, data.CompanyTaxID)
	if companyCode != "" || metaLine != "" {
		pdf.SetX(textX)
		pdf.SetFont("Helvetica", "", 7.8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(leftColW, 4.5, fitPDFText(pdf, metaLine, leftColW-2), "", 0, "L", false, 0, "")
		refText := ""
		if companyCode != "" {
			refText = fmt.Sprintf("Ref: %s/%d/OL", asciiSafe(companyCode), wibTime.Year())
		}
		pdf.SetFont("Helvetica", "", 8.5)
		pdf.SetTextColor(71, 85, 105)
		pdf.CellFormat(70, 4.5, refText, "", 1, "R", false, 0, "")
	}

	lineY := pdf.GetY() + 3.5
	if logoW > 0 && lineY < pdfMargin+16 {
		lineY = pdfMargin + 16
	}
	if r, gCol, b, ok := parseHexColor(data.BrandColor); ok {
		pdf.SetDrawColor(r, gCol, b)
	} else {
		pdf.SetDrawColor(203, 213, 225)
	}
	pdf.SetLineWidth(0.35)
	pdf.Line(pdfMargin, lineY, pdfMargin+pdfContentWidth, lineY)
	pdf.SetY(lineY + 6.5)
}

func (g *OfferingPDFGenerator) renderRecipientAndGreeting(pdf *fpdf.Fpdf, data OfferingLetterData) {
	companyName := fallbackText(data.CompanyName, "the Company")
	applicantName := fallbackText(data.ApplicantName, "Candidate")
	positionTitle := fallbackText(data.PositionTitle, "-")

	pdf.SetFont("Helvetica", "B", 8.5)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(pdfContentWidth, 4.5, "To:", "", 1, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 11)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(pdfContentWidth, 5.5, fitPDFText(pdf, applicantName, pdfContentWidth), "", 1, "L", false, 0, "")

	if strings.TrimSpace(data.ApplicantEmail) != "" {
		pdf.SetFont("Helvetica", "", 9)
		pdf.SetTextColor(71, 85, 105)
		pdf.CellFormat(pdfContentWidth, 4.5, asciiSafe(strings.TrimSpace(data.ApplicantEmail)), "", 1, "L", false, 0, "")
	}

	pdf.Ln(4)

	pdf.SetFont("Helvetica", "B", 10)
	pdf.SetTextColor(15, 23, 42)
	subject := fmt.Sprintf("Subject: Offer of Employment - %s", positionTitle)
	pdf.CellFormat(pdfContentWidth, 5.5, fitPDFText(pdf, subject, pdfContentWidth), "", 1, "L", false, 0, "")

	pdf.Ln(4)

	pdf.SetFont("Helvetica", "", 9.5)
	pdf.SetTextColor(30, 41, 59)
	intro := fmt.Sprintf(
		"Dear %s,\n\nWe are pleased to extend an offer of employment with %s for the position of %s. "+
			"Following our selection and interview process, we are confident that your skills and experience will make a valuable contribution to our organization. "+
			"Please find the key terms and compensation details of this offer below:",
		asciiSafe(applicantName),
		asciiSafe(companyName),
		asciiSafe(positionTitle),
	)
	pdf.MultiCell(pdfContentWidth, 5.1, intro, "", "L", false)
	pdf.Ln(5)
}

func (g *OfferingPDFGenerator) renderCompensationTable(pdf *fpdf.Fpdf, data OfferingLetterData) {
	totalGross := data.BasicSalary + data.FixedAllowance
	startY := pdf.GetY()

	pdf.SetXY(pdfMargin, startY)
	pdf.SetFillColor(241, 245, 249)
	pdf.SetDrawColor(203, 213, 225)
	pdf.SetLineWidth(0.25)
	pdf.SetTextColor(15, 23, 42)
	pdf.SetFont("Helvetica", "B", 9)
	pdf.CellFormat(pdfContentWidth, 8, "  COMPENSATION & OFFER SUMMARY", "1", 1, "L", true, 0, "")

	rows := [][2]string{
		{"Position Title", fallbackText(data.PositionTitle, "-")},
		{"Proposed Start Date", formatReadableDate(data.StartDate)},
		{"Basic Salary (Monthly)", formatIDR(data.BasicSalary)},
		{"Fixed Allowance (Monthly)", formatIDR(data.FixedAllowance)},
		{"Total Monthly Gross Compensation", formatIDR(totalGross)},
		{"Confirmation Deadline", formatReadableDate(data.ConfirmationDeadline)},
	}

	labelW := 92.0
	valW := pdfContentWidth - labelW
	rowH := 8.0

	for idx, r := range rows {
		isTotal := idx == 4
		if isTotal {
			pdf.SetFillColor(248, 250, 252)
			pdf.SetDrawColor(203, 213, 225)
			pdf.SetFont("Helvetica", "B", 9)
		} else {
			pdf.SetFillColor(255, 255, 255)
			pdf.SetDrawColor(226, 232, 240)
			pdf.SetFont("Helvetica", "", 9)
		}

		pdf.SetX(pdfMargin)
		pdf.SetTextColor(51, 65, 85)
		pdf.CellFormat(labelW, rowH, "  "+asciiSafe(r[0]), "LTB", 0, "L", true, 0, "")

		pdf.SetTextColor(15, 23, 42)
		pdf.SetFont("Helvetica", "B", 9)
		pdf.CellFormat(valW, rowH, fitPDFText(pdf, r[1], valW-4)+"  ", "RTB", 1, "R", true, 0, "")
	}

	pdf.Ln(5)
}

func (g *OfferingPDFGenerator) renderTermsAndConfirmation(pdf *fpdf.Fpdf, data OfferingLetterData) {
	if data.Notes != nil && strings.TrimSpace(*data.Notes) != "" {
		pdf.SetFont("Helvetica", "B", 9)
		pdf.SetTextColor(15, 23, 42)
		pdf.CellFormat(pdfContentWidth, 5, "Additional Terms & Notes", "", 1, "L", false, 0, "")

		pdf.SetFont("Helvetica", "", 8.8)
		pdf.SetTextColor(51, 65, 85)
		pdf.MultiCell(pdfContentWidth, 4.8, asciiSafe(strings.TrimSpace(*data.Notes)), "", "L", false)
		pdf.Ln(3.5)
	}

	deadline := formatReadableDate(data.ConfirmationDeadline)
	closing := fmt.Sprintf(
		"Please confirm your acceptance of this offer on or before %s. "+
			"Statutory deductions including BPJS Kesehatan, BPJS Ketenagakerjaan, and PPh 21 TER apply in accordance with prevailing Indonesian labor and tax regulations. "+
			"We look forward to welcoming you to %s.",
		asciiSafe(deadline),
		asciiSafe(fallbackText(data.CompanyName, "our team")),
	)
	pdf.SetFont("Helvetica", "", 9.2)
	pdf.SetTextColor(30, 41, 59)
	pdf.MultiCell(pdfContentWidth, 5, closing, "", "L", false)
	pdf.Ln(8)
}

func (g *OfferingPDFGenerator) renderSignatureBlock(pdf *fpdf.Fpdf, data OfferingLetterData) {
	y := pdf.GetY()
	colW := (pdfContentWidth - 20) / 2

	pdf.SetXY(pdfMargin, y)
	pdf.SetFont("Helvetica", "B", 9)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(colW, 5, fitPDFText(pdf, fallbackText(data.CompanyName, "Company"), colW), "", 0, "L", false, 0, "")

	pdf.SetX(pdfMargin + colW + 20)
	pdf.CellFormat(colW, 5, "Candidate Acceptance", "", 1, "L", false, 0, "")

	pdf.SetX(pdfMargin)
	pdf.SetFont("Helvetica", "", 8.5)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(colW, 4.5, "Human Capital Department", "", 0, "L", false, 0, "")

	pdf.SetX(pdfMargin + colW + 20)
	pdf.CellFormat(colW, 4.5, fitPDFText(pdf, fallbackText(data.ApplicantName, "Candidate"), colW), "", 1, "L", false, 0, "")

	sigY := pdf.GetY() + 16
	pdf.SetDrawColor(148, 163, 184)
	pdf.SetLineWidth(0.3)
	pdf.Line(pdfMargin, sigY, pdfMargin+colW-10, sigY)
	pdf.Line(pdfMargin+colW+20, sigY, pdfMargin+pdfContentWidth-10, sigY)

	pdf.SetXY(pdfMargin, sigY+2)
	if data.SignatoryName != nil && strings.TrimSpace(*data.SignatoryName) != "" {
		pdf.SetFont("Helvetica", "B", 8.5)
		pdf.SetTextColor(15, 23, 42)
		pdf.CellFormat(colW, 4.5, fitPDFText(pdf, strings.TrimSpace(*data.SignatoryName), colW), "", 0, "L", false, 0, "")

		pdf.SetX(pdfMargin + colW + 20)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(colW, 4.5, "Signature & Date", "", 1, "L", false, 0, "")

		sigTitle := "Authorized Signatory"
		if data.SignatoryTitle != nil && strings.TrimSpace(*data.SignatoryTitle) != "" {
			sigTitle = strings.TrimSpace(*data.SignatoryTitle)
		}
		pdf.SetX(pdfMargin)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(colW, 4, fitPDFText(pdf, sigTitle, colW), "", 1, "L", false, 0, "")
	} else {
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(colW, 4.5, "Authorized Signatory", "", 0, "L", false, 0, "")

		pdf.SetX(pdfMargin + colW + 20)
		pdf.CellFormat(colW, 4.5, "Signature & Date", "", 1, "L", false, 0, "")
	}

	footerY := pdf.GetY() + 6
	wibTime := data.IssuedAt.In(g.wibLoc)
	pdf.SetDrawColor(226, 232, 240)
	pdf.SetLineWidth(0.25)
	pdf.Line(pdfMargin, footerY, pdfMargin+pdfContentWidth, footerY)

	if data.VerificationCode != nil && strings.TrimSpace(*data.VerificationCode) != "" {
		code := strings.TrimSpace(*data.VerificationCode)
		verifyURL := buildVerificationURL(g.frontendBaseURL, code)
		if registerAndDrawQRCode(pdf, "offering_verify_qr", verifyURL, pdfMargin, footerY+3, 18) {
			pdf.SetXY(pdfMargin+21, footerY+4.5)
			pdf.SetFont("Helvetica", "B", 7.5)
			pdf.SetTextColor(15, 23, 42)
			pdf.CellFormat(85, 4, "Verify Document Authenticity", "", 1, "L", false, 0, "")

			pdf.SetX(pdfMargin + 21)
			pdf.SetFont("Helvetica", "", 7)
			pdf.SetTextColor(100, 116, 139)
			pdf.CellFormat(85, 3.8, "Scan QR code or verify at /verify/"+fitPDFText(pdf, code, 42), "", 1, "L", false, 0, "")

			pdf.SetX(pdfMargin + 21)
			pdf.CellFormat(85, 3.8, fitPDFText(pdf, verifyURL, 85), "", 1, "L", false, 0, "")
		}
	}

	pdf.SetXY(pdfMargin, footerY+3)
	pdf.SetFont("Helvetica", "", 8)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(pdfContentWidth, 4.5, fmt.Sprintf("Issued on %s WIB", wibTime.Format("02 Jan 2006, 15:04")), "", 1, "R", false, 0, "")
}

func formatReadableDate(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "-"
	}
	if parsed, err := time.Parse("2006-01-02", trimmed); err == nil {
		return parsed.Format("02 Jan 2006")
	}
	return trimmed
}
