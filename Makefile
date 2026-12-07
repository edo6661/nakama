-include .env

DB_USER ?= nakama
DB_PASSWORD ?= nakama_secret
DB_NAME ?= nakama_hris
DB_SSLMODE ?= disable
DOCKER_DB_URL := postgres://$(DB_USER):$(DB_PASSWORD)@postgres:5432/$(DB_NAME)?sslmode=$(DB_SSLMODE)&x-migrations-table=schema_migrations

.PHONY: up down logs migrate-up migrate-down migrate-create run-api seed test ai-lint ai-run ai-ingest ai-ingest-dry ai-eval

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f

migrate-up:
	docker compose --profile tools run --rm migrate -path=/migrations -database "$(DOCKER_DB_URL)" up

migrate-down:
	docker compose --profile tools run --rm migrate -path=/migrations -database "$(DOCKER_DB_URL)" down 1

migrate-create:
	@test -n "$(name)" || (echo "Usage: make migrate-create name=<migration_name>" && exit 1)
	docker compose --profile tools run --rm migrate create -ext sql -dir /migrations -seq $(name)

run-api:
	cd backend && go run ./cmd/api

seed:
	cd backend && go run ./cmd/seed

test:
	cd backend && go test -v ./...

ai-lint:
	cd ai-service && ruff check . && mypy app

ai-run:
	cd ai-service && uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload

ai-ingest:
	docker compose exec -T ai-service python -m app.rag.ingest

ai-ingest-dry:
	docker compose exec -T ai-service python -m app.rag.ingest --dry-run

ai-eval:
	docker compose exec -T ai-service python -m app.eval

