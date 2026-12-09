package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type AnnouncementHandler struct {
	usecase domain.AnnouncementUsecase
}

func NewAnnouncementHandler(usecase domain.AnnouncementUsecase) *AnnouncementHandler {
	return &AnnouncementHandler{usecase: usecase}
}

type announcementPayload struct {
	Title    string `json:"title"`
	Content  string `json:"content"`
	Category string `json:"category"`
	IsPinned bool   `json:"is_pinned"`
}

func (h *AnnouncementHandler) List(w http.ResponseWriter, r *http.Request) {
	items, err := h.usecase.List(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Announcements fetched", items)
}

func (h *AnnouncementHandler) Create(w http.ResponseWriter, r *http.Request) {
	var body announcementPayload
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid JSON payload", &response.ErrorDetail{
			Code: "INVALID_JSON",
		})
		return
	}

	created, err := h.usecase.Create(r.Context(), domain.CreateAnnouncementInput{
		Title:    body.Title,
		Content:  body.Content,
		Category: body.Category,
		IsPinned: body.IsPinned,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Announcement created", created)
}

func (h *AnnouncementHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || id == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid announcement id", &response.ErrorDetail{
			Code: "INVALID_ANNOUNCEMENT_ID",
		})
		return
	}

	var body announcementPayload
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid JSON payload", &response.ErrorDetail{
			Code: "INVALID_JSON",
		})
		return
	}

	updated, err := h.usecase.Update(r.Context(), id, domain.UpdateAnnouncementInput{
		Title:    body.Title,
		Content:  body.Content,
		Category: body.Category,
		IsPinned: body.IsPinned,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Announcement updated", updated)
}

func (h *AnnouncementHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(strings.TrimSpace(chi.URLParam(r, "id")))
	if err != nil || id == uuid.Nil {
		response.Error(w, http.StatusBadRequest, "Invalid announcement id", &response.ErrorDetail{
			Code: "INVALID_ANNOUNCEMENT_ID",
		})
		return
	}

	if err := h.usecase.Delete(r.Context(), id); err != nil {
		h.handleError(w, err)
		return
	}
	response.Success[any](w, http.StatusOK, "Announcement deleted", nil)
}

func (h *AnnouncementHandler) handleError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.Is(err, domain.ErrTenantContextRequired):
		response.Error(w, http.StatusForbidden, "Tenant context is required", &response.ErrorDetail{
			Code: "TENANT_REQUIRED",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusUnauthorized, "User not found", &response.ErrorDetail{
			Code: "UNAUTHORIZED",
		})
	case errors.Is(err, domain.ErrAnnouncementNotFound):
		response.Error(w, http.StatusNotFound, "Announcement not found", &response.ErrorDetail{
			Code: "ANNOUNCEMENT_NOT_FOUND",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
