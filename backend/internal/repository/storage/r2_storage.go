package storage

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/smithy-go"
	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

const defaultPresignTTL = 15 * time.Minute

type R2Config struct {
	Endpoint        string
	PresignEndpoint string
	AccessKeyID     string
	SecretAccessKey string
	Bucket          string
	PublicURL       string
}

type R2Storage struct {
	client    *s3.Client
	presigner *s3.PresignClient
	bucket    string
	publicURL string
}

var _ domain.StorageService = (*R2Storage)(nil)

func NewR2Storage(ctx context.Context, cfg R2Config) (*R2Storage, error) {
	endpoint := strings.TrimRight(strings.TrimSpace(cfg.Endpoint), "/")
	accessKey := strings.TrimSpace(cfg.AccessKeyID)
	secretKey := strings.TrimSpace(cfg.SecretAccessKey)
	bucket := strings.TrimSpace(cfg.Bucket)

	if endpoint == "" || accessKey == "" || secretKey == "" || bucket == "" {
		return nil, errors.New("r2 storage configuration is incomplete (endpoint, credentials, and bucket are required)")
	}

	// cloudflare r2 requires region "auto" for s3 signature v4 compatibility
	awsCfg, err := awsconfig.LoadDefaultConfig(
		ctx,
		awsconfig.WithRegion("auto"),
		awsconfig.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(accessKey, secretKey, "")),
	)
	if err != nil {
		return nil, fmt.Errorf("load aws config for r2: %w", err)
	}

	client := newS3Client(awsCfg, endpoint)
	presignEndpoint := resolvePresignEndpoint(endpoint, cfg.PresignEndpoint, cfg.PublicURL)
	presignClient := client
	if presignEndpoint != endpoint {
		presignClient = newS3Client(awsCfg, presignEndpoint)
	}

	return &R2Storage{
		client:    client,
		presigner: s3.NewPresignClient(presignClient),
		bucket:    bucket,
		publicURL: strings.TrimRight(strings.TrimSpace(cfg.PublicURL), "/"),
	}, nil
}

func newS3Client(awsCfg aws.Config, endpoint string) *s3.Client {
	return s3.NewFromConfig(awsCfg, func(o *s3.Options) {
		o.BaseEndpoint = aws.String(endpoint)
		// path-style addressing works consistently across cloudflare r2 and local minio
		o.UsePathStyle = true
		// disable automatic trailing checksums that non-aws s3 endpoints may reject on streams
		o.RequestChecksumCalculation = aws.RequestChecksumCalculationWhenRequired
		o.ResponseChecksumValidation = aws.ResponseChecksumValidationWhenRequired
	})
}

// resolvePresignEndpoint ensures browser presigned URLs sign against a browser-reachable host when backend uses an internal docker hostname like minio:9000.
func resolvePresignEndpoint(endpoint, explicitPresign, publicURL string) string {
	if trimmed := strings.TrimRight(strings.TrimSpace(explicitPresign), "/"); trimmed != "" {
		return trimmed
	}
	epURL, err := url.Parse(endpoint)
	if err == nil && strings.EqualFold(epURL.Hostname(), "minio") {
		if pubURL, pubErr := url.Parse(strings.TrimSpace(publicURL)); pubErr == nil && pubURL.Scheme != "" && pubURL.Host != "" {
			return pubURL.Scheme + "://" + pubURL.Host
		}
	}
	return endpoint
}

func (r *R2Storage) BuildObjectKey(companyID uuid.UUID, folder, ext string) string {
	return domain.BuildTenantObjectKey(companyID, folder, ext)
}

