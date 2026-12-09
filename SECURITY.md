# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **Nakama HRIS**, please report it responsibly rather than opening a public GitHub issue.

- **Contact:** Email **Muhammad Ridho** via the contact details listed on [LinkedIn](https://www.linkedin.com/in/muhammad-ridho-81890720a/) or [GitHub](https://github.com/edo6661), or use GitHub's **Private Vulnerability Reporting** (Security → Advisories → Report a vulnerability) once enabled.
- **What to include:**
  - Description of the vulnerability and potential impact (e.g., tenant isolation bypass, RBAC bypass, SSRF, XSS, or AI prompt-injection/exfiltration).
  - Steps to reproduce or a minimal proof-of-concept.
  - Affected endpoint, component, or commit SHA.

## Scope & Demo Environment Notes

- The live demo at `https://nakama.globalindo.tech/` runs with intentionally public **Quick-Login Demo Switcher** accounts (`Password123!`) and a daily database reset for portfolio evaluation.
- Please **do not** run automated scanners, brute-force attacks, or denial-of-service / token-exhaustion tests against the live demo environment.
- Security controls for the optional AI sidecar are documented in [`docs/ai_security_checklist.md`](docs/ai_security_checklist.md).
