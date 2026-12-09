package config

import (
	"fmt"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// typed app configuration
type Config struct {
	AppEnv             string
	AppPort            string
	AppTZ              string
	FrontendBaseURL    string
	CORSAllowedOrigins []string

	DBHost      string
	DBPort      string
	DBUser      string
	DBPassword  string
	DBName      string
	DBSSLMode   string
	DatabaseURL string

	JWTAccessSecret  string
	JWTRefreshSecret string
	JWTAccessTTL     time.Duration
	JWTRefreshTTL    time.Duration

	R2Endpoint        string
	R2PresignEndpoint string
	R2AccessKeyID     string
	R2SecretAccessKey string
	R2Bucket          string
	R2PublicURL       string

	AIEnabled            bool
	AIServiceURL         string
	AIServiceSecret      string
	AIRequestTimeout     time.Duration
	TrustedProxies       []string
	TrustedProxyPrefixes []netip.Prefix
	AIPublicRatePerMin   int
	AIPublicRatePerHour  int
	AICVRatePerHour      int
	AIUserRatePerMin     int
	AIStatusRatePerMin   int
	AIMaxInputChars      int
	AIMaxHistoryMessages int
	AIMaxOutputTokens    int
	AIDailyTokenBudget   int
	TurnstileSecret      string
}

func Load() (*Config, error) {
	// ignore missing .env so container env injection still works
	_ = godotenv.Load(".env")
	_ = godotenv.Load("../.env")

	accessTTL, err := time.ParseDuration(getEnv("JWT_ACCESS_TTL", "15m"))
	if err != nil || accessTTL <= 0 {
		return nil, fmt.Errorf("invalid JWT_ACCESS_TTL: must be a positive duration")
	}

	refreshTTL, err := time.ParseDuration(getEnv("JWT_REFRESH_TTL", "168h"))
	if err != nil || refreshTTL <= 0 {
		return nil, fmt.Errorf("invalid JWT_REFRESH_TTL: must be a positive duration")
	}

	dbHost := getEnv("DB_HOST", "localhost")
	dbPort := getEnv("DB_PORT", "5432")
	dbUser := getEnv("DB_USER", "nakama")
	dbPassword := getEnv("DB_PASSWORD", "nakama_secret")
	dbName := getEnv("DB_NAME", "nakama_hris")
	dbSSLMode := getEnv("DB_SSLMODE", "disable")
	appTZ := getEnv("APP_TZ", "Asia/Jakarta")

	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		u := &url.URL{
			Scheme: "postgres",
			User:   url.UserPassword(dbUser, dbPassword),
			Host:   fmt.Sprintf("%s:%s", dbHost, dbPort),
			Path:   "/" + dbName,
		}
		q := u.Query()
		q.Set("sslmode", dbSSLMode)
		q.Set("TimeZone", appTZ)
		u.RawQuery = q.Encode()
		databaseURL = u.String()
	}

	appEnv := getEnv("APP_ENV", "development")
	jwtAccessSecret := getEnv("JWT_ACCESS_SECRET", "replace-with-strong-access-secret")
	jwtRefreshSecret := getEnv("JWT_REFRESH_SECRET", "replace-with-strong-refresh-secret")
	r2AccessKey := getEnv("R2_ACCESS_KEY_ID", "minioadmin")
	r2SecretKey := getEnv("R2_SECRET_ACCESS_KEY", "minioadmin")

	if strings.EqualFold(appEnv, "production") {
		if jwtAccessSecret == "replace-with-strong-access-secret" || len(jwtAccessSecret) < 16 {
			return nil, fmt.Errorf("production JWT_ACCESS_SECRET must be set to a strong secret (>= 16 chars)")
		}
		if jwtRefreshSecret == "replace-with-strong-refresh-secret" || len(jwtRefreshSecret) < 16 {
			return nil, fmt.Errorf("production JWT_REFRESH_SECRET must be set to a strong secret (>= 16 chars)")
		}
		if jwtAccessSecret == jwtRefreshSecret {
			return nil, fmt.Errorf("production JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct")
		}
		if r2AccessKey == "minioadmin" || r2SecretKey == "minioadmin" {
			return nil, fmt.Errorf("production R2 credentials must not use default minioadmin values")
		}
	}

	aiEnabled, err := getEnvBool("AI_ENABLED", false)
	if err != nil {
		return nil, err
	}
	aiServiceURL := strings.TrimRight(getEnv("AI_SERVICE_URL", "http://localhost:8001"), "/")
	aiServiceSecret := getEnv("AI_SERVICE_SECRET", "")
	aiRequestTimeout, err := time.ParseDuration(getEnv("AI_REQUEST_TIMEOUT", "30s"))
	if err != nil || aiRequestTimeout <= 0 {
		return nil, fmt.Errorf("invalid AI_REQUEST_TIMEOUT: must be a positive duration")
	}

	if strings.EqualFold(appEnv, "production") && aiEnabled {
		if len(aiServiceSecret) < 16 {
			return nil, fmt.Errorf("production AI_SERVICE_SECRET must be set to a strong secret (>= 16 chars) when AI_ENABLED=true")
		}
	}

	trustedProxies := parseCSV(getEnv("TRUSTED_PROXIES", ""))
	trustedPrefixes, err := parseTrustedProxyPrefixes(trustedProxies)
	if err != nil {
		return nil, err
	}

	aiPublicRatePerMin, err := getEnvPositiveInt("AI_PUBLIC_RATE_PER_MIN", 10)
	if err != nil {
		return nil, err
	}
	aiPublicRatePerHour, err := getEnvPositiveInt("AI_PUBLIC_RATE_PER_HOUR", 60)
	if err != nil {
		return nil, err
	}
	aiCVRatePerHour, err := getEnvPositiveInt("AI_CV_RATE_PER_HOUR", 5)
	if err != nil {
		return nil, err
	}
	aiUserRatePerMin, err := getEnvPositiveInt("AI_USER_RATE_PER_MIN", 20)
	if err != nil {
		return nil, err
	}
	aiStatusRatePerMin, err := getEnvPositiveInt("AI_STATUS_RATE_PER_MIN", 60)
	if err != nil {
		return nil, err
	}
	aiMaxInputChars, err := getEnvPositiveInt("AI_MAX_INPUT_CHARS", 500)
	if err != nil {
		return nil, err
	}
	aiMaxHistoryMessages, err := getEnvNonNegativeInt("AI_MAX_HISTORY_MESSAGES", 6)
	if err != nil {
		return nil, err
	}
	aiMaxOutputTokens, err := getEnvPositiveInt("AI_MAX_OUTPUT_TOKENS", 1024)
	if err != nil {
		return nil, err
	}
	aiDailyTokenBudget, err := getEnvPositiveInt("AI_DAILY_TOKEN_BUDGET", 500000)
	if err != nil {
		return nil, err
	}

	return &Config{
		AppEnv:               appEnv,
		AppPort:              getEnv("APP_PORT", "8080"),
		AppTZ:                appTZ,
		FrontendBaseURL:      strings.TrimRight(getEnv("FRONTEND_BASE_URL", "http://localhost:5173"), "/"),
		CORSAllowedOrigins:   parseCSV(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000")),
		DBHost:               dbHost,
		DBPort:               dbPort,
		DBUser:               dbUser,
		DBPassword:           dbPassword,
		DBName:               dbName,
		DBSSLMode:            dbSSLMode,
		DatabaseURL:          databaseURL,
		JWTAccessSecret:      jwtAccessSecret,
		JWTRefreshSecret:     jwtRefreshSecret,
		JWTAccessTTL:         accessTTL,
		JWTRefreshTTL:        refreshTTL,
		R2Endpoint:           getEnv("R2_ENDPOINT", "http://localhost:9000"),
		R2PresignEndpoint:    getEnv("R2_PRESIGN_ENDPOINT", ""),
		R2AccessKeyID:        r2AccessKey,
		R2SecretAccessKey:    r2SecretKey,
		R2Bucket:             getEnv("R2_BUCKET", "nakama-hris"),
		R2PublicURL:          getEnv("R2_PUBLIC_URL", "http://localhost:9000/nakama-hris"),
		AIEnabled:            aiEnabled,
		AIServiceURL:         aiServiceURL,
		AIServiceSecret:      aiServiceSecret,
		AIRequestTimeout:     aiRequestTimeout,
		TrustedProxies:       trustedProxies,
		TrustedProxyPrefixes: trustedPrefixes,
		AIPublicRatePerMin:   aiPublicRatePerMin,
		AIPublicRatePerHour:  aiPublicRatePerHour,
		AICVRatePerHour:      aiCVRatePerHour,
		AIUserRatePerMin:     aiUserRatePerMin,
		AIStatusRatePerMin:   aiStatusRatePerMin,
		AIMaxInputChars:      aiMaxInputChars,
		AIMaxHistoryMessages: aiMaxHistoryMessages,
		AIMaxOutputTokens:    aiMaxOutputTokens,
		AIDailyTokenBudget:   aiDailyTokenBudget,
		TurnstileSecret:      getEnv("TURNSTILE_SECRET", ""),
	}, nil
}

func getEnv(key, fallback string) string {
	if val := strings.TrimSpace(os.Getenv(key)); val != "" {
		return val
	}
	return fallback
}

func getEnvBool(key string, fallback bool) (bool, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	parsed, err := strconv.ParseBool(raw)
	if err != nil {
		return false, fmt.Errorf("invalid %s: must be a boolean", key)
	}
	return parsed, nil
}

func getEnvPositiveInt(key string, fallback int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil || parsed <= 0 {
		return 0, fmt.Errorf("invalid %s: must be a positive integer", key)
	}
	return parsed, nil
}

func getEnvNonNegativeInt(key string, fallback int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback, nil
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil || parsed < 0 {
		return 0, fmt.Errorf("invalid %s: must be a non-negative integer", key)
	}
	return parsed, nil
}

func parseTrustedProxyPrefixes(entries []string) ([]netip.Prefix, error) {
	prefixes := make([]netip.Prefix, 0, len(entries))
	for _, entry := range entries {
		if strings.Contains(entry, "/") {
			p, err := netip.ParsePrefix(entry)
			if err != nil {
				return nil, fmt.Errorf("invalid TRUSTED_PROXIES CIDR %q: %w", entry, err)
			}
			prefixes = append(prefixes, netip.PrefixFrom(p.Addr().Unmap(), p.Bits()))
			continue
		}
		addr, err := netip.ParseAddr(entry)
		if err != nil {
			return nil, fmt.Errorf("invalid TRUSTED_PROXIES IP %q: %w", entry, err)
		}
		unmapped := addr.Unmap()
		prefixes = append(prefixes, netip.PrefixFrom(unmapped, unmapped.BitLen()))
	}
	return prefixes, nil
}

func parseCSV(raw string) []string {
	parts := strings.Split(raw, ",")
	result := make([]string, 0, len(parts))
	for _, p := range parts {
		trimmed := strings.TrimSpace(p)
		if trimmed != "" {
			result = append(result, trimmed)
		}
	}
	return result
}

