---
title: Tech Stack and System Architecture
audience: public
updated: 2026-12-07
---

## Tech Stack Overview

Nakama HRIS uses a **Go** REST API backend (`chi`, `pgx/v5`), a **React 19 + TypeScript** single-page frontend (`Vite`, `Tailwind CSS`, `TanStack Query`, `React Hook Form`, `Zod`), **PostgreSQL 16** (with `pgvector`), **Cloudflare R2 / MinIO** S3-compatible object storage, on-device **TensorFlow.js** face biometrics, and an optional **Python 3.12** AI sidecar (`FastAPI`, `LangChain`, `LangGraph`, `Gemini`).

## Backend Go 4-Layer Clean Architecture

The core API server is written in Go using `chi` for routing, `pgx/v5` for PostgreSQL access, `golang-jwt/jwt/v5` for JWT authentication, `robfig/cron/v3` for the 23:59 WIB auto-alpha scheduler, `go-pdf/fpdf` for payslip and offering letter PDF generation, and `excelize` for Excel exports.

Code is organized into four clean layers: entrypoint commands (`cmd/api` and `cmd/seed`), HTTP delivery handlers and middleware (`internal/delivery/http`), pure business usecases (`internal/usecase`), PostgreSQL and S3 repositories (`internal/repository`), and domain entities/interfaces (`internal/domain`). Every endpoint returns a consistent JSON envelope (`success`, `message`, `data`, `error`).

## Frontend React and TypeScript

The web application uses React 19, TypeScript, Vite, Tailwind CSS, TanStack Query for server state, and React Hook Form with Zod validation. Modules follow a feature-based directory structure (`src/features/<feature-name>/{api,components,hooks,types}`) alongside shared atomic UI primitives in `src/components/`. Both English (default) and Bahasa Indonesia UI languages are supported via `react-i18next`, with Light and Dark themes powered by semantic CSS tokens.

## PostgreSQL, Object Storage, and Real-Time Updates

PostgreSQL 16 (with `Asia/Jakarta` WIB timezone and `pgvector` for RAG knowledge embeddings) stores all relational data, managed via sequential `golang-migrate` SQL migrations. Binary assets such as master face photos, attendance selfies, leave attachments, applicant CVs, offering letters, and finalized payslip PDFs live in Cloudflare R2 / MinIO S3-compatible storage and are accessed via short-lived 15-minute presigned URLs. In-app notifications stream in real time over Server-Sent Events (SSE).

## On-Device Face Biometrics

Face detection and 128-dimensional embedding extraction run client-side in the browser using `@vladmandic/face-api` (TensorFlow.js). The Go backend never executes ML inference for face recognition; it only stores the float embedding vector and computes mathematical cosine similarity against the company's configured threshold.

## Optional AI Sidecar Architecture

AI capabilities—CV structured extraction, pgvector knowledge retrieval, and the guarded chatbot—run in an isolated Python 3.12 sidecar (`FastAPI`, `LangChain`, `LangGraph`, `Gemini`). The browser never calls the Python service directly. All requests pass through the Go API gateway, which enforces authentication, tenant context, per-IP/per-user rate limits, input/token caps, and shared-secret authentication (`X-AI-Service-Secret`). The vector store holds only global public and app documentation and never stores tenant or employee data.
