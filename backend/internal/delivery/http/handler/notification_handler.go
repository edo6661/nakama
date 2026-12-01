package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

const sseHeartbeatInterval = 25 * time.Second

type NotificationHandler struct {
	notificationService domain.NotificationService
}

func NewNotificationHandler(notificationService domain.NotificationService) *NotificationHandler {
	return &NotificationHandler{notificationService: notificationService}
}

func (h *NotificationHandler) ListMyNotifications(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	fields := make(map[string]string)

	limit := 20
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 || parsed > 50 {
			fields["limit"] = "must be between 1 and 50"
		} else {
			limit = parsed
		}
	}

	offset := 0
	if raw := strings.TrimSpace(q.Get("offset")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 0 {
			fields["offset"] = "must be a non-negative integer"
		} else {
			offset = parsed
		}
	}

	if len(fields) > 0 {
		response.Error(w, http.StatusBadRequest, "Invalid query parameters", &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: fields,
		})
		return
	}

	res, err := h.notificationService.ListMyNotifications(r.Context(), limit, offset)
	if err != nil {
		h.handleNotificationError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Notifications fetched", res)
}

func (h *NotificationHandler) Stream(w http.ResponseWriter, r *http.Request) {
	companyID, err := domain.MustCompanyID(r.Context())
	if err != nil {
		h.handleNotificationError(w, err)
		return
	}
	claims, ok := domain.GetAuthContext(r.Context())
	if !ok || claims.UserID == uuid.Nil {
		h.handleNotificationError(w, domain.ErrUserNotFound)
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		response.Error(w, http.StatusInternalServerError, "Streaming unsupported by server", &response.ErrorDetail{
			Code: "STREAMING_UNSUPPORTED",
		})
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	// flush initial comment so fetch-based sse client resolves headers immediately
	if _, err := fmt.Fprint(w, ": connected\n\n"); err != nil {
		return
	}
	flusher.Flush()

	ch, unsubscribe := h.notificationService.Subscribe(companyID, claims.UserID)
	defer unsubscribe()

	ticker := time.NewTicker(sseHeartbeatInterval)
	defer ticker.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case notif, open := <-ch:
			if !open {
				return
			}
			payload, err := json.Marshal(notif)
			if err != nil {
				continue
			}
			if _, err := fmt.Fprintf(w, "event: notification\ndata: %s\n\n", payload); err != nil {
				return
			}
			flusher.Flush()
		case <-ticker.C:
			if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func (h *NotificationHandler) MarkRead(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	updated, err := h.notificationService.MarkRead(r.Context(), id)
	if err != nil {
		h.handleNotificationError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Notification marked as read", updated)
}

func (h *NotificationHandler) MarkAllRead(w http.ResponseWriter, r *http.Request) {
	updatedCount, err := h.notificationService.MarkAllRead(r.Context())
	if err != nil {
		h.handleNotificationError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "All notifications marked as read", map[string]int64{
		"updated_count": updatedCount,
	})
}

func (h *NotificationHandler) handleNotificationError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Active company tenant context is required", &response.ErrorDetail{
			Code: "TENANT_CONTEXT_REQUIRED",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "User not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrNotificationNotFound):
		response.Error(w, http.StatusNotFound, "Notification not found", &response.ErrorDetail{
			Code: "NOT_FOUND",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
