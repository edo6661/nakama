package config

import "testing"

func TestLoad_ProductionRejectsDefaultSecrets(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("JWT_ACCESS_SECRET", "replace-with-strong-access-secret")
	t.Setenv("JWT_REFRESH_SECRET", "strong-refresh-secret-value-123456")
	t.Setenv("R2_ACCESS_KEY_ID", "prod-key")
	t.Setenv("R2_SECRET_ACCESS_KEY", "prod-secret")

	if _, err := Load(); err == nil {
		t.Fatalf("expected production Load() to reject default JWT_ACCESS_SECRET")
	}

	t.Setenv("JWT_ACCESS_SECRET", "same-strong-secret-value-123456")
	t.Setenv("JWT_REFRESH_SECRET", "same-strong-secret-value-123456")
	if _, err := Load(); err == nil {
		t.Fatalf("expected production Load() to reject identical access and refresh secrets")
	}

	t.Setenv("JWT_ACCESS_SECRET", "prod-access-secret-value-123456")
	t.Setenv("JWT_REFRESH_SECRET", "prod-refresh-secret-value-654321")
	t.Setenv("R2_ACCESS_KEY_ID", "minioadmin")
	if _, err := Load(); err == nil {
		t.Fatalf("expected production Load() to reject default minioadmin R2 credentials")
	}

	t.Setenv("R2_ACCESS_KEY_ID", "prod-r2-access-key")
	t.Setenv("R2_SECRET_ACCESS_KEY", "prod-r2-secret-key")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected valid production config to load, got %v", err)
	}
	if cfg.AppEnv != "production" {
		t.Fatalf("expected AppEnv=production, got %s", cfg.AppEnv)
	}
}
