package handler

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type CompanyHandler struct {
	companyUsecase domain.CompanyUsecase
}

func NewCompanyHandler(companyUsecase domain.CompanyUsecase) *CompanyHandler {
	return &CompanyHandler{companyUsecase: companyUsecase}
}

type updateCompanyProfileRequest struct {
	Name           string  `json:"name"`
	Address        *string `json:"address"`
	TaxID          *string `json:"tax_id"`
	SignatoryName  *string `json:"signatory_name"`
	SignatoryTitle *string `json:"signatory_title"`
	BrandColor     *string `json:"brand_color"`
}

func (h *CompanyHandler) GetProfile(w http.ResponseWriter, r *http.Request) {
	companyID, err := domain.MustCompanyID(r.Context())
	if err != nil {
		response.Error(w, http.StatusForbidden, "Tenant context is required", &response.ErrorDetail{
			Code: "TENANT_REQUIRED",
		})
		return
	}

	detail, err := h.companyUsecase.GetCompanyProfile(r.Context(), companyID)
	if err != nil {
		h.handleError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Company profile fetched", detail)
}

func (h *CompanyHandler) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	companyID, err := domain.MustCompanyID(r.Context())
	if err != nil {
		response.Error(w, http.StatusForbidden, "Tenant context is required", &response.ErrorDetail{
			Code: "TENANT_REQUIRED",
		})
		return
	}

	var req updateCompanyProfileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "Invalid request body", &response.ErrorDetail{
			Code: "INVALID_REQUEST",
		})
		return
	}

	updated, err := h.companyUsecase.UpdateCompanyProfile(r.Context(), companyID, domain.UpdateCompanyProfileInput{
		Name:           req.Name,
		Address:        req.Address,
		TaxID:          req.TaxID,
		SignatoryName:  req.SignatoryName,
		SignatoryTitle: req.SignatoryTitle,
		BrandColor:     req.BrandColor,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Company profile updated successfully", updated)
}

func (h *CompanyHandler) UploadLogo(w http.ResponseWriter, r *http.Request) {
	companyID, err := domain.MustCompanyID(r.Context())
	if err != nil {
		response.Error(w, http.StatusForbidden, "Tenant context is required", &response.ErrorDetail{
			Code: "TENANT_REQUIRED",
		})
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, domain.MaxCompanyLogoBytes+(1<<20))
	if err := r.ParseMultipartForm(domain.MaxCompanyLogoBytes + (1 << 20)); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded logo exceeds 2MB limit", &response.ErrorDetail{
				Code:   "FILE_TOO_LARGE",
				Fields: map[string]string{"logo": "max 2MB"},
			})
			return
		}
		response.Error(w, http.StatusBadRequest, "Invalid multipart form data", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return
	}

	file, _, err := openMultipartResumeFile(r, "logo", "file")
	if err != nil {
		response.Error(w, http.StatusBadRequest, "Logo file is required", &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"logo": "file is required"},
		})
		return
	}
	defer file.Close()

	limited := io.LimitReader(file, domain.MaxCompanyLogoBytes+1)
	fileBytes, err := io.ReadAll(limited)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "Failed to read uploaded logo", &response.ErrorDetail{
			Code: "INVALID_FILE_UPLOAD",
		})
		return
	}

	detectedType := http.DetectContentType(fileBytes)
	updated, err := h.companyUsecase.UploadCompanyLogo(r.Context(), companyID, domain.UploadCompanyLogoInput{
		FileBytes:   fileBytes,
		ContentType: detectedType,
	})
	if err != nil {
		h.handleError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Company logo uploaded successfully", updated)
}

func (h *CompanyHandler) DeleteLogo(w http.ResponseWriter, r *http.Request) {
	companyID, err := domain.MustCompanyID(r.Context())
	if err != nil {
		response.Error(w, http.StatusForbidden, "Tenant context is required", &response.ErrorDetail{
			Code: "TENANT_REQUIRED",
		})
		return
	}

	updated, err := h.companyUsecase.DeleteCompanyLogo(r.Context(), companyID)
	if err != nil {
		h.handleError(w, err)
		return
	}

	response.Success(w, http.StatusOK, "Company logo deleted successfully", updated)
}

func (h *CompanyHandler) handleError(w http.ResponseWriter, err error) {
	var valErr *domain.ValidationError
	switch {
	case errors.As(err, &valErr):
		response.Error(w, http.StatusBadRequest, valErr.Message, &response.ErrorDetail{
			Code:   "VALIDATION_ERROR",
			Fields: valErr.Fields,
		})
	case errors.Is(err, domain.ErrCompanyNotFound):
		response.Error(w, http.StatusNotFound, "Company not found", &response.ErrorDetail{
			Code: "COMPANY_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrFileEmpty):
		response.Error(w, http.StatusBadRequest, "Uploaded logo cannot be empty", &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"logo": "file cannot be empty"},
		})
	case errors.Is(err, domain.ErrFileTooLarge):
		response.Error(w, http.StatusRequestEntityTooLarge, "Uploaded logo exceeds 2MB limit", &response.ErrorDetail{
			Code:   "FILE_TOO_LARGE",
			Fields: map[string]string{"logo": "max 2MB"},
		})
	case errors.Is(err, domain.ErrUnsupportedFileType):
		response.Error(w, http.StatusBadRequest, "Unsupported logo image type (PNG or JPG only)", &response.ErrorDetail{
			Code:   "INVALID_FILE_UPLOAD",
			Fields: map[string]string{"logo": "must be PNG or JPG"},
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
