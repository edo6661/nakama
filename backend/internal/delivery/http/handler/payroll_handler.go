package handler

import (
	"errors"
	"net/http"

	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

type PayrollHandler struct {
	payrollUsecase domain.PayrollUsecase
}

func NewPayrollHandler(payrollUsecase domain.PayrollUsecase) *PayrollHandler {
	return &PayrollHandler{payrollUsecase: payrollUsecase}
}

type createPayrollPeriodRequest struct {
	PeriodMonth int `json:"period_month"`
	PeriodYear  int `json:"period_year"`
}

func (h *PayrollHandler) ListPeriods(w http.ResponseWriter, r *http.Request) {
	periods, err := h.payrollUsecase.ListPeriods(r.Context())
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Payroll periods fetched", periods)
}

func (h *PayrollHandler) CreatePeriod(w http.ResponseWriter, r *http.Request) {
	var req createPayrollPeriodRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}

	created, err := h.payrollUsecase.CreatePeriod(r.Context(), req.PeriodMonth, req.PeriodYear)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusCreated, "Payroll period created", created)
}

func (h *PayrollHandler) GetPeriodDetail(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	detail, err := h.payrollUsecase.GetPeriodDetail(r.Context(), id)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Payroll period detail fetched", detail)
}

func (h *PayrollHandler) DeleteDraftPeriod(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	if err := h.payrollUsecase.DeleteDraftPeriod(r.Context(), id); err != nil {
		if errors.Is(err, domain.ErrPayrollPeriodLocked) {
			response.Error(w, http.StatusConflict, "Only draft periods can be deleted", &response.ErrorDetail{
				Code: "PAYROLL_PERIOD_LOCKED",
			})
			return
		}
		h.handlePayrollError(w, err)
		return
	}
	response.SuccessMessage(w, http.StatusOK, "Payroll period deleted")
}

func (h *PayrollHandler) CalculatePeriod(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	detail, err := h.payrollUsecase.CalculatePeriod(r.Context(), id)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Payroll period calculated", detail)
}

func (h *PayrollHandler) ReviewPeriod(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	period, err := h.payrollUsecase.ReviewPeriod(r.Context(), id)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Payroll period marked as reviewed", period)
}

func (h *PayrollHandler) FinalizePeriod(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	period, err := h.payrollUsecase.FinalizePeriod(r.Context(), id)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Payroll period finalized and payslip PDFs published", period)
}

func (h *PayrollHandler) GetPayslipDownloadURL(w http.ResponseWriter, r *http.Request) {
	periodID, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}
	payslipID, ok := parseUUIDParam(w, r, "payslipId")
	if !ok {
		return
	}

	res, err := h.payrollUsecase.GetPayslipDownloadURL(r.Context(), periodID, payslipID)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "Payslip PDF download URL generated", res)
}

func (h *PayrollHandler) ListMyPayslips(w http.ResponseWriter, r *http.Request) {
	items, err := h.payrollUsecase.ListMyPayslips(r.Context())
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "My payslips fetched", items)
}

func (h *PayrollHandler) GetMyPayslipByID(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	item, err := h.payrollUsecase.GetMyPayslipByID(r.Context(), id)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "My payslip fetched", item)
}

func (h *PayrollHandler) GetMyPayslipDownloadURL(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUUIDParam(w, r, "id")
	if !ok {
		return
	}

	res, err := h.payrollUsecase.GetMyPayslipDownloadURL(r.Context(), id)
	if err != nil {
		h.handlePayrollError(w, err)
		return
	}
	response.Success(w, http.StatusOK, "My payslip PDF download URL generated", res)
}

func (h *PayrollHandler) handlePayrollError(w http.ResponseWriter, err error) {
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
	case errors.Is(err, domain.ErrCompanyAccessDenied):
		response.Error(w, http.StatusForbidden, err.Error(), &response.ErrorDetail{
			Code: "FORBIDDEN_ROLE",
		})
	case errors.Is(err, domain.ErrUserNotFound):
		response.Error(w, http.StatusNotFound, "User not found", &response.ErrorDetail{
			Code: "USER_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrEmployeeNotFound):
		response.Error(w, http.StatusNotFound, "Employee profile not found", &response.ErrorDetail{
			Code: "EMPLOYEE_NOT_FOUND",
		})
	case errors.Is(err, domain.ErrPayrollPeriodNotFound),
		errors.Is(err, domain.ErrPayslipNotFound),
		errors.Is(err, domain.ErrPayslipPDFNotFound):
		response.Error(w, http.StatusNotFound, err.Error(), &response.ErrorDetail{
			Code: "NOT_FOUND",
		})
	case errors.Is(err, domain.ErrPayrollPeriodAlreadyExists):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "PAYROLL_PERIOD_EXISTS",
		})
	case errors.Is(err, domain.ErrPayrollPeriodLocked):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "PAYROLL_PERIOD_LOCKED",
		})
	case errors.Is(err, domain.ErrPayrollInvalidTransition):
		response.Error(w, http.StatusConflict, err.Error(), &response.ErrorDetail{
			Code: "PAYROLL_INVALID_TRANSITION",
		})
	case errors.Is(err, domain.ErrInvalidPTKPStatus),
		errors.Is(err, domain.ErrInvalidPayrollInput),
		errors.Is(err, domain.ErrTERRateNotFound):
		response.Error(w, http.StatusBadRequest, err.Error(), &response.ErrorDetail{
			Code: "INVALID_PAYROLL_INPUT",
		})
	case errors.Is(err, domain.ErrStorageUnavailable):
		response.Error(w, http.StatusServiceUnavailable, "Object storage service is not configured", &response.ErrorDetail{
			Code: "STORAGE_UNAVAILABLE",
		})
	default:
		response.Error(w, http.StatusInternalServerError, "Internal server error", &response.ErrorDetail{
			Code: "INTERNAL_ERROR",
		})
	}
}
