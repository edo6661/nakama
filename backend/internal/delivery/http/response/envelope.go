package response

import (
	"bytes"
	"encoding/json"
	"net/http"
)

// standard api response wrapper
type Envelope[T any] struct {
	Success bool         `json:"success"`
	Message string       `json:"message"`
	Data    T            `json:"data"`
	Error   *ErrorDetail `json:"error"`
}

// structured error payload
type ErrorDetail struct {
	Code    string            `json:"code,omitempty"`
	Details string            `json:"details,omitempty"`
	Fields  map[string]string `json:"fields,omitempty"`
}

func Success[T any](w http.ResponseWriter, statusCode int, message string, data T) {
	writeJSON(w, statusCode, Envelope[T]{
		Success: true,
		Message: message,
		Data:    data,
		Error:   nil,
	})
}

func SuccessMessage(w http.ResponseWriter, statusCode int, message string) {
	writeJSON(w, statusCode, Envelope[any]{
		Success: true,
		Message: message,
		Data:    nil,
		Error:   nil,
	})
}

func Error(w http.ResponseWriter, statusCode int, message string, errDetail *ErrorDetail) {
	writeJSON(w, statusCode, Envelope[any]{
		Success: false,
		Message: message,
		Data:    nil,
		Error:   errDetail,
	})
}

func writeJSON[T any](w http.ResponseWriter, statusCode int, payload Envelope[T]) {
	var buf bytes.Buffer
	if err := json.NewEncoder(&buf).Encode(payload); err != nil {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"success":false,"message":"Failed to encode response","data":null,"error":{"code":"INTERNAL_ENCODING_ERROR"}}`))
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(statusCode)
	_, _ = buf.WriteTo(w)
}
