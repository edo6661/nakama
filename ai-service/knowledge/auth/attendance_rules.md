---
title: Attendance Rules, Biometrics, and Auto-Alpha
audience: auth
updated: 2026-12-07
---

## Master Face Enrollment

Before clocking in or out, an employee must have an enrolled master face embedding. Enrollment can be performed by HC on an employee detail page or by the employee in their profile page. Client-side TensorFlow.js (`@vladmandic/face-api`) requires **exactly one** face in the camera frame before extracting a 128-dimensional embedding vector. The compressed master photo is uploaded to object storage and the embedding vector is stored in the database; the Go backend never runs ML inference.

HC (for any employee) or the employee (for themselves) can replace or delete the master face photo. Deleting the master face clears `face_embedding` and `face_photo_url` in the database first and removes the stored image best-effort without altering past attendance records. Once deleted, subsequent clock attempts are rejected with `FACE_NOT_ENROLLED` until re-enrolled.

## Daily Clock-In, Geofencing, and Late Evaluation

Daily clock-in and clock-out verify two checks:
1. **Geofencing:** GPS coordinates are compared against the employee's assigned branch coordinates and configured `radius_meters` using the Haversine distance formula. (In demo evaluation mode, `WebcamClockWidget` exposes an "Allow outside geofence (demo)" option that submits branch coordinates.)
2. **Biometric Match:** The client extracts a selfie embedding vector, and the Go backend computes Cosine Similarity against the stored master embedding, requiring similarity at or above the company's configured `face_similarity_threshold`.

Clock-in timestamps in `Asia/Jakarta` (WIB) are compared against the assigned shift start plus `late_tolerance_minutes` to classify the attendance status as `PRESENT` or `LATE`.

## Partial and Full Attendance Corrections

Employees can submit attendance correction requests proposing a corrected clock-in time only, a corrected clock-out time only, or both (`proposed_clock_in` and `proposed_clock_out` are independently nullable). Requests enter `PENDING` status and are reviewed by the employee's direct manager or HC.

- **On Approval:** Only non-null proposed timestamps overwrite the existing attendance record, `corrected_at` is recorded (surfaced as a `Corrected` chip in history and recap views), and if clock-in was updated on an `ALPHA` or `LATE` record, `PRESENT` or `LATE` status is re-evaluated.
- **On Rejection:** Rejecting a correction requires a `review_note` (5–500 trimmed characters), which is saved, audited, and displayed to the requester.

## 23:59 WIB Auto-Alpha Cron and Day-Off Rules

An internal Go scheduler locked to `Asia/Jakarta` runs daily at **23:59:00 WIB** (HC also has an API-only manual trigger endpoint for demos; there is no Schedules & Cron Demo UI tab). For each active employee whose `join_date` is on or before the target date, the job idempotently inserts an `ALPHA` attendance record unless any of the following applies:
- An attendance record already exists for that date.
- An `employee_schedules` row marks `is_day_off = TRUE` for that date.
- A company holiday exists in `holidays` for that date.
- An `APPROVED` leave request covers that date.