func (r *R2Storage) Upload(ctx context.Context, key string, body io.Reader, contentType string, size int64) (string, error) {
	cleanKey := r.normalizeKey(key)
	if cleanKey == "" {
		return "", domain.ErrInvalidStorageKey
	}
	if body == nil || size <= 0 {
		return "", domain.ErrFileEmpty
	}

	resolvedType := strings.TrimSpace(contentType)
	if resolvedType == "" {
		resolvedType = "application/octet-stream"
	}

	uploadBody := body
	// aws sdk go v2 requires a seekable reader to compute payload signatures over non-tls endpoints such as local minio
	if _, ok := body.(io.ReadSeeker); !ok {
		buf, readErr := io.ReadAll(body)
		if readErr != nil {
			return "", fmt.Errorf("buffer object %q for r2 upload: %w", cleanKey, readErr)
		}
		uploadBody = bytes.NewReader(buf)
	}

	_, err := r.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket:        aws.String(r.bucket),
		Key:           aws.String(cleanKey),
		Body:          uploadBody,
		ContentType:   aws.String(resolvedType),
		ContentLength: aws.Int64(size),
	})
	if err != nil {
		return "", fmt.Errorf("upload object %q to r2: %w", cleanKey, err)
	}

	// return canonical object key so db records stay environment-agnostic for presign and delete
	return cleanKey, nil
}

func (r *R2Storage) Download(ctx context.Context, key string) ([]byte, error) {
	cleanKey := r.normalizeKey(key)
	if cleanKey == "" {
		return nil, domain.ErrInvalidStorageKey
	}

	out, err := r.client.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(r.bucket),
		Key:    aws.String(cleanKey),
	})
	if err != nil {
		return nil, fmt.Errorf("download object %q from r2: %w", cleanKey, err)
	}
	defer out.Body.Close()

	data, err := io.ReadAll(out.Body)
	if err != nil {
		return nil, fmt.Errorf("read downloaded object %q: %w", cleanKey, err)
	}
	return data, nil
}

func (r *R2Storage) GetPresignedURL(ctx context.Context, key string, ttl time.Duration) (string, error) {
	cleanKey := r.normalizeKey(key)
	if cleanKey == "" {
		return "", domain.ErrInvalidStorageKey
	}

	if ttl <= 0 {
		ttl = defaultPresignTTL
	}

	presigned, err := r.presigner.PresignGetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(r.bucket),
		Key:    aws.String(cleanKey),
	}, s3.WithPresignExpires(ttl))
	if err != nil {
		return "", fmt.Errorf("presign object %q: %w", cleanKey, err)
	}

	return presigned.URL, nil
}

func (r *R2Storage) Exists(ctx context.Context, key string) (bool, error) {
	cleanKey := r.normalizeKey(key)
	if cleanKey == "" {
		return false, domain.ErrInvalidStorageKey
	}

	_, err := r.client.HeadObject(ctx, &s3.HeadObjectInput{
		Bucket: aws.String(r.bucket),
		Key:    aws.String(cleanKey),
	})
	if err != nil {
		var apiErr smithy.APIError
		if errors.As(err, &apiErr) && (apiErr.ErrorCode() == "NotFound" || apiErr.ErrorCode() == "NoSuchKey") {
			return false, nil
		}
		return false, fmt.Errorf("head object %q in r2: %w", cleanKey, err)
	}
	return true, nil
}

func (r *R2Storage) Delete(ctx context.Context, key string) error {
	cleanKey := r.normalizeKey(key)
	if cleanKey == "" {
		return domain.ErrInvalidStorageKey
	}

	_, err := r.client.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(r.bucket),
		Key:    aws.String(cleanKey),
	})
	if err != nil {
		return fmt.Errorf("delete object %q from r2: %w", cleanKey, err)
	}

	return nil
}

// build direct public url when configured for non-sensitive assets such as company logos
func (r *R2Storage) PublicURL(key string) string {
	cleanKey := r.normalizeKey(key)
	if cleanKey == "" || r.publicURL == "" {
		return cleanKey
	}
	return r.publicURL + "/" + cleanKey
}

func (r *R2Storage) normalizeKey(keyOrURL string) string {
	trimmed := strings.TrimSpace(keyOrURL)
	if trimmed == "" {
		return ""
	}
	if r.publicURL != "" {
		prefix := r.publicURL + "/"
		trimmed = strings.TrimPrefix(trimmed, prefix)
	}
	clean := strings.TrimLeft(trimmed, "/")
	if clean == "" {
		return ""
	}
	// reject parent directory segments to prevent object key traversal
	for _, seg := range strings.Split(clean, "/") {
		if seg == ".." {
			return ""
		}
	}
	return clean
}

