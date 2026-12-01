package usecase

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/nakama-hris/backend/internal/domain"
)

type AuditUsecase struct {
	repo domain.AuditRepository
}

var _ domain.AuditService = (*AuditUsecase)(nil)

func NewAuditUsecase(repo domain.AuditRepository) *AuditUsecase {
	return &AuditUsecase{repo: repo}
}

func (u *AuditUsecase) Record(ctx context.Context, action, entity string, entityID uuid.UUID, payload map[string]any) error {
	var companyID *uuid.UUID
	var userID *uuid.UUID

	if claims, ok := domain.GetAuthContext(ctx); ok && claims != nil {
		if claims.UserID != uuid.Nil {
			uid := claims.UserID
			userID = &uid
		}
		if claims.CompanyID != nil && *claims.CompanyID != uuid.Nil {
			cid := *claims.CompanyID
			companyID = &cid
		}
	}

	return u.insertEntry(ctx, companyID, userID, action, entity, entityID, payload)
}

func (u *AuditUsecase) RecordWithCompany(ctx context.Context, companyID *uuid.UUID, action, entity string, entityID uuid.UUID, payload map[string]any) error {
	var userID *uuid.UUID
	if claims, ok := domain.GetAuthContext(ctx); ok && claims != nil && claims.UserID != uuid.Nil {
		uid := claims.UserID
		userID = &uid
	}

	var targetCompanyID *uuid.UUID
	if companyID != nil && *companyID != uuid.Nil {
		cid := *companyID
		targetCompanyID = &cid
	}

	return u.insertEntry(ctx, targetCompanyID, userID, action, entity, entityID, payload)
}

func (u *AuditUsecase) insertEntry(
	ctx context.Context,
	companyID *uuid.UUID,
	userID *uuid.UUID,
	action string,
	entity string,
	entityID uuid.UUID,
	payload map[string]any,
) error {
	cleanAction := strings.TrimSpace(action)
	cleanEntity := strings.TrimSpace(entity)
	if cleanAction == "" || cleanEntity == "" {
		return errors.New("audit action and entity are required")
	}

	entry := &domain.AuditLog{
		CompanyID: companyID,
		UserID:    userID,
		Action:    cleanAction,
		Entity:    cleanEntity,
		EntityID:  entityID,
		Payload:   payload,
	}

	return u.repo.Insert(ctx, entry)
}

