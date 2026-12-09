package http

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/nakama-hris/backend/internal/config"
	"github.com/nakama-hris/backend/internal/delivery/http/handler"
	"github.com/nakama-hris/backend/internal/delivery/http/middleware"
	"github.com/nakama-hris/backend/internal/delivery/http/response"
	"github.com/nakama-hris/backend/internal/domain"
)

func NewRouter(
	cfg *config.Config,
	healthHandler *handler.HealthHandler,
	authHandler *handler.AuthHandler,
	superAdminHandler *handler.SuperAdminHandler,
	companyHandler *handler.CompanyHandler,
	masterHandler *handler.MasterHandler,
	employeeHandler *handler.EmployeeHandler,
	employeeDocHandler *handler.EmployeeDocumentHandler,
	employeeContractHandler *handler.EmployeeContractHandler,
	employeeMovementHandler *handler.EmployeeMovementHandler,
	disciplinaryHandler *handler.DisciplinaryHandler,
	companyAssetHandler *handler.CompanyAssetHandler,
	onboardingHandler *handler.OnboardingHandler,
	attendanceHandler *handler.AttendanceHandler,
	cronHandler *handler.CronHandler,
	leaveHandler *handler.LeaveHandler,
	offboardingHandler *handler.OffboardingHandler,
	notificationHandler *handler.NotificationHandler,
	announcementHandler *handler.AnnouncementHandler,
	payrollHandler *handler.PayrollHandler,
	recruitmentHandler *handler.RecruitmentHandler,
	kpiHandler *handler.KPIHandler,
	dashboardHandler *handler.DashboardHandler,
	verifyHandler *handler.VerifyHandler,
	aiHandler *handler.AIHandler,
	publicVerifyLimiter *middleware.RateLimiter,
	aiStatusLimiter *middleware.RateLimiter,
	aiCVLimiter *middleware.RateLimiter,
	aiPublicMinLimiter *middleware.RateLimiter,
	aiPublicHourLimiter *middleware.RateLimiter,
	aiUserLimiter *middleware.RateLimiter,
	aiBudget *middleware.DailyTokenBudget,
	aiUsage *middleware.AIUsageTracker,
) http.Handler {
	r := chi.NewRouter()

	r.Use(chimiddleware.RequestID)
	// capture genuine tcp peer address before RealIP rewrites RemoteAddr from forwarding headers
	r.Use(middleware.CapturePeerIP())
	r.Use(chimiddleware.RealIP)
	r.Use(chimiddleware.Logger)
	r.Use(chimiddleware.Recoverer)

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Requested-With", "X-Turnstile-Token"},
		ExposedHeaders:   []string{"Link", "Content-Disposition", "Retry-After"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.NotFound(func(w http.ResponseWriter, r *http.Request) {
		response.Error(w, http.StatusNotFound, "Route not found", &response.ErrorDetail{
			Code: "ROUTE_NOT_FOUND",
		})
	})

	r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		response.Error(w, http.StatusMethodNotAllowed, "Method not allowed", &response.ErrorDetail{
			Code: "METHOD_NOT_ALLOWED",
		})
	})

	maxChatBodyBytes := int64((cfg.AIMaxHistoryMessages+1)*cfg.AIMaxInputChars*4 + 4096)
	ipRateKey := middleware.IPRateKey(cfg.TrustedProxyPrefixes)
	userRateKey := middleware.UserRateKey(cfg.TrustedProxyPrefixes)

	r.Route("/api/v1", func(r chi.Router) {
		r.Get("/health", healthHandler.Check)

		r.Route("/ai", func(r chi.Router) {
			r.With(aiStatusLimiter.Middleware(ipRateKey)).
				Get("/status", aiHandler.GetStatus)

			r.Group(func(r chi.Router) {
				r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
				r.Use(middleware.RequireSuperAdmin())
				r.Get("/admin/status", aiHandler.GetAdminStatus)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
				r.Use(middleware.RequireAdminOrSuperAdmin())
				r.Get("/usage", aiHandler.GetUsage)
			})
		})

		r.With(
			middleware.RequireAIEnabled(cfg.AIEnabled),
			aiPublicMinLimiter.MiddlewareWithHook(ipRateKey, func() { aiUsage.RecordRateLimited(middleware.AIFeatureChatbotPublic) }),
			aiPublicHourLimiter.MiddlewareWithHook(ipRateKey, func() { aiUsage.RecordRateLimited(middleware.AIFeatureChatbotPublic) }),
			aiBudget.RequireBudgetFor(middleware.AIFeatureChatbotPublic, aiUsage),
			middleware.LimitBody(maxChatBodyBytes),
		).Post("/public/chat", aiHandler.PublicChat)

		r.Group(func(r chi.Router) {
			r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
			r.Use(middleware.RequireAIEnabled(cfg.AIEnabled))
			r.Use(aiUserLimiter.MiddlewareWithHook(userRateKey, func() { aiUsage.RecordRateLimited(middleware.AIFeatureChatbotAuth) }))
			r.Use(aiBudget.RequireBudgetFor(middleware.AIFeatureChatbotAuth, aiUsage))
			r.Use(middleware.LimitBody(maxChatBodyBytes))
			r.Post("/chat", aiHandler.AuthChat)
		})

		r.Route("/public/careers", func(r chi.Router) {
			r.Get("/{companyCode}", recruitmentHandler.GetPublicCareers)
			r.Post("/{companyCode}/apply", recruitmentHandler.ApplyPublicJob)
			r.With(
				middleware.RequireAIEnabled(cfg.AIEnabled),
				aiCVLimiter.MiddlewareWithHook(ipRateKey, func() { aiUsage.RecordRateLimited(middleware.AIFeatureCVAutofill) }),
				aiBudget.RequireBudgetFor(middleware.AIFeatureCVAutofill, aiUsage),
				middleware.LimitBody(domain.MaxResumeBytes+(1<<20)),
			).Post("/{companyCode}/cv-parse", recruitmentHandler.ParsePublicCV)
		})

		r.With(publicVerifyLimiter.Middleware(ipRateKey)).
			Get("/public/verify/{code}", verifyHandler.VerifyDocument)

		r.Route("/auth", func(r chi.Router) {
			r.Post("/login", authHandler.Login)
			r.Post("/refresh", authHandler.Refresh)
			r.Post("/logout", authHandler.Logout)

			r.Group(func(r chi.Router) {
				r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
				r.Post("/switch-company", authHandler.SwitchCompany)
				r.Get("/me", authHandler.Me)
			})
		})

		r.Route("/superadmin", func(r chi.Router) {
			r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
			r.Use(middleware.RequireSuperAdmin())

			r.Get("/companies", superAdminHandler.ListCompanies)
			r.Post("/companies", superAdminHandler.CreateCompany)
			r.Get("/companies/{id}", superAdminHandler.GetCompanyByID)
			r.Put("/companies/{id}", superAdminHandler.UpdateCompany)
			r.Delete("/companies/{id}", superAdminHandler.DeleteCompany)
		})

		r.Group(func(r chi.Router) {
			r.Use(middleware.Authenticate(cfg.JWTAccessSecret))
			r.Use(middleware.RequireTenant())

			r.Route("/company", func(r chi.Router) {
				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee))
					r.Get("/profile", companyHandler.GetProfile)
				})

				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleAdmin))
					r.Put("/profile", companyHandler.UpdateProfile)
					r.Post("/logo", companyHandler.UploadLogo)
					r.Delete("/logo", companyHandler.DeleteLogo)
				})
			})

			r.Route("/master", func(r chi.Router) {
				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee))
					r.Get("/branches", masterHandler.ListBranches)
					r.Get("/departments", masterHandler.ListDepartments)
					r.Get("/positions", masterHandler.ListPositions)
					r.Get("/shifts", masterHandler.ListShifts)
					r.Get("/holidays", masterHandler.ListHolidays)
					r.Get("/leave-types", masterHandler.ListLeaveTypes)
				})

				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleAdmin))
					r.Post("/branches", masterHandler.CreateBranch)
					r.Put("/branches/{id}", masterHandler.UpdateBranch)
					r.Delete("/branches/{id}", masterHandler.DeleteBranch)

					r.Post("/departments", masterHandler.CreateDepartment)
					r.Put("/departments/{id}", masterHandler.UpdateDepartment)
					r.Delete("/departments/{id}", masterHandler.DeleteDepartment)

					r.Post("/positions", masterHandler.CreatePosition)
					r.Put("/positions/{id}", masterHandler.UpdatePosition)
					r.Delete("/positions/{id}", masterHandler.DeletePosition)

					r.Post("/shifts", masterHandler.CreateShift)
					r.Put("/shifts/{id}", masterHandler.UpdateShift)
					r.Delete("/shifts/{id}", masterHandler.DeleteShift)

					r.Post("/holidays", masterHandler.CreateHoliday)
					r.Put("/holidays/{id}", masterHandler.UpdateHoliday)
					r.Delete("/holidays/{id}", masterHandler.DeleteHoliday)

					r.Post("/leave-types", masterHandler.CreateLeaveType)
					r.Put("/leave-types/{id}", masterHandler.UpdateLeaveType)
					r.Delete("/leave-types/{id}", masterHandler.DeleteLeaveType)
				})
			})

			r.Route("/admin", func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleAdmin))
				r.Get("/users", masterHandler.ListCompanyUsers)
				r.Post("/users", masterHandler.AssignUserRole)
				r.Put("/users/{userId}/role", masterHandler.UpdateUserRole)
				r.Delete("/users/{userId}", masterHandler.RemoveUserFromCompany)
				r.Get("/audit-logs", masterHandler.ListAuditLogs)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee))
				r.Get("/employees/me", employeeHandler.GetMyProfile)
				r.Post("/employees/me/face-enrollment", employeeHandler.EnrollMyFace)
				r.Delete("/employees/me/face-enrollment", employeeHandler.ClearMyFace)
				r.Get("/employees/me/documents", employeeDocHandler.ListMyDocuments)
				r.Post("/employees/me/documents", employeeDocHandler.UploadMyDocument)
				r.Delete("/employees/me/documents/{docId}", employeeDocHandler.DeleteMyDocument)
				r.Get("/employees/me/contracts", employeeContractHandler.ListMyContracts)
				r.Get("/employees/me/movements", employeeMovementHandler.ListMyMovements)
				r.Get("/employees/me/disciplinary", disciplinaryHandler.ListMyDisciplinary)
				r.Get("/employees/me/assets", companyAssetHandler.ListMyAssets)
				r.Get("/employees/me/onboarding-tasks", onboardingHandler.ListMyTasks)
				r.Patch("/employees/me/onboarding-tasks/{taskId}", onboardingHandler.ToggleMyTask)
				r.Get("/employees/direct-reports", employeeHandler.ListDirectReports)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleAdmin, domain.RoleEmployee))
				r.Get("/employees/{id}/documents", employeeDocHandler.ListEmployeeDocuments)
				r.Post("/employees/{id}/documents", employeeDocHandler.UploadEmployeeDocument)
				r.Delete("/employees/{id}/documents/{docId}", employeeDocHandler.DeleteEmployeeDocument)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleAdmin))
				r.Get("/employees", employeeHandler.ListEmployees)
				r.Get("/employees/{id}", employeeHandler.GetEmployeeByID)
				r.Get("/employees/{id}/onboarding-tasks", onboardingHandler.ListEmployeeTasks)
				r.Get("/employees/{id}/assets", companyAssetHandler.ListEmployeeAssets)
			})

			r.Route("/assets", func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleAdmin))
				r.Get("/", companyAssetHandler.ListAssets)
				r.Post("/", companyAssetHandler.CreateAsset)
				r.Put("/{id}", companyAssetHandler.UpdateAsset)
				r.Delete("/{id}", companyAssetHandler.DeleteAsset)
				r.Post("/{id}/assign", companyAssetHandler.AssignAsset)
				r.Post("/{id}/return", companyAssetHandler.ReturnAsset)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC))
				r.Post("/employees", employeeHandler.CreateEmployee)
				r.Put("/employees/{id}", employeeHandler.UpdateEmployee)
				r.Delete("/employees/{id}", employeeHandler.DeleteEmployee)
				r.Put("/employees/{id}/bank-tax", employeeHandler.UpsertBankTax)
				r.Post("/employees/{id}/face-enrollment", employeeHandler.EnrollEmployeeFace)
				r.Delete("/employees/{id}/face-enrollment", employeeHandler.ClearEmployeeFace)
				r.Post("/employees/{id}/onboarding-tasks", onboardingHandler.CreateEmployeeTask)
				r.Patch("/employees/{id}/onboarding-tasks/{taskId}", onboardingHandler.ToggleEmployeeTask)
				r.Delete("/employees/{id}/onboarding-tasks/{taskId}", onboardingHandler.DeleteEmployeeTask)
				r.Get("/employees/{id}/contracts", employeeContractHandler.ListEmployeeContracts)
				r.Post("/employees/{id}/contracts", employeeContractHandler.CreateEmployeeContract)
				r.Put("/employees/{id}/contracts/{contractId}", employeeContractHandler.UpdateEmployeeContract)
				r.Delete("/employees/{id}/contracts/{contractId}", employeeContractHandler.DeleteEmployeeContract)
				r.Post("/employees/{id}/contracts/{contractId}/document", employeeContractHandler.UploadContractDocument)
				r.Delete("/employees/{id}/contracts/{contractId}/document", employeeContractHandler.DeleteContractDocument)
				r.Get("/contracts/expiring", employeeContractHandler.ListExpiringContracts)
				r.Get("/employees/{id}/movements", employeeMovementHandler.ListEmployeeMovements)
				r.Post("/employees/{id}/movements", employeeMovementHandler.CreateEmployeeMovement)
				r.Put("/employees/{id}/movements/{movementId}", employeeMovementHandler.UpdateEmployeeMovement)
				r.Delete("/employees/{id}/movements/{movementId}", employeeMovementHandler.DeleteEmployeeMovement)
				r.Post("/employees/{id}/movements/{movementId}/document", employeeMovementHandler.UploadMovementDocument)
				r.Delete("/employees/{id}/movements/{movementId}/document", employeeMovementHandler.DeleteMovementDocument)
				r.Get("/employees/{id}/disciplinary", disciplinaryHandler.ListEmployeeDisciplinary)
				r.Post("/employees/{id}/disciplinary", disciplinaryHandler.CreateDisciplinary)
				r.Put("/employees/{id}/disciplinary/{recordId}", disciplinaryHandler.UpdateDisciplinary)
				r.Delete("/employees/{id}/disciplinary/{recordId}", disciplinaryHandler.DeleteDisciplinary)
				r.Post("/employees/{id}/disciplinary/{recordId}/document", disciplinaryHandler.UploadDisciplinaryDocument)
				r.Delete("/employees/{id}/disciplinary/{recordId}/document", disciplinaryHandler.DeleteDisciplinaryDocument)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.ForbidAdminOnPayroll())
				r.Use(middleware.RequireRoles(domain.RoleHC))
				r.Get("/employees/{id}/salary", employeeHandler.GetSalary)
				r.Put("/employees/{id}/salary", employeeHandler.UpsertSalary)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleEmployee))
				r.Post("/attendance/clock-in", attendanceHandler.ClockIn)
				r.Post("/attendance/clock-out", attendanceHandler.ClockOut)
				r.Get("/attendance/today", attendanceHandler.GetToday)
				r.Get("/attendance/my-history", attendanceHandler.ListMyHistory)
				r.Get("/attendance", attendanceHandler.ListAttendances)
				r.Post("/attendance/corrections", attendanceHandler.CreateCorrection)
				r.Get("/attendance/corrections", attendanceHandler.ListCorrections)
				r.Patch("/attendance/corrections/{id}/review", attendanceHandler.ReviewCorrection)
				r.Get("/attendance/schedules", attendanceHandler.ListSchedules)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC))
				r.Put("/attendance/schedules", attendanceHandler.UpsertSchedules)
				r.Post("/attendance/cron/run-alpha", cronHandler.RunAlpha)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleAdmin))
				r.Get("/attendance/cron/logs", cronHandler.ListLogs)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleEmployee))
				r.Get("/leaves/balances/me", leaveHandler.GetMyBalances)
				r.Get("/leaves/calculate-days", leaveHandler.CalculateDays)
				r.Post("/leaves/requests", leaveHandler.SubmitLeave)
				r.Get("/leaves/requests/me", leaveHandler.ListMyLeaves)
				r.Get("/leaves/requests/{id}/attachment-url", leaveHandler.GetAttachmentURL)
				r.Delete("/leaves/requests/{id}", leaveHandler.CancelLeave)
				r.Get("/leaves/approvals", leaveHandler.ListApprovals)
				r.Patch("/leaves/requests/{id}/review", leaveHandler.ReviewLeave)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC))
				r.Post("/leaves/balances/allocate", leaveHandler.AllocateBalances)
			})

			r.Route("/offboarding", func(r chi.Router) {
				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee))
					r.Post("/requests", offboardingHandler.SubmitRequest)
					r.Get("/requests/me", offboardingHandler.ListMyRequests)
					r.Post("/requests/{id}/cancel", offboardingHandler.CancelRequest)
				})

				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleEmployee))
					r.Get("/requests", offboardingHandler.ListRequests)
					r.Patch("/requests/{id}/review", offboardingHandler.ReviewRequest)
				})

				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleHC))
					r.Patch("/requests/{id}/clearance", offboardingHandler.UpdateClearance)
					r.Post("/requests/{id}/complete", offboardingHandler.CompleteRequest)
				})
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee))
				r.Get("/notifications", notificationHandler.ListMyNotifications)
				r.Get("/notifications/stream", notificationHandler.Stream)
				r.Patch("/notifications/{id}/read", notificationHandler.MarkRead)
				r.Patch("/notifications/read-all", notificationHandler.MarkAllRead)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee))
				r.Get("/announcements", announcementHandler.List)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC))
				r.Post("/announcements", announcementHandler.Create)
				r.Put("/announcements/{id}", announcementHandler.Update)
				r.Delete("/announcements/{id}", announcementHandler.Delete)
			})

			r.Route("/payroll", func(r chi.Router) {
				// company admins are strictly forbidden from any payroll or payslip endpoints
				r.Use(middleware.ForbidAdminOnPayroll())

				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleHC))
					r.Get("/periods", payrollHandler.ListPeriods)
					r.Post("/periods", payrollHandler.CreatePeriod)
					r.Get("/periods/{id}", payrollHandler.GetPeriodDetail)
					r.Delete("/periods/{id}", payrollHandler.DeleteDraftPeriod)
					r.Post("/periods/{id}/calculate", payrollHandler.CalculatePeriod)
					r.Post("/periods/{id}/review", payrollHandler.ReviewPeriod)
					r.Post("/periods/{id}/finalize", payrollHandler.FinalizePeriod)
					r.Get("/periods/{id}/payslips/{payslipId}/pdf-url", payrollHandler.GetPayslipDownloadURL)
				})

				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleEmployee))
					r.Get("/my-payslips", payrollHandler.ListMyPayslips)
					r.Get("/my-payslips/{id}", payrollHandler.GetMyPayslipByID)
					r.Get("/my-payslips/{id}/pdf-url", payrollHandler.GetMyPayslipDownloadURL)
				})
			})

			r.Route("/recruitment", func(r chi.Router) {
				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleEmployee))
					r.Get("/manpower-requests", recruitmentHandler.ListManpowerRequests)
					r.Post("/manpower-requests", recruitmentHandler.CreateManpowerRequest)
					r.Patch("/manpower-requests/{id}/review", recruitmentHandler.ReviewManpowerRequest)
				})

				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleHC))
					r.Patch("/manpower-requests/{id}/publish", recruitmentHandler.PublishManpowerRequest)
					r.Get("/applicants", recruitmentHandler.ListApplicants)
					r.Get("/applicants/{id}/resume-url", recruitmentHandler.GetApplicantResumeURL)
					r.Get("/applicants/{id}/offering-letter-url", recruitmentHandler.GetApplicantOfferingLetterURL)
					r.Patch("/applicants/{id}/stage", recruitmentHandler.UpdateApplicantStage)
					r.Post("/applicants/{id}/offering-letter", recruitmentHandler.GenerateOfferingLetter)
					r.Post("/applicants/{id}/convert", recruitmentHandler.ConvertToEmployee)
				})
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleEmployee))
				r.Get("/kpis/me", kpiHandler.GetMyKPIs)
				r.Patch("/kpis/{id}/actual", kpiHandler.UpdateKPIActual)
				r.Get("/kpis/team", kpiHandler.GetTeamKPIs)
				r.Get("/kpis/team/pending-reviews", kpiHandler.GetPendingTeamKPIReviews)
				r.Post("/kpis", kpiHandler.CreateKPI)
				r.Put("/kpis/{id}", kpiHandler.UpdateKPI)
				r.Patch("/kpis/{id}/review", kpiHandler.ReviewKPI)
				r.Delete("/kpis/{id}", kpiHandler.DeleteKPI)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleAdmin, domain.RoleHC, domain.RoleEmployee))
				r.Get("/dashboard/summary", dashboardHandler.GetSummary)
			})

			r.Group(func(r chi.Router) {
				r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleEmployee))
				r.Get("/dashboard/sidebar-counts", dashboardHandler.GetSidebarCounts)
			})

			r.Route("/reports", func(r chi.Router) {
				r.Group(func(r chi.Router) {
					r.Use(middleware.RequireRoles(domain.RoleHC, domain.RoleAdmin))
					r.Get("/attendance/export", dashboardHandler.ExportAttendanceReport)
				})

				r.Group(func(r chi.Router) {
					// company admins are strictly blocked from payroll report exports
					r.Use(middleware.ForbidAdminOnPayroll())
					r.Use(middleware.RequireRoles(domain.RoleHC))
					r.Get("/payroll/export", dashboardHandler.ExportPayrollReport)
				})
			})
		})
	})

	return r
}
