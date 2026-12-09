package usecase

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
)

const (
	pdfPageWidth     = 210.0
	pdfMargin        = 15.0
	pdfContentWidth  = pdfPageWidth - (2 * pdfMargin)
	pdfColumnGap     = 4.0
	pdfHalfColWidth  = (pdfContentWidth - pdfColumnGap) / 2.0
	pdfLabelSubWidth = 54.0
	pdfAmtSubWidth   = pdfHalfColWidth - pdfLabelSubWidth
)

func formatIDR(amount float64) string {
	// digits only with id thousand separators — matches ui (no Rp prefix)
	neg := amount < 0
	rounded := int64(math.Round(math.Abs(amount)))
	raw := strconv.FormatInt(rounded, 10)

	var b strings.Builder
	if neg {
		b.WriteByte('-')
	}
	n := len(raw)
	for i := 0; i < n; i++ {
		if i > 0 && (n-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteByte(raw[i])
	}
	return b.String()
}

func englishMonthName(month int) string {
	if month < 1 || month > 12 {
		return fmt.Sprintf("Month %d", month)
	}
	return time.Month(month).String()
}

func fallbackText(raw, fallback string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return fallback
	}
	return trimmed
}

func fitPDFText(pdf *fpdf.Fpdf, s string, maxWidthMM float64) string {
	clean := asciiSafe(s)
	if pdf.GetStringWidth(clean) <= maxWidthMM {
		return clean
	}
	ellipsis := "..."
	runes := []rune(clean)
	for len(runes) > 0 {
		candidate := string(runes) + ellipsis
		if pdf.GetStringWidth(candidate) <= maxWidthMM {
			return candidate
		}
		runes = runes[:len(runes)-1]
	}
	return ellipsis
}

// sanitize to printable latin-1/ascii for core helvetica font compatibility in fpdf
func asciiSafe(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r >= 32 && r <= 126 {
			b.WriteRune(r)
		} else if r >= 160 && r <= 255 {
			b.WriteRune(r)
		} else if r == '\t' || r == '\n' {
			b.WriteRune(' ')
		} else {
			b.WriteRune('?')
		}
	}
	return b.String()
}
