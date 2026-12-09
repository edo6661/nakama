package usecase

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
	"github.com/xuri/excelize/v2"
)

type ReportExportUsecase struct {
	repo   domain.DashboardRepository
	wibLoc *time.Location
}

var _ domain.ReportExportUsecase = (*ReportExportUsecase)(nil)

func NewReportExportUsecase(repo domain.DashboardRepository) *ReportExportUsecase {
	loc, err := time.LoadLocation(dashboardTimezone)
	if err != nil {
		loc = time.FixedZone("WIB", 7*3600)
	}
	return &ReportExportUsecase{
		repo:   repo,
		wibLoc: loc,
	}
}

func (u *ReportExportUsecase) ExportAttendanceReport(
	ctx context.Context,
	month, year int,
	format string,
) (*domain.ReportFile, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}

	fields := make(map[string]string)
	if month < 1 || month > 12 {
		fields["month"] = "must be between 1 and 12"
	}
	if year < 2000 || year > 2100 {
		fields["year"] = "must be between 2000 and 2100"
	}

	normalizedFmt := strings.ToLower(strings.TrimSpace(format))
	if normalizedFmt == "" {
		normalizedFmt = "xlsx"
	}
	if normalizedFmt != "xlsx" && normalizedFmt != "pdf" {
		fields["format"] = "must be xlsx or pdf"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	startTime := time.Date(year, time.Month(month), 1, 0, 0, 0, 0, u.wibLoc)
	endTime := startTime.AddDate(0, 1, -1)
	startDate := startTime.Format("2006-01-02")
	endDate := endTime.Format("2006-01-02")

	companyName, rows, err := u.repo.GetMonthlyAttendanceReport(ctx, companyID, startDate, endDate)
	if err != nil {
		return nil, err
	}

	if normalizedFmt == "pdf" {
		pdfBytes, err := u.buildAttendancePDF(companyName, month, year, rows)
		if err != nil {
			return nil, err
		}
		return &domain.ReportFile{
			Bytes:       pdfBytes,
			ContentType: "application/pdf",
			Filename:    fmt.Sprintf("attendance_report_%04d_%02d.pdf", year, month),
		}, nil
	}

	xlsxBytes, err := u.buildAttendanceXLSX(companyName, month, year, rows)
	if err != nil {
		return nil, err
	}
	return &domain.ReportFile{
		Bytes:       xlsxBytes,
		ContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		Filename:    fmt.Sprintf("attendance_report_%04d_%02d.xlsx", year, month),
	}, nil
}

func (u *ReportExportUsecase) ExportPayrollReport(
	ctx context.Context,
	periodID uuid.UUID,
	format string,
) (*domain.ReportFile, error) {
	companyID, err := domain.MustCompanyID(ctx)
	if err != nil {
		return nil, err
	}
	claims, ok := domain.GetAuthContext(ctx)
	if !ok {
		return nil, domain.ErrUserNotFound
	}
	if claims.Role != domain.RoleHC {
		return nil, domain.ErrCompanyAccessDenied
	}

	fields := make(map[string]string)
	if periodID == uuid.Nil {
		fields["period_id"] = "required"
	}
	normalizedFmt := strings.ToLower(strings.TrimSpace(format))
	if normalizedFmt == "" {
		normalizedFmt = "xlsx"
	}
	if normalizedFmt != "xlsx" {
		fields["format"] = "must be xlsx"
	}
	if len(fields) > 0 {
		return nil, validationErr(fields)
	}

	data, err := u.repo.GetPayrollReportData(ctx, companyID, periodID)
	if err != nil {
		return nil, err
	}

	xlsxBytes, err := u.buildPayrollXLSX(data)
	if err != nil {
		return nil, err
	}
	return &domain.ReportFile{
		Bytes:       xlsxBytes,
		ContentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		Filename:    fmt.Sprintf("payroll_report_%04d_%02d.xlsx", data.Period.PeriodYear, data.Period.PeriodMonth),
	}, nil
}

