package usecase

import (
	"bytes"
	"fmt"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
	"github.com/nakama-hris/backend/internal/domain"
)

type PayslipPDFGenerator struct {
	wibLoc          *time.Location
	frontendBaseURL string
}

func NewPayslipPDFGenerator(frontendBaseURL ...string) *PayslipPDFGenerator {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	baseURL := "http://localhost:5173"
	if len(frontendBaseURL) > 0 && strings.TrimSpace(frontendBaseURL[0]) != "" {
		baseURL = strings.TrimRight(strings.TrimSpace(frontendBaseURL[0]), "/")
	}
	return &PayslipPDFGenerator{wibLoc: loc, frontendBaseURL: baseURL}
}

// Generate renders a single-page A4 payslip PDF buffer for a finalized payroll snapshot.
func (g *PayslipPDFGenerator) Generate(p domain.PayslipDetail, issuedAt time.Time) ([]byte, error) {
	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(pdfMargin, pdfMargin, pdfMargin)
	pdf.SetAutoPageBreak(false, pdfMargin)
	pdf.AddPage()

	g.renderHeader(pdf, p)
	g.renderEmployeeIdentity(pdf, p)
	g.renderBreakdownTables(pdf, p)
	g.renderTakeHomePay(pdf, p)
	g.renderFooterStamp(pdf, p, issuedAt)

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, fmt.Errorf("render payslip pdf: %w", err)
	}
	return buf.Bytes(), nil
}

