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
	if err != nil {
		return nil, fmt.Errorf("invalid JWT_ACCESS_TTL: %w", err)
	}

	refreshTTL, err := time.ParseDuration(getEnv("JWT_REFRESH_TTL", "168h"))
	if err != nil {
		return nil, fmt.Errorf("invalid JWT_REFRESH_TTL: %w", err)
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

	return &Config{
		AppEnv:             getEnv("APP_ENV", "development"),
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
		JWTAccessSecret:    getEnv("JWT_ACCESS_SECRET", "replace-with-strong-access-secret"),
		JWTRefreshSecret:   getEnv("JWT_REFRESH_SECRET", "replace-with-strong-refresh-secret"),
		JWTAccessTTL:       accessTTL,
		JWTRefreshTTL:      refreshTTL,
		R2Endpoint:         getEnv("R2_ENDPOINT", "http://localhost:9000"),
		R2AccessKeyID:      getEnv("R2_ACCESS_KEY_ID", "minioadmin"),
		R2SecretAccessKey:  getEnv("R2_SECRET_ACCESS_KEY", "minioadmin"),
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