func (u *ReportExportUsecase) buildAttendanceXLSX(
	companyName string,
	month, year int,
	rows []domain.AttendanceReportRow,
) ([]byte, error) {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()

	const sheet = "Attendance Report"
	defaultSheet := f.GetSheetName(0)
	if err := f.SetSheetName(defaultSheet, sheet); err != nil {
		return nil, fmt.Errorf("rename attendance sheet: %w", err)
	}

	titleStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Size: 14, Color: "0F172A"},
	})
	subtitleStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Size: 10, Color: "475569"},
	})
	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "FFFFFF", Size: 10},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"1E293B"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
		Border:    thinExcelBorders(),
	})
	cellStyle, _ := f.NewStyle(&excelize.Style{
		Alignment: &excelize.Alignment{Vertical: "center"},
		Border:    thinExcelBorders(),
	})
	centerStyle, _ := f.NewStyle(&excelize.Style{
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
		Border:    thinExcelBorders(),
	})

	periodLabel := fmt.Sprintf("%s %d", englishMonthName(month), year)
	generatedAt := time.Now().In(u.wibLoc).Format("02 Jan 2006 15:04 WIB")

	_ = f.SetCellValue(sheet, "A1", fmt.Sprintf("%s — Monthly Attendance Report", fallbackText(companyName, "Nakama HRIS")))
	_ = f.SetCellStyle(sheet, "A1", "A1", titleStyle)
	_ = f.SetCellValue(sheet, "A2", fmt.Sprintf("Period: %s | Generated: %s | Total Records: %d", periodLabel, generatedAt, len(rows)))
	_ = f.SetCellStyle(sheet, "A2", "A2", subtitleStyle)

	headers := []string{
		"No",
		"NIK",
		"Employee Name",
		"Department",
		"Branch",
		"Date",
		"Clock In (WIB)",
		"Clock Out (WIB)",
		"Status",
		"Notes",
	}
	const headerRow = 4
	for colIdx, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(colIdx+1, headerRow)
		_ = f.SetCellValue(sheet, cell, h)
		_ = f.SetCellStyle(sheet, cell, cell, headerStyle)
	}
	_ = f.SetRowHeight(sheet, headerRow, 24)

	for i, r := range rows {
		rowNum := headerRow + 1 + i
		clockInStr := "-"
		if r.ClockIn != nil {
			clockInStr = r.ClockIn.In(u.wibLoc).Format("15:04:05")
		}
		clockOutStr := "-"
		if r.ClockOut != nil {
			clockOutStr = r.ClockOut.In(u.wibLoc).Format("15:04:05")
		}
		notesStr := "-"
		if r.Notes != nil && strings.TrimSpace(*r.Notes) != "" {
			notesStr = strings.TrimSpace(*r.Notes)
		}

		vals := []any{
			i + 1,
			r.EmployeeNIK,
			r.EmployeeName,
			r.DepartmentName,
			r.BranchName,
			r.AttendanceDate,
			clockInStr,
			clockOutStr,
			r.Status,
			notesStr,
		}
		for colIdx, v := range vals {
			cell, _ := excelize.CoordinatesToCellName(colIdx+1, rowNum)
			_ = f.SetCellValue(sheet, cell, v)
			if colIdx == 0 || colIdx >= 5 && colIdx <= 8 {
				_ = f.SetCellStyle(sheet, cell, cell, centerStyle)
			} else {
				_ = f.SetCellStyle(sheet, cell, cell, cellStyle)
			}
		}
	}

	autoFitExcelColumns(f, sheet, len(headers), headerRow, len(rows))

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		return nil, fmt.Errorf("write attendance xlsx: %w", err)
	}
	return buf.Bytes(), nil
}

