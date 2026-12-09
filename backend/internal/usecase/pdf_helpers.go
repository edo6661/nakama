package usecase

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
	qrcode "github.com/skip2/go-qrcode"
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

// fetchPDFLogo downloads company logo bytes from R2 or an external http(s) URL with a short timeout; returns nil on any error for graceful PDF fallback.
func fetchPDFLogo(ctx context.Context, storage domain.StorageService, logoURL *string) ([]byte, string) {
	if logoURL == nil {
		return nil, ""
	}
	trimmed := strings.TrimSpace(*logoURL)
	if trimmed == "" {
		return nil, ""
	}

	fetchCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	var imgBytes []byte
	var err error

	if isStorageObjectKey(trimmed) {
		if storage == nil {
			return nil, ""
		}
		imgBytes, err = storage.Download(fetchCtx, trimmed)
		if err != nil {
			return nil, ""
		}
	} else {
		req, reqErr := http.NewRequestWithContext(fetchCtx, http.MethodGet, trimmed, nil)
		if reqErr != nil {
			return nil, ""
		}
		client := &http.Client{Timeout: 3 * time.Second}
		resp, respErr := client.Do(req)
		if respErr != nil {
			return nil, ""
		}
		defer resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return nil, ""
		}
		imgBytes, err = io.ReadAll(io.LimitReader(resp.Body, domain.MaxCompanyLogoBytes+1))
		if err != nil || len(imgBytes) > domain.MaxCompanyLogoBytes {
			return nil, ""
		}
	}

	if len(imgBytes) == 0 {
		return nil, ""
	}

	switch http.DetectContentType(imgBytes) {
	case "image/png":
		return imgBytes, "PNG"
	case "image/jpeg":
		return imgBytes, "JPG"
	default:
		return nil, ""
	}
}

// registerAndDrawPDFLogo embeds a PNG/JPG logo into the PDF header and returns its rendered width (0 on failure).
func registerAndDrawPDFLogo(pdf *fpdf.Fpdf, logoBytes []byte, imgType string, x, y, maxW, maxH float64) float64 {
	if len(logoBytes) == 0 || imgType == "" {
		return 0
	}
	alias := "company_logo"
	opts := fpdf.ImageOptions{ImageType: imgType, ReadDpi: true}
	info := pdf.RegisterImageOptionsReader(alias, opts, bytes.NewReader(logoBytes))
	if !pdf.Ok() || info == nil || info.Width() <= 0 || info.Height() <= 0 {
		pdf.ClearError()
		return 0
	}

	scaleW := maxW / info.Width()
	scaleH := maxH / info.Height()
	scale := scaleW
	if scaleH < scale {
		scale = scaleH
	}
	drawW := info.Width() * scale
	drawH := info.Height() * scale

	pdf.ImageOptions(alias, x, y, drawW, drawH, false, opts, 0, "")
	if !pdf.Ok() {
		pdf.ClearError()
		return 0
	}
	return drawW
}

func generateVerificationCode() string {
	return uuid.NewString()
}

func buildVerificationURL(frontendBaseURL, code string) string {
	trimmedCode := strings.TrimSpace(code)
	if trimmedCode == "" {
		return ""
	}
	base := strings.TrimRight(strings.TrimSpace(frontendBaseURL), "/")
	if base == "" {
		base = "http://localhost:5173"
	}
	return base + "/verify/" + trimmedCode
}

// registerAndDrawQRCode generates a QR code PNG for verifyURL and draws it at (x, y) in mm.
func registerAndDrawQRCode(pdf *fpdf.Fpdf, alias, verifyURL string, x, y, sizeMM float64) bool {
	if strings.TrimSpace(verifyURL) == "" || sizeMM <= 0 {
		return false
	}
	pngBytes, err := qrcode.Encode(verifyURL, qrcode.Medium, 256)
	if err != nil || len(pngBytes) == 0 {
		return false
	}
	opts := fpdf.ImageOptions{ImageType: "PNG", ReadDpi: false}
	info := pdf.RegisterImageOptionsReader(alias, opts, bytes.NewReader(pngBytes))
	if !pdf.Ok() || info == nil {
		pdf.ClearError()
		return false
	}
	pdf.ImageOptions(alias, x, y, sizeMM, sizeMM, false, opts, 0, "")
	if !pdf.Ok() {
		pdf.ClearError()
		return false
	}
	return true
}

func parseHexColor(raw *string) (int, int, int, bool) {
	if raw == nil {
		return 0, 0, 0, false
	}
	trimmed := strings.TrimSpace(*raw)
	if !hexColorPattern.MatchString(trimmed) {
		return 0, 0, 0, false
	}
	r, err1 := strconv.ParseInt(trimmed[1:3], 16, 64)
	g, err2 := strconv.ParseInt(trimmed[3:5], 16, 64)
	b, err3 := strconv.ParseInt(trimmed[5:7], 16, 64)
	if err1 != nil || err2 != nil || err3 != nil {
		return 0, 0, 0, false
	}
	return int(r), int(g), int(b), true
}

func formatCompanyMetaLine(address, taxID *string) string {
	parts := make([]string, 0, 2)
	if address != nil && strings.TrimSpace(*address) != "" {
		parts = append(parts, strings.TrimSpace(*address))
	}
	if taxID != nil && strings.TrimSpace(*taxID) != "" {
		parts = append(parts, "NPWP: "+strings.TrimSpace(*taxID))
	}
	return strings.Join(parts, " | ")
}
