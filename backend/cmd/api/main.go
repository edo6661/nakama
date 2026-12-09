package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/nakama-hris/backend/internal/config"
	httpdelivery "github.com/nakama-hris/backend/internal/delivery/http"
	"github.com/nakama-hris/backend/internal/delivery/http/handler"
	"github.com/nakama-hris/backend/internal/delivery/http/middleware"
	"github.com/nakama-hris/backend/internal/domain"
	airepo "github.com/nakama-hris/backend/internal/repository/ai"
	"github.com/nakama-hris/backend/internal/repository/postgres"
	"github.com/nakama-hris/backend/internal/repository/storage"
	"github.com/nakama-hris/backend/internal/usecase"
	"github.com/robfig/cron/v3"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("failed to load configuration: %v", err)
	}

	// force wib timezone so attendance, leave, and cron schedules stay consistent
	loc, err := time.LoadLocation(cfg.AppTZ)
	if err != nil {
		log.Fatalf("failed to load timezone %q: %v", cfg.AppTZ, err)
	}
	time.Local = loc

	jakartaLoc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		log.Fatalf("failed to load Asia/Jakarta timezone: %v", err)
	}

	initCtx, initCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer initCancel()

	pool, err := postgres.NewPool(initCtx, cfg.DatabaseURL, cfg.AppTZ)
	if err != nil {
		log.Fatalf("failed to connect to PostgreSQL: %v", err)
	}
	defer pool.Close()

	authRepo := postgres.NewAuthRepository(pool)
	authUsecase := usecase.NewAuthUsecase(
		authRepo,
		cfg.JWTAccessSecret,
		cfg.JWTRefreshSecret,
		cfg.JWTAccessTTL,
		cfg.JWTRefreshTTL,
	)

	var storageService domain.StorageService
	r2Storage, err := storage.NewR2Storage(initCtx, storage.R2Config{
		Endpoint:        cfg.R2Endpoint,
		PresignEndpoint: cfg.R2PresignEndpoint,
		AccessKeyID:     cfg.R2AccessKeyID,
		SecretAccessKey: cfg.R2SecretAccessKey,
		Bucket:          cfg.R2Bucket,
		PublicURL:       cfg.R2PublicURL,
	})
	if err != nil {
		// fail fast in production; warn in local dev so minimal startup still works
		if cfg.AppEnv == "production" {
			log.Fatalf("failed to initialize R2 object storage: %v", err)
		}
		log.Printf("warning: R2 object storage disabled: %v", err)
	} else {
		storageService = r2Storage
	}

	auditRepo := postgres.NewAuditRepository(pool)
	var auditService domain.AuditService = usecase.NewAuditUsecase(auditRepo)

	companyRepo := postgres.NewCompanyRepository(pool)
	companyUsecase := usecase.NewCompanyUsecase(companyRepo, storageService, auditService)

	masterRepo := postgres.NewMasterRepository(pool)
	masterUsecase := usecase.NewMasterUsecase(masterRepo, auditRepo, auditService)

	employeeRepo := postgres.NewEmployeeRepository(pool)
	employeeUsecase := usecase.NewEmployeeUsecase(employeeRepo, storageService, auditService)
	employeeDocRepo := postgres.NewEmployeeDocumentRepository(pool)
	employeeDocUsecase := usecase.NewEmployeeDocumentUsecase(employeeDocRepo, employeeRepo, storageService, auditService)
	employeeContractRepo := postgres.NewEmployeeContractRepository(pool)
	employeeContractUsecase := usecase.NewEmployeeContractUsecase(employeeContractRepo, employeeRepo, storageService, auditService)
	employeeMovementRepo := postgres.NewEmployeeMovementRepository(pool)
	employeeMovementUsecase := usecase.NewEmployeeMovementUsecase(employeeMovementRepo, employeeRepo, storageService, auditService)
	companyAssetRepo := postgres.NewCompanyAssetRepository(pool)
	companyAssetUsecase := usecase.NewCompanyAssetUsecase(companyAssetRepo, employeeRepo, auditService)
	onboardingRepo := postgres.NewOnboardingRepository(pool)
	onboardingUsecase := usecase.NewOnboardingUsecase(onboardingRepo, employeeRepo, auditService)

	notificationRepo := postgres.NewNotificationRepository(pool)
	notificationUsecase := usecase.NewNotificationUsecase(notificationRepo)

	disciplinaryRepo := postgres.NewDisciplinaryRepository(pool)
	disciplinaryUsecase := usecase.NewDisciplinaryUsecase(disciplinaryRepo, employeeRepo, storageService, auditService, notificationUsecase)

	announcementRepo := postgres.NewAnnouncementRepository(pool)
	announcementUsecase := usecase.NewAnnouncementUsecase(announcementRepo, auditService, notificationUsecase)

	attendanceRepo := postgres.NewAttendanceRepository(pool)
	attendanceUsecase := usecase.NewAttendanceUsecase(attendanceRepo, employeeRepo, storageService, auditService, notificationUsecase)

	cronRepo := postgres.NewCronRepository(pool)
	cronUsecase := usecase.NewCronUsecase(cronRepo)

	leaveRepo := postgres.NewLeaveRepository(pool)
	leaveUsecase := usecase.NewLeaveUsecase(leaveRepo, employeeRepo, storageService, auditService, notificationUsecase)

	offboardingRepo := postgres.NewOffboardingRepository(pool)
	offboardingUsecase := usecase.NewOffboardingUsecase(offboardingRepo, employeeRepo, auditService, notificationUsecase)

	payrollRepo := postgres.NewPayrollRepository(pool)
	payslipPDFGen := usecase.NewPayslipPDFGenerator(cfg.FrontendBaseURL)
	payrollUsecase := usecase.NewPayrollUsecase(payrollRepo, employeeRepo, storageService, auditService, notificationUsecase, payslipPDFGen)

	recruitmentRepo := postgres.NewRecruitmentRepository(pool)
	offeringPDFGen := usecase.NewOfferingPDFGenerator(cfg.FrontendBaseURL)
	aiClient := airepo.NewClient(cfg.AIServiceURL, cfg.AIServiceSecret, cfg.AIRequestTimeout)
	recruitmentUsecase := usecase.NewRecruitmentUsecase(recruitmentRepo, employeeRepo, companyRepo, storageService, auditService, notificationUsecase, offeringPDFGen, aiClient)

	kpiRepo := postgres.NewKPIRepository(pool)
	kpiUsecase := usecase.NewKPIUsecase(kpiRepo, employeeRepo, auditService, notificationUsecase)

	dashboardRepo := postgres.NewDashboardRepository(pool)
	dashboardUsecase := usecase.NewDashboardUsecase(dashboardRepo)
	reportExportUsecase := usecase.NewReportExportUsecase(dashboardRepo)

	verifyRepo := postgres.NewVerificationRepository(pool)
	verifyUsecase := usecase.NewVerificationUsecase(verifyRepo)

	healthHandler := handler.NewHealthHandler(pool, cfg.AppTZ)
	authHandler := handler.NewAuthHandler(authUsecase)
	superAdminHandler := handler.NewSuperAdminHandler(companyUsecase)
	companyHandler := handler.NewCompanyHandler(companyUsecase)
	masterHandler := handler.NewMasterHandler(masterUsecase)
	employeeHandler := handler.NewEmployeeHandler(employeeUsecase)
	employeeDocHandler := handler.NewEmployeeDocumentHandler(employeeDocUsecase)
	employeeContractHandler := handler.NewEmployeeContractHandler(employeeContractUsecase)
	employeeMovementHandler := handler.NewEmployeeMovementHandler(employeeMovementUsecase)
	disciplinaryHandler := handler.NewDisciplinaryHandler(disciplinaryUsecase)
	companyAssetHandler := handler.NewCompanyAssetHandler(companyAssetUsecase)
	onboardingHandler := handler.NewOnboardingHandler(onboardingUsecase)
	attendanceHandler := handler.NewAttendanceHandler(attendanceUsecase)
	cronHandler := handler.NewCronHandler(cronUsecase)
	leaveHandler := handler.NewLeaveHandler(leaveUsecase)
	offboardingHandler := handler.NewOffboardingHandler(offboardingUsecase)
	notificationHandler := handler.NewNotificationHandler(notificationUsecase)
	announcementHandler := handler.NewAnnouncementHandler(announcementUsecase)
	payrollHandler := handler.NewPayrollHandler(payrollUsecase)
	bgCtx, bgCancel := context.WithCancel(context.Background())
	defer bgCancel()

	aiBudget := middleware.NewDailyTokenBudget(cfg.AIDailyTokenBudget)
	aiUsage := middleware.NewAIUsageTracker(aiBudget)
	recruitmentHandler := handler.NewRecruitmentHandler(recruitmentUsecase, aiBudget, aiUsage, cfg.AIRequestTimeout)
	kpiHandler := handler.NewKPIHandler(kpiUsecase)
	dashboardHandler := handler.NewDashboardHandler(dashboardUsecase, reportExportUsecase)
	verifyHandler := handler.NewVerifyHandler(verifyUsecase)

	publicVerifyLimiter := middleware.NewRateLimiter(30, time.Minute, 10*time.Minute)
	publicVerifyLimiter.StartCleanup(bgCtx, time.Minute)
	aiStatusLimiter := middleware.NewRateLimiter(cfg.AIStatusRatePerMin, time.Minute, 10*time.Minute)
	aiStatusLimiter.StartCleanup(bgCtx, time.Minute)
	aiCVLimiter := middleware.NewRateLimiter(cfg.AICVRatePerHour, time.Hour, 2*time.Hour)
	aiCVLimiter.StartCleanup(bgCtx, 5*time.Minute)
	aiPublicMinLimiter := middleware.NewRateLimiter(cfg.AIPublicRatePerMin, time.Minute, 10*time.Minute)
	aiPublicMinLimiter.StartCleanup(bgCtx, time.Minute)
	aiPublicHourLimiter := middleware.NewRateLimiter(cfg.AIPublicRatePerHour, time.Hour, 2*time.Hour)
	aiPublicHourLimiter.StartCleanup(bgCtx, 5*time.Minute)
	aiUserLimiter := middleware.NewRateLimiter(cfg.AIUserRatePerMin, time.Minute, 10*time.Minute)
	aiUserLimiter.StartCleanup(bgCtx, time.Minute)
	aiHandler := handler.NewAIHandler(cfg, aiClient, aiBudget, aiUsage, auditService)

	router := httpdelivery.NewRouter(
		cfg,
		healthHandler,
		authHandler,
		superAdminHandler,
		companyHandler,
		masterHandler,
		employeeHandler,
		employeeDocHandler,
		employeeContractHandler,
		employeeMovementHandler,
		disciplinaryHandler,
		companyAssetHandler,
		onboardingHandler,
		attendanceHandler,
		cronHandler,
		leaveHandler,
		offboardingHandler,
		notificationHandler,
		announcementHandler,
		payrollHandler,
		recruitmentHandler,
		kpiHandler,
		dashboardHandler,
		verifyHandler,
		aiHandler,
		publicVerifyLimiter,
		aiStatusLimiter,
		aiCVLimiter,
		aiPublicMinLimiter,
		aiPublicHourLimiter,
		aiUserLimiter,
		aiBudget,
		aiUsage,
	)

	scheduler := cron.New(cron.WithLocation(jakartaLoc), cron.WithSeconds())
	if _, err := scheduler.AddFunc("0 59 23 * * *", func() {
		nowWIB := time.Now().In(jakartaLoc)
		log.Printf("starting daily auto-alpha cron for %s WIB", nowWIB.Format("2006-01-02"))
		if err := cronUsecase.RunDailyAlphaGlobal(context.Background(), nowWIB); err != nil {
			log.Printf("daily auto-alpha cron finished with errors: %v", err)
			return
		}
		log.Printf("daily auto-alpha cron completed successfully for %s WIB", nowWIB.Format("2006-01-02"))
	}); err != nil {
		log.Fatalf("failed to register daily auto-alpha cron: %v", err)
	}
	scheduler.Start()
	defer scheduler.Stop()

	srv := &http.Server{
		Addr:              ":" + cfg.AppPort,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Printf("Nakama HRIS API listening on :%s (env=%s, tz=%s)", cfg.AppPort, cfg.AppEnv, cfg.AppTZ)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	sigCtx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	select {
	case err := <-errCh:
		log.Fatalf("http server error: %v", err)
	case <-sigCtx.Done():
		log.Println("shutting down Nakama HRIS API...")
	}

	// stop cron workers before draining in-flight http requests (defer Stop is sync.Once-safe)
	cronStopCtx := scheduler.Stop()
	select {
	case <-cronStopCtx.Done():
	case <-time.After(5 * time.Second):
		log.Println("warning: cron scheduler stop timed out")
	}

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("http server graceful shutdown error: %v", err)
	}
}