func (u *ReportExportUsecase) buildAttendancePDF(
	companyName string,
	month, year int,
	rows []domain.AttendanceReportRow,
) ([]byte, error) {
	pdf := fpdf.New("L", "mm", "A4", "")
	const margin = 12.0
	const pageW = 297.0
	const contentW = pageW - (2 * margin)

	pdf.SetMargins(margin, margin, margin)
	pdf.SetAutoPageBreak(true, margin)
	pdf.AddPage()

	periodLabel := fmt.Sprintf("%s %d", englishMonthName(month), year)
	generatedAt := time.Now().In(u.wibLoc).Format("02 Jan 2006 15:04 WIB")

	pdf.SetFont("Helvetica", "B", 14)
	pdf.SetTextColor(15, 23, 42)
	pdf.CellFormat(contentW*0.65, 7, fitPDFText(pdf, fallbackText(companyName, "Nakama HRIS")+" - Attendance Report", contentW*0.65), "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "B", 10.5)
	pdf.SetTextColor(51, 65, 85)
	pdf.CellFormat(contentW*0.35, 7, asciiSafe(periodLabel), "", 1, "R", false, 0, "")

	var presentCount, lateCount, alphaCount, leaveCount int
	for _, r := range rows {
		switch r.Status {
		case domain.AttendanceStatusPresent:
			presentCount++
		case domain.AttendanceStatusLate:
			lateCount++
		case domain.AttendanceStatusAlpha:
			alphaCount++
		case domain.AttendanceStatusLeave, domain.AttendanceStatusSick:
			leaveCount++
		}
	}

	pdf.SetFont("Helvetica", "", 8.5)
	pdf.SetTextColor(100, 116, 139)
	summaryLine := fmt.Sprintf(
		"Generated: %s | Total: %d | Present: %d | Late: %d | Alpha: %d | Leave/Sick: %d",
		generatedAt, len(rows), presentCount, lateCount, alphaCount, leaveCount,
	)
	pdf.CellFormat(contentW, 5.5, asciiSafe(summaryLine), "", 1, "L", false, 0, "")

	divY := pdf.GetY() + 2
	pdf.SetDrawColor(203, 213, 225)
	pdf.SetLineWidth(0.35)
	pdf.Line(margin, divY, margin+contentW, divY)
	pdf.SetY(divY + 4)

	colWidths := []float64{10, 24, 48, 36, 36, 25, 22, 22, 22, 28}
	colHeaders := []string{"No", "NIK", "Employee", "Department", "Branch", "Date", "In (WIB)", "Out (WIB)", "Status", "Notes"}

	drawHeader := func() {
		pdf.SetFillColor(241, 245, 249)
		pdf.SetDrawColor(203, 213, 225)
		pdf.SetLineWidth(0.25)
		pdf.SetTextColor(15, 23, 42)
		pdf.SetFont("Helvetica", "B", 8.5)
		for i, h := range colHeaders {
			align := "L"
			label := " " + asciiSafe(h)
			if i == 0 || (i >= 5 && i <= 8) {
				align = "C"
				label = asciiSafe(h)
			}
			pdf.CellFormat(colWidths[i], 8, label, "1", 0, align, true, 0, "")
		}
		pdf.Ln(-1)
	}

	drawHeader()

	if len(rows) == 0 {
		pdf.SetFillColor(248, 250, 252)
		pdf.SetDrawColor(226, 232, 240)
		pdf.SetLineWidth(0.25)
		pdf.SetTextColor(100, 116, 139)
		pdf.SetFont("Helvetica", "I", 9)
		pdf.CellFormat(contentW, 10, "No attendance records found for this period.", "1", 1, "C", true, 0, "")
	} else {
		for idx, r := range rows {
			if pdf.GetY() > 186 {
				pdf.AddPage()
				drawHeader()
			}
			if idx%2 == 1 {
				pdf.SetFillColor(248, 250, 252)
			} else {
				pdf.SetFillColor(255, 255, 255)
			}
			pdf.SetDrawColor(226, 232, 240)
			pdf.SetLineWidth(0.25)
			pdf.SetTextColor(30, 41, 59)
			pdf.SetFont("Helvetica", "", 8)

			clockInStr := "-"
			if r.ClockIn != nil {
				clockInStr = r.ClockIn.In(u.wibLoc).Format("15:04")
			}
			clockOutStr := "-"
			if r.ClockOut != nil {
				clockOutStr = r.ClockOut.In(u.wibLoc).Format("15:04")
			}
			notesStr := "-"
			if r.Notes != nil && strings.TrimSpace(*r.Notes) != "" {
				notesStr = strings.TrimSpace(*r.Notes)
			}

			rowVals := []string{
				fmt.Sprintf("%d", idx+1),
				r.EmployeeNIK,
				r.EmployeeName,
				r.DepartmentName,
				r.BranchName,
				r.AttendanceDate,
				clockInStr,
				clockOutStr,
				r.Status,
				notesStr,
			}
			for colIdx, val := range rowVals {
				align := "L"
				if colIdx == 0 || (colIdx >= 5 && colIdx <= 8) {
					align = "C"
				}
				text := fitPDFText(pdf, val, colWidths[colIdx]-3)
				if align == "L" {
					text = " " + text
				}
				pdf.CellFormat(colWidths[colIdx], 6.8, text, "1", 0, align, true, 0, "")
			}
			pdf.Ln(-1)
		}
	}

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, fmt.Errorf("render attendance pdf: %w", err)
	}
	return buf.Bytes(), nil
}