func (g *PayslipPDFGenerator) renderHeader(pdf *fpdf.Fpdf, p domain.PayslipDetail) {
	companyName := fallbackText(p.CompanyName, "Nakama HRIS")
	periodLabel := fmt.Sprintf("%s %d", englishMonthName(p.PeriodMonth), p.PeriodYear)

	logoW := registerAndDrawPDFLogo(pdf, p.CompanyLogoBytes, p.CompanyLogoType, pdfMargin, pdfMargin, 16, 14)
	textX := pdfMargin
	leftColW := 125.0
	if logoW > 0 {
		textX = pdfMargin + logoW + 3.5
		leftColW = 125.0 - logoW - 3.5
	}

	pdf.SetXY(textX, pdfMargin)
	pdf.SetFont("Helvetica", "B", 15)
	if r, gCol, b, ok := parseHexColor(p.CompanyBrandColor); ok {
		pdf.SetTextColor(r, gCol, b)
	} else {
		pdf.SetTextColor(15, 23, 42)
	}
	pdf.CellFormat(leftColW, 7, fitPDFText(pdf, companyName, leftColW-2), "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 11)
	pdf.SetTextColor(51, 65, 85)
	pdf.CellFormat(55, 7, "PAYSLIP", "", 1, "R", false, 0, "")

	pdf.SetX(textX)
	pdf.SetFont("Helvetica", "", 9)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(leftColW, 5, "Monthly Employee Payslip", "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 9.5)
	pdf.SetTextColor(51, 65, 85)
	pdf.CellFormat(55, 5, asciiSafe(periodLabel), "", 1, "R", false, 0, "")

	metaLine := formatCompanyMetaLine(p.CompanyAddress, p.CompanyTaxID)
	if metaLine != "" {
		pdf.SetX(textX)
		pdf.SetFont("Helvetica", "", 7.8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(leftColW, 4.5, fitPDFText(pdf, metaLine, leftColW-2), "", 1, "L", false, 0, "")
	}

	// status badge pill on top right below period
	badgeW := 30.0
	badgeX := pdfMargin + pdfContentWidth - badgeW
	badgeY := pdfMargin + 14
	if pdf.GetY() > badgeY {
		badgeY = pdf.GetY() + 1
	}
	pdf.SetDrawColor(22, 163, 74)
	pdf.SetFillColor(240, 253, 244)
	pdf.SetLineWidth(0.3)
	pdf.Rect(badgeX, badgeY, badgeW, 6, "DF")
	pdf.SetXY(badgeX, badgeY)
	pdf.SetFont("Helvetica", "B", 7.5)
	pdf.SetTextColor(21, 128, 61)
	pdf.CellFormat(badgeW, 6, domain.PayrollStatusFinalized, "", 1, "C", false, 0, "")

	lineY := badgeY + 9.5
	if r, gCol, b, ok := parseHexColor(p.CompanyBrandColor); ok {
		pdf.SetDrawColor(r, gCol, b)
	} else {
		pdf.SetDrawColor(203, 213, 225)
	}
	pdf.SetLineWidth(0.35)
	pdf.Line(pdfMargin, lineY, pdfMargin+pdfContentWidth, lineY)
	pdf.SetY(lineY + 5.5)
}

func (g *PayslipPDFGenerator) renderEmployeeIdentity(pdf *fpdf.Fpdf, p domain.PayslipDetail) {
	startY := pdf.GetY()

	pdf.SetFillColor(248, 250, 252)
	pdf.SetDrawColor(226, 232, 240)
	pdf.SetLineWidth(0.25)
	pdf.Rect(pdfMargin, startY, pdfContentWidth, 34, "DF")

	bankDisplay := "-"
	if p.BankName != nil && strings.TrimSpace(*p.BankName) != "" {
		bankDisplay = strings.TrimSpace(*p.BankName)
		if p.BankAccountNumber != nil && strings.TrimSpace(*p.BankAccountNumber) != "" {
			bankDisplay += " - " + strings.TrimSpace(*p.BankAccountNumber)
		}
	} else if p.BankAccountNumber != nil && strings.TrimSpace(*p.BankAccountNumber) != "" {
		bankDisplay = strings.TrimSpace(*p.BankAccountNumber)
	}

	leftRows := [][2]string{
		{"Employee Name", fallbackText(p.EmployeeName, "-")},
		{"NIK", fallbackText(p.EmployeeNIK, "-")},
		{"Department", fallbackText(p.DepartmentName, "-")},
		{"Position", fallbackText(p.PositionName, "-")},
	}
	rightRows := [][2]string{
		{"PTKP Status", fallbackText(p.PTKPStatus, "TK/0")},
		{"Bank & Account", bankDisplay},
		{"Effective Days", fmt.Sprintf("%d day(s)", p.WorkingDays)},
		{"Alpha Days", fmt.Sprintf("%d day(s)", p.AlphaCount)},
	}

	rowY := startY + 3
	for i := range leftRows {
		drawIdentityRow(pdf, pdfMargin+3, rowY, leftRows[i][0], leftRows[i][1])
		drawIdentityRow(pdf, pdfMargin+pdfHalfColWidth+pdfColumnGap+1, rowY, rightRows[i][0], rightRows[i][1])
		rowY += 7.2
	}

	pdf.SetY(startY + 41)
}

func drawIdentityRow(pdf *fpdf.Fpdf, x, y float64, label, value string) {
	pdf.SetXY(x, y)
	pdf.SetFont("Helvetica", "", 8.5)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(25, 6, asciiSafe(label), "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 8.5)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(60, 6, fitPDFText(pdf, ": "+value, 59), "", 0, "L", false, 0, "")
}

func (g *PayslipPDFGenerator) renderBreakdownTables(pdf *fpdf.Fpdf, p domain.PayslipDetail) {
	startY := pdf.GetY()
	leftX := pdfMargin
	rightX := pdfMargin + pdfHalfColWidth + pdfColumnGap

	totalEarnings := p.BasicSalary + p.Allowance
	totalDeductions := p.AlphaCut + p.BpjsKesCut + p.BpjsTkCut + p.Pph21TerCut

	earningsRows := [][2]string{
		{"Basic Salary", formatIDR(p.BasicSalary)},
		{"Fixed Allowance", formatIDR(p.Allowance)},
		{"", ""},
		{"", ""},
	}
	deductionRows := [][2]string{
		{fmt.Sprintf("Alpha Deduction (%d/%d days)", p.AlphaCount, p.WorkingDays), formatIDR(p.AlphaCut)},
		{"BPJS Kesehatan (1%)", formatIDR(p.BpjsKesCut)},
		{"BPJS TK (JHT 2% + JP 1%)", formatIDR(p.BpjsTkCut)},
		{"PPh 21 TER", formatIDR(p.Pph21TerCut)},
	}

	renderBreakdownColumn(pdf, leftX, startY, "EARNINGS", earningsRows, "Total Earnings", formatIDR(totalEarnings), false)
	endY := renderBreakdownColumn(pdf, rightX, startY, "DEDUCTIONS", deductionRows, "Total Deductions", formatIDR(totalDeductions), true)

	pdf.SetY(endY + 8)
}

func renderBreakdownColumn(
	pdf *fpdf.Fpdf,
	x, y float64,
	title string,
	rows [][2]string,
	totalLabel, totalValue string,
	isDeduction bool,
) float64 {
	// soft corporate header bar with hairline border
	pdf.SetXY(x, y)
	pdf.SetFillColor(241, 245, 249)
	pdf.SetDrawColor(203, 213, 225)
	pdf.SetLineWidth(0.25)
	pdf.SetTextColor(15, 23, 42)
	pdf.SetFont("Helvetica", "B", 8.5)
	pdf.CellFormat(pdfHalfColWidth, 8, "  "+asciiSafe(title), "1", 0, "L", true, 0, "")

	curY := y + 8
	rowH := 8.0
	for _, r := range rows {
		pdf.SetXY(x, curY)
		pdf.SetDrawColor(226, 232, 240)
		pdf.SetFillColor(255, 255, 255)
		pdf.SetFont("Helvetica", "", 8.5)
		pdf.SetTextColor(51, 65, 85)
		pdf.CellFormat(pdfLabelSubWidth, rowH, "  "+asciiSafe(r[0]), "LTB", 0, "L", true, 0, "")

		if isDeduction && r[1] != "" {
			pdf.SetTextColor(185, 28, 28)
		} else {
			pdf.SetTextColor(15, 23, 42)
		}
		pdf.CellFormat(pdfAmtSubWidth, rowH, asciiSafe(r[1])+"  ", "RTB", 0, "R", true, 0, "")
		curY += rowH
	}

	// total row
	pdf.SetXY(x, curY)
	pdf.SetFillColor(248, 250, 252)
	pdf.SetDrawColor(203, 213, 225)
	pdf.SetFont("Helvetica", "B", 8.5)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(pdfLabelSubWidth, 9, "  "+asciiSafe(totalLabel), "LTB", 0, "L", true, 0, "")
	if isDeduction {
		pdf.SetTextColor(185, 28, 28)
	}
	pdf.CellFormat(pdfAmtSubWidth, 9, asciiSafe(totalValue)+"  ", "RTB", 0, "R", true, 0, "")

	return curY + 9
}

func (g *PayslipPDFGenerator) renderTakeHomePay(pdf *fpdf.Fpdf, p domain.PayslipDetail) {
	y := pdf.GetY()
	boxH := 19.0

	pdf.SetFillColor(248, 250, 252)
	pdf.SetDrawColor(203, 213, 225)
	pdf.SetLineWidth(0.3)
	pdf.Rect(pdfMargin, y, pdfContentWidth, boxH, "DF")

	pdf.SetXY(pdfMargin+5, y+3.5)
	pdf.SetFont("Helvetica", "B", 10.5)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(90, 5.5, "NET TAKE-HOME PAY", "", 0, "L", false, 0, "")

	pdf.SetXY(pdfMargin+95, y+4)
	pdf.SetFont("Helvetica", "B", 14.5)
	pdf.SetTextColor(21, 128, 61)
	pdf.CellFormat(80, 11, asciiSafe(formatIDR(p.TakeHomePay)), "", 0, "R", false, 0, "")

	pdf.SetXY(pdfMargin+5, y+10)
	pdf.SetFont("Helvetica", "", 8)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(90, 5, "Net amount payable for this payroll period", "", 1, "L", false, 0, "")

	pdf.SetY(y + boxH + 10)
}

func (g *PayslipPDFGenerator) renderFooterStamp(pdf *fpdf.Fpdf, p domain.PayslipDetail, issuedAt time.Time) {
	y := pdf.GetY()
	wibTime := issuedAt.In(g.wibLoc)

	qrBottomY := y
	if p.VerificationCode != nil && strings.TrimSpace(*p.VerificationCode) != "" {
		code := strings.TrimSpace(*p.VerificationCode)
		verifyURL := buildVerificationURL(g.frontendBaseURL, code)
		if registerAndDrawQRCode(pdf, "payslip_verify_qr", verifyURL, pdfMargin, y, 20) {
			pdf.SetXY(pdfMargin+23, y+3.5)
			pdf.SetFont("Helvetica", "B", 7.5)
			pdf.SetTextColor(15, 23, 42)
			pdf.CellFormat(80, 4.2, "Verify Document Authenticity", "", 1, "L", false, 0, "")

			pdf.SetX(pdfMargin + 23)
			pdf.SetFont("Helvetica", "", 7)
			pdf.SetTextColor(100, 116, 139)
			pdf.CellFormat(80, 4, "Scan QR code or verify at /verify/"+fitPDFText(pdf, code, 42), "", 1, "L", false, 0, "")

			pdf.SetX(pdfMargin + 23)
			pdf.CellFormat(80, 3.8, fitPDFText(pdf, verifyURL, 82), "", 1, "L", false, 0, "")
			qrBottomY = y + 22
		}
	}

	sigBottomY := y
	if p.CompanySignatoryName != nil && strings.TrimSpace(*p.CompanySignatoryName) != "" {
		sigName := strings.TrimSpace(*p.CompanySignatoryName)
		sigTitle := "Authorized Signatory"
		if p.CompanySignatoryTitle != nil && strings.TrimSpace(*p.CompanySignatoryTitle) != "" {
			sigTitle = strings.TrimSpace(*p.CompanySignatoryTitle)
		}
		pdf.SetXY(pdfMargin, y)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(pdfContentWidth, 4.5, "Authorized by:", "", 1, "R", false, 0, "")

		pdf.SetX(pdfMargin)
		pdf.SetFont("Helvetica", "B", 9)
		pdf.SetTextColor(15, 23, 42)
		pdf.CellFormat(pdfContentWidth, 5, fitPDFText(pdf, sigName, pdfContentWidth), "", 1, "R", false, 0, "")

		pdf.SetX(pdfMargin)
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(100, 116, 139)
		pdf.CellFormat(pdfContentWidth, 4.5, fitPDFText(pdf, sigTitle, pdfContentWidth), "", 1, "R", false, 0, "")
		sigBottomY = pdf.GetY() + 4
	}

	y = qrBottomY
	if sigBottomY > y {
		y = sigBottomY
	}

	pdf.SetDrawColor(226, 232, 240)
	pdf.SetLineWidth(0.25)
	pdf.Line(pdfMargin, y, pdfMargin+pdfContentWidth, y)

	pdf.SetXY(pdfMargin, y+4)
	pdf.SetFont("Helvetica", "B", 8)
	pdf.SetTextColor(21, 128, 61)
	pdf.CellFormat(100, 5, "Status: FINALIZED (Immutable Payroll Snapshot)", "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "", 8)
	pdf.SetTextColor(100, 116, 139)
	pdf.CellFormat(80, 5, fmt.Sprintf("Issued on %s WIB", wibTime.Format("02 Jan 2006, 15:04")), "", 1, "R", false, 0, "")
}
