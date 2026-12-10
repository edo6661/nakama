---
title: Author and Portfolio Showcase
audience: public
updated: 2026-12-07
---

## About the Author

Nakama HRIS was designed and built by **Muhammad Ridho** as a comprehensive full-stack engineering portfolio project. The source is public for review only; commercial licensing or custom deployment inquiries are welcome via LinkedIn or GitHub.

- LinkedIn: https://www.linkedin.com/in/muhammad-ridho-81890720a/
- GitHub: https://github.com/edo6661

## Engineering Principles Demonstrated

The project showcases practical production engineering choices rather than toy examples:

- **Strict Multi-Tenancy and Separation of Duties:** Middleware-enforced `company_id` context scoping on every business query and explicit blocking of Company Admins from payroll endpoints and UI views.
- **Domain-Driven Regulatory Accuracy:** Real Indonesian payroll compliance including PP 58/2023 PPh 21 TER brackets, BPJS Kesehatan and Jaminan Pensiun wage caps, and immutable finalized payslip formula snapshots.
- **Pragmatic Biometrics:** Client-side TensorFlow.js face embeddings paired with lightweight backend cosine similarity and Haversine geofence validation.
- **Resilient AI Integration:** Gateway-mediated Python AI sidecar using LangChain, LangGraph, pgvector RAG with SQL-enforced audience isolation, ordered model fallback chains, provider cooldown tracking, and graceful degradation when AI is disabled or unavailable.
