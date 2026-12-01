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
	ApplicantName        string
	ApplicantEmail       string
	PositionTitle        string
	StartDate            string
	BasicSalary          float64
	FixedAllowance       float64
	ConfirmationDeadline string
	Notes                *string
	IssuedAt             time.Time
}

type OfferingPDFGenerator struct {
	wibLoc *time.Location
}

func NewOfferingPDFGenerator() *OfferingPDFGenerator {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &OfferingPDFGenerator{wibLoc: loc}
}

// Generate renders an official single-page A4 offering letter PDF buffer.
func (g *OfferingPDFGenerator) Generate(data OfferingLetterData) ([]byte, error) {
	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(pdfMargin, pdfMargin, pdfMargin)
	pdf.SetAutoPageBreak(true, pdfMargin)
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

	pdf.SetXY(pdfMargin, pdfMargin)
	pdf.SetFont("Helvetica", "B", 16)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(115, 8, fitPDFText(pdf, companyName, 113), "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 12)
	pdf.SetTextColor(30, 41, 59)
	pdf.CellFormat(65, 8, "OFFERING LETTER", "", 1, "R", false, 0, "")

	pdf.SetX(pdfMargin)
	pdf.SetFont("Helvetica", "", 9)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(115, 5, "Official Employment Offer (Surat Penawaran Kerja)", "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "", 9)
	pdf.SetTextColor(71, 85, 105)
	pdf.CellFormat(65, 5, fmt.Sprintf("Date: %s", wibTime.Format("02 Jan 2006")), "", 1, "R", false, 0, "")

	lineY := pdf.GetY() + 5
	pdf.SetDrawColor(203, 213, 225)
	pdf.SetLineWidth(0.35)
	pdf.Line(pdfMargin, lineY, pdfMargin+pdfContentWidth, lineY)
	pdf.SetY(lineY + 7)
}

func (g *OfferingPDFGenerator) renderRecipientAndGreeting(pdf *fpdf.Fpdf, data OfferingLetterData) {
	companyName := fallbackText(data.CompanyName, "the Company")
	applicantName := fallbackText(data.ApplicantName, "Candidate")
	positionTitle := fallbackText(data.PositionTitle, "-")

	pdf.SetFont("Helvetica", "", 10)
	pdf.SetTextColor(71, 85, 105)
	pdf.CellFormat(pdfContentWidth, 5.5, "Prepared For:", "", 1, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 12)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(pdfContentWidth, 6.5, fitPDFText(pdf, applicantName, pdfContentWidth), "", 1, "L", false, 0, "")

	if strings.TrimSpace(data.ApplicantEmail) != "" {
		pdf.SetFont("Helvetica", "", 9.5)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(pdfContentWidth, 5, asciiSafe(strings.TrimSpace(data.ApplicantEmail)), "", 1, "L", false, 0, "")
	}

	pdf.Ln(6)

	pdf.SetFont("Helvetica", "", 10)
	pdf.SetTextColor(30, 41, 59)
	intro := fmt.Sprintf(
		"Dear %s,\n\nWe are pleased to extend an official offer of employment with %s for the position of %s. "+
			"Following our selection and interview process, we believe your skills and experience will be a strong addition to our team. "+
			"Below are the key terms and compensation details of your offer:",
		asciiSafe(applicantName),
		asciiSafe(companyName),
		asciiSafe(positionTitle),
	)
	pdf.MultiCell(pdfContentWidth, 5.5, intro, "", "L", false)
	pdf.Ln(6)
}

func (g *OfferingPDFGenerator) renderCompensationTable(pdf *fpdf.Fpdf, data OfferingLetterData) {
	totalGross := data.BasicSalary + data.FixedAllowance
	startY := pdf.GetY()

	pdf.SetXY(pdfMargin, startY)
	pdf.SetFillColor(30, 41, 59)
	pdf.SetDrawColor(30, 41, 59)
	pdf.SetTextColor(255, 255, 255)
	pdf.SetFont("Helvetica", "B", 9.5)
	pdf.CellFormat(pdfContentWidth, 8.5, "  OFFER & COMPENSATION SUMMARY", "1", 1, "L", true, 0, "")

	rows := [][2]string{
		{"Position Title", fallbackText(data.PositionTitle, "-")},
		{"Proposed Start Date", formatReadableDate(data.StartDate)},
		{"Basic Salary (Gaji Pokok / Month)", formatIDR(data.BasicSalary)},
		{"Fixed Allowance (Tunjangan Tetap / Month)", formatIDR(data.FixedAllowance)},
		{"Total Monthly Gross Compensation", formatIDR(totalGross)},
		{"Confirmation Deadline (Batas Konfirmasi)", formatReadableDate(data.ConfirmationDeadline)},
	}

	labelW := 85.0
	valW := pdfContentWidth - labelW
	rowH := 8.5

	for idx, r := range rows {
		isTotal := idx == 4
		if isTotal {
			pdf.SetFillColor(241, 245, 249)
			pdf.SetFont("Helvetica", "B", 9.5)
		} else {
			pdf.SetFillColor(255, 255, 255)
			pdf.SetFont("Helvetica", "", 9)
		}
		pdf.SetDrawColor(226, 232, 240)

		pdf.SetX(pdfMargin)
		pdf.SetTextColor(51, 65, 85)
		pdf.CellFormat(labelW, rowH, "  "+asciiSafe(r[0]), "LTB", 0, "L", true, 0, "")

		if isTotal {
			pdf.SetTextColor(21, 128, 61)
		} else {
			pdf.SetTextColor(15, 23, 42)
		}
		pdf.SetFont("Helvetica", "B", 9)
		pdf.CellFormat(valW, rowH, fitPDFText(pdf, r[1], valW-4)+"  ", "RTB", 1, "R", true, 0, "")
	}

	pdf.Ln(6)
}

func (g *OfferingPDFGenerator) renderTermsAndConfirmation(pdf *fpdf.Fpdf, data OfferingLetterData) {
	if data.Notes != nil && strings.TrimSpace(*data.Notes) != "" {
		pdf.SetFont("Helvetica", "B", 9.5)
		pdf.SetTextColor(15, 23, 42)
		pdf.CellFormat(pdfContentWidth, 5.5, "Additional Notes / Terms:", "", 1, "L", false, 0, "")

		pdf.SetFont("Helvetica", "", 9)
		pdf.SetTextColor(51, 65, 85)
		pdf.MultiCell(pdfContentWidth, 5, asciiSafe(strings.TrimSpace(*data.Notes)), "", "L", false)
		pdf.Ln(4)
	}

	deadline := formatReadableDate(data.ConfirmationDeadline)
	closing := fmt.Sprintf(
		"Please confirm your acceptance of this offer on or before %s. "+
			"Statutory deductions including BPJS Kesehatan, BPJS Ketenagakerjaan, and PPh 21 TER will be applied in accordance with prevailing Indonesian labor and tax regulations. "+
			"We look forward to welcoming you to %s.",
		asciiSafe(deadline),
		asciiSafe(fallbackText(data.CompanyName, "our team")),
	)
	pdf.SetFont("Helvetica", "", 9.5)
	pdf.SetTextColor(30, 41, 59)
	pdf.MultiCell(pdfContentWidth, 5.2, closing, "", "L", false)
	pdf.Ln(10)
}

func (g *OfferingPDFGenerator) renderSignatureBlock(pdf *fpdf.Fpdf, data OfferingLetterData) {
	y := pdf.GetY()
	colW := (pdfContentWidth - 20) / 2

	pdf.SetXY(pdfMargin, y)
	pdf.SetFont("Helvetica", "B", 9.5)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(colW, 5.5, fitPDFText(pdf, fallbackText(data.CompanyName, "Company"), colW), "", 0, "L", false, 0, "")

	pdf.SetX(pdfMargin + colW + 20)
	pdf.CellFormat(colW, 5.5, "Candidate Acceptance", "", 1, "L", false, 0, "")

	pdf.SetX(pdfMargin)
	pdf.SetFont("Helvetica", "", 8.5)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(colW, 5, "Human Capital Department", "", 0, "L", false, 0, "")

	pdf.SetX(pdfMargin + colW + 20)
	pdf.CellFormat(colW, 5, fitPDFText(pdf, fallbackText(data.ApplicantName, "Candidate"), colW), "", 1, "L", false, 0, "")

	sigY := pdf.GetY() + 18
	pdf.SetDrawColor(148, 163, 184)
	pdf.SetLineWidth(0.3)
	pdf.Line(pdfMargin, sigY, pdfMargin+colW-10, sigY)
	pdf.Line(pdfMargin+colW+20, sigY, pdfMargin+pdfContentWidth-10, sigY)

	pdf.SetXY(pdfMargin, sigY+2)
	pdf.SetFont("Helvetica", "", 8)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(colW, 4.5, "Authorized Signatory", "", 0, "L", false, 0, "")

	pdf.SetX(pdfMargin + colW + 20)
	pdf.CellFormat(colW, 4.5, "Signature & Date", "", 1, "L", false, 0, "")

	footerY := sigY + 14
	wibTime := data.IssuedAt.In(g.wibLoc)
	pdf.SetDrawColor(226, 232, 240)
	pdf.SetLineWidth(0.25)
	pdf.Line(pdfMargin, footerY, pdfMargin+pdfContentWidth, footerY)

	pdf.SetXY(pdfMargin, footerY+3.5)
	pdf.SetFont("Helvetica", "I", 8)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(110, 5, "Generated electronically by Nakama HRIS.", "", 0, "L", false, 0, "")
	pdf.CellFormat(pdfContentWidth-110, 5, fmt.Sprintf("Issued: %s WIB", wibTime.Format("02 Jan 2006 15:04")), "", 1, "R", false, 0, "")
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
