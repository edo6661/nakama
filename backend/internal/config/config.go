package config

import (
	"fmt"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// typed app configuration
type Config struct {
	AppEnv             string
	AppPort            string
	AppTZ              string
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

	return &Config{
		AppEnv:             appEnv,
		AppPort:            getEnv("APP_PORT", "8080"),
		AppTZ:              appTZ,
		CORSAllowedOrigins: parseCSV(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000")),
		DBHost:             dbHost,
		DBPort:             dbPort,
		DBUser:             dbUser,
		DBPassword:         dbPassword,
		DBName:             dbName,
		DBSSLMode:          dbSSLMode,
		DatabaseURL:        databaseURL,
		JWTAccessSecret:    jwtAccessSecret,
		JWTRefreshSecret:   jwtRefreshSecret,
		JWTAccessTTL:       accessTTL,
		JWTRefreshTTL:      refreshTTL,
		R2Endpoint:         getEnv("R2_ENDPOINT", "http://localhost:9000"),
		R2PresignEndpoint:  getEnv("R2_PRESIGN_ENDPOINT", ""),
		R2AccessKeyID:      r2AccessKey,
		R2SecretAccessKey:  r2SecretKey,
		R2Bucket:           getEnv("R2_BUCKET", "nakama-hris"),
		R2PublicURL:        getEnv("R2_PUBLIC_URL", "http://localhost:9000/nakama-hris"),
	}, nil
}

func getEnv(key, fallback string) string {
	if val := strings.TrimSpace(os.Getenv(key)); val != "" {
		return val
	}
	return fallback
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