func (u *ReportExportUsecase) buildPayrollXLSX(data *domain.PayrollReportExportData) ([]byte, error) {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()

	const sheet = "Payroll Recap"
	defaultSheet := f.GetSheetName(0)
	if err := f.SetSheetName(defaultSheet, sheet); err != nil {
		return nil, fmt.Errorf("rename payroll sheet: %w", err)
	}

	titleStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Size: 14, Color: "0F172A"},
	})
	subtitleStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Size: 10, Color: "475569"},
	})
	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "FFFFFF", Size: 10},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"1E293B"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
		Border:    thinExcelBorders(),
	})
	textStyle, _ := f.NewStyle(&excelize.Style{
		Alignment: &excelize.Alignment{Vertical: "center"},
		Border:    thinExcelBorders(),
	})
	centerStyle, _ := f.NewStyle(&excelize.Style{
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
		Border:    thinExcelBorders(),
	})
	currencyStyle, _ := f.NewStyle(&excelize.Style{
		NumFmt:    3, // #,##0
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
		Border:    thinExcelBorders(),
	})
	totalLabelStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "0F172A"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"F1F5F9"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
		Border:    thinExcelBorders(),
	})
	totalCurrencyStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "0F172A"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"F1F5F9"}, Pattern: 1},
		NumFmt:    3,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
		Border:    thinExcelBorders(),
	})

	periodLabel := fmt.Sprintf("%s %d", englishMonthName(data.Period.PeriodMonth), data.Period.PeriodYear)
	generatedAt := time.Now().In(u.wibLoc).Format("02 Jan 2006 15:04 WIB")

	_ = f.SetCellValue(sheet, "A1", fmt.Sprintf("%s — Payroll Recapitulation Report", fallbackText(data.CompanyName, "Nakama HRIS")))
	_ = f.SetCellStyle(sheet, "A1", "A1", titleStyle)
	_ = f.SetCellValue(sheet, "A2", fmt.Sprintf("Period: %s | Status: %s | Employees: %d | Generated: %s", periodLabel, data.Period.Status, len(data.Rows), generatedAt))
	_ = f.SetCellStyle(sheet, "A2", "A2", subtitleStyle)

	headers := []string{
		"No",
		"NIK",
		"Employee Name",
		"Department",
		"Position",
		"PTKP",
		"Bank",
		"Account Number",
		"NPWP",
		"Work Days",
		"Alpha Days",
		"Basic Salary",
		"Allowance",
		"Gross Earnings",
		"Alpha Deduction",
		"BPJS Kesehatan",
		"BPJS TK",
		"PPh 21 TER",
		"Take-Home Pay",
	}
	const headerRow = 4
	for colIdx, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(colIdx+1, headerRow)
		_ = f.SetCellValue(sheet, cell, h)
		_ = f.SetCellStyle(sheet, cell, cell, headerStyle)
	}
	_ = f.SetRowHeight(sheet, headerRow, 24)

	var sumBasic, sumAllowance, sumGross, sumAlphaCut, sumBpjsKes, sumBpjsTk, sumPph21, sumTakeHome float64
	for i, r := range data.Rows {
		rowNum := headerRow + 1 + i
		gross := r.BasicSalary + r.Allowance

		sumBasic += r.BasicSalary
		sumAllowance += r.Allowance
		sumGross += gross
		sumAlphaCut += r.AlphaCut
		sumBpjsKes += r.BpjsKesCut
		sumBpjsTk += r.BpjsTkCut
		sumPph21 += r.Pph21TerCut
		sumTakeHome += r.TakeHomePay

		vals := []any{
			i + 1,
			r.EmployeeNIK,
			r.EmployeeName,
			fallbackText(r.DepartmentName, "-"),
			fallbackText(r.PositionName, "-"),
			fallbackText(r.PTKPStatus, "TK/0"),
			derefOrDash(r.BankName),
			derefOrDash(r.BankAccountNumber),
			derefOrDash(r.NPWP),
			r.WorkingDays,
			r.AlphaCount,
			r.BasicSalary,
			r.Allowance,
			gross,
			r.AlphaCut,
			r.BpjsKesCut,
			r.BpjsTkCut,
			r.Pph21TerCut,
			r.TakeHomePay,
		}

		for colIdx, v := range vals {
			cell, _ := excelize.CoordinatesToCellName(colIdx+1, rowNum)
			_ = f.SetCellValue(sheet, cell, v)
			switch {
			case colIdx == 0 || colIdx == 5 || colIdx == 9 || colIdx == 10:
				_ = f.SetCellStyle(sheet, cell, cell, centerStyle)
			case colIdx >= 11:
				_ = f.SetCellStyle(sheet, cell, cell, currencyStyle)
			default:
				_ = f.SetCellStyle(sheet, cell, cell, textStyle)
			}
		}
	}

	totalRow := headerRow + 1 + len(data.Rows)
	startLabelCell, _ := excelize.CoordinatesToCellName(1, totalRow)
	endLabelCell, _ := excelize.CoordinatesToCellName(11, totalRow)
	_ = f.MergeCell(sheet, startLabelCell, endLabelCell)
	_ = f.SetCellValue(sheet, startLabelCell, "TOTAL")
	_ = f.SetCellStyle(sheet, startLabelCell, endLabelCell, totalLabelStyle)

	totals := []float64{sumBasic, sumAllowance, sumGross, sumAlphaCut, sumBpjsKes, sumBpjsTk, sumPph21, sumTakeHome}
	for idx, totalVal := range totals {
		cell, _ := excelize.CoordinatesToCellName(12+idx, totalRow)
		_ = f.SetCellValue(sheet, cell, totalVal)
		_ = f.SetCellStyle(sheet, cell, cell, totalCurrencyStyle)
	}
	_ = f.SetRowHeight(sheet, totalRow, 22)

	autoFitExcelColumns(f, sheet, len(headers), headerRow, len(data.Rows)+1)

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		return nil, fmt.Errorf("write payroll xlsx: %w", err)
	}
	return buf.Bytes(), nil
}

func thinExcelBorders() []excelize.Border {
	return []excelize.Border{
		{Type: "left", Color: "CBD5E1", Style: 1},
		{Type: "top", Color: "CBD5E1", Style: 1},
		{Type: "right", Color: "CBD5E1", Style: 1},
		{Type: "bottom", Color: "CBD5E1", Style: 1},
	}
}

func autoFitExcelColumns(f *excelize.File, sheet string, colCount, headerRow, dataRowCount int) {
	maxRow := headerRow + dataRowCount
	for col := 1; col <= colCount; col++ {
		maxLen := 8
		for row := headerRow; row <= maxRow; row++ {
			cell, err := excelize.CoordinatesToCellName(col, row)
			if err != nil {
				continue
			}
			val, err := f.GetCellValue(sheet, cell)
			if err != nil {
				continue
			}
			if len(val) > maxLen {
				maxLen = len(val)
			}
		}
		width := float64(maxLen) + 4
		if width > 40 {
			width = 40
		}
		colName, err := excelize.ColumnNumberToName(col)
		if err == nil {
			_ = f.SetColWidth(sheet, colName, colName, width)
		}
	}
}

func derefOrDash(raw *string) string {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return "-"
	}
	return strings.TrimSpace(*raw)
}
