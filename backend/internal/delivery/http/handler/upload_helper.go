package handler

import (
	"errors"
	"io"
	"mime/multipart"
)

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
