package handler

import (
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
)

const docxMimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

// sniffMultipartFileHead reads up to 512 bytes for MIME detection and rewinds the file so it remains seekable for S3/R2 uploads.
func sniffMultipartFileHead(file multipart.File) ([]byte, error) {
	head := make([]byte, 512)
	n, err := io.ReadFull(file, head)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return nil, err
	}
	if _, seekErr := file.Seek(0, io.SeekStart); seekErr != nil {
		return nil, seekErr
	}
	return head[:n], nil
}

// openMultipartResumeFile tries each field name in order and returns the first uploaded file.
func openMultipartResumeFile(r *http.Request, fieldNames ...string) (multipart.File, *multipart.FileHeader, error) {
	if len(fieldNames) == 0 {
		fieldNames = []string{"resume", "cv"}
	}
	var lastErr error = http.ErrMissingFile
	for _, field := range fieldNames {
		file, header, err := r.FormFile(field)
		if err == nil {
			return file, header, nil
		}
		lastErr = err
		if !errors.Is(err, http.ErrMissingFile) {
			return nil, nil, err
		}
	}
	return nil, nil, lastErr
}

// sniffAndDetectResumeContentType sniffs magic bytes, rewinds file, and identifies PDF or DOCX.
func sniffAndDetectResumeContentType(file multipart.File, header *multipart.FileHeader) (string, error) {
	head, err := sniffMultipartFileHead(file)
	if err != nil {
		return "", err
	}
	return detectResumeContentType(head, header), nil
}

func detectResumeContentType(head []byte, header *multipart.FileHeader) string {
	detected := http.DetectContentType(head)
	if strings.HasPrefix(string(head), "%PDF") {
		return "application/pdf"
	}
	// docx files are zip containers, so http.DetectContentType sniffs application/zip
	if len(head) >= 2 && head[0] == 'P' && head[1] == 'K' {
		filenameLower := strings.ToLower(strings.TrimSpace(header.Filename))
		declared := strings.ToLower(strings.TrimSpace(strings.Split(header.Header.Get("Content-Type"), ";")[0]))
		if strings.HasSuffix(filenameLower, ".docx") || declared == docxMimeType {
			return docxMimeType
		}
	}
	return detected
}
