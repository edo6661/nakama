# PRD — Nakama (Human Resource Information System)

Dokumen Spesifikasi Produk & Rancang Teknis · v1.2 · 10 Desember 2026

Target: Portofolio Engineering (Full-Stack Go, React, Flutter, PostgreSQL) & SaaS-Ready

## 1. Ringkasan Eksekutif & Visual Alur Sistem

Nakama HRIS adalah platform multi-perusahaan untuk mengelola siklus hidup karyawan mulai dari rekrutmen hingga penerbitan slip gaji bulanan secara terotomatisasi, praktis, dan teruji.

### 1.1. Diagram Arsitektur & Alur Kerja Menyeluruh

Diagram berikut merangkum seluruh hubungan antara platform klien, gerbang API, modul sistem, penyimpanan data, serta siklus hidup karyawan.

> **Paket diagram lengkap (Mermaid):** [`prd_diagrams.md`](prd_diagrams.md) — arsitektur, clean arch, RBAC, enrollment, absensi, Alpha/koreksi, cuti, payroll, rekrutmen, HR lifecycle (kontrak/offboarding/aset/disiplin), notifikasi, Docker, AI, out-of-scope.  
> **Perawatan agent:** ikuti `prd_diagrams.md` **§99** (+ pointer di `AGENTS.md`). Tidak perlu MCP berbayar; preview di Cursor atau https://mermaid.live.

```mermaid
graph TB
    %% ================= CLIENTS =================
    subgraph Clients["1. Frontend & Client Apps"]
        WEB["React Web App (Desktop)<br/>• Kelola Semua Modul & Role<br/>• Absen Webcam (TF.js)<br/>• Quick-Login Demo Switcher<br/>• UI English / Bahasa Indonesia<br/>• Floating AI Chatbot & CV Auto-Fill"]
        MOB["Flutter Mobile (Android APK)<br/>• Absen Selfie (TFLite)<br/>• Cuti, Slip Gaji, Approval"]
        PWA["PWA (Mobile Web)<br/>• Alternatif iOS"]
    end

    %% ================= BACKEND =================
    subgraph Backend["2. Backend Layer (Go Clean Architecture)"]
        AUTH["Auth, JWT & AI Gateway Middleware<br/>• Validasi Token & company_id<br/>• Rate Limit, Daily Token Budget & Shared Secret"]
        CRON["Background Cron Worker<br/>• Jalan tiap 23:59 WIB<br/>• Auto-marking Alpha"]
        NOTIF["In-App Notif Engine<br/>• Polling / Server-Sent Events (SSE)"]

        subgraph Engines["Core Business Engines"]
            E_REC["Modul Rekrutmen<br/>Manpower Req ➔ Vacancy ➔ Pipeline"]
            E_EMP["Modul Karyawan<br/>Biodata, Dokumen, Kontrak, Gerakan Karir"]
            E_ATT["Modul Absensi<br/>Geofence Haversine + Cosine Vector Match"]
            E_LEV["Modul Cuti & Izin<br/>Leave Balance Ledger + Approval Atasan"]
            E_PAY["Modul Payroll<br/>PPh 21 TER (PP 58/2023) + BPJS Cap"]
            E_HR["Modul HR Lifecycle<br/>Announcements · Assets · Disciplinary · Offboarding"]
        end
    end

    %% ================= AI SIDECAR =================
    subgraph AI["3. Optional AI Sidecar (:8001 internal · AI_ENABLED=false default)"]
        PYAI["Python 3.12 (FastAPI · LangChain · LangGraph · Gemini)<br/>• CV Extraction (PDF/DOCX)<br/>• Guarded RAG & GET-Only Own-Data Chatbot"]
    end

    %% ================= STORAGE =================
    subgraph Storage["4. Database & File Storage"]
        DB[("PostgreSQL 16+ (pgvector)<br/>• Shared Database scoped by company_id<br/>• Cascade Hard Delete<br/>• Global kb_chunks (no PII)")]
        R2[("Cloudflare R2 (S3 API)<br/>• Foto Master & Selfie<br/>• Dokumen & PDF Slip")]
    end

    %% Relasi Client ke Backend
    WEB --> AUTH
    MOB --> AUTH
    PWA --> AUTH

    %% Relasi Auth ke Engines & AI
    AUTH --> E_REC
    AUTH --> E_EMP
    AUTH --> E_ATT
    AUTH --> E_LEV
    AUTH --> E_PAY
    AUTH --> E_HR
    AUTH --> NOTIF
    AUTH -- "X-AI-Service-Secret" --> PYAI
    PYAI -. "GET-only + caller JWT (own-data tools)" .-> AUTH
    PYAI --> DB

    %% Relasi Engine ke Storage
    CRON --> E_ATT
    E_REC --> DB
    E_EMP --> DB
    E_ATT --> DB
    E_LEV --> DB
    E_PAY --> DB
    E_HR --> DB
    NOTIF --> DB

    E_ATT -. Simpan Selfie .-> R2
    E_EMP -. Foto Master · Dokumen · Kontrak · SK .-> R2
    E_REC -. Dokumen Lamaran .-> R2
    E_PAY -. File Slip Gaji PDF .-> R2
    E_HR -. Warning letter PDF .-> R2
```

### 1.2. Diagram Siklus Hidup Karyawan (End-to-End Flow)

```mermaid
flowchart TD
    %% Rekrutmen
    A["1. Manpower Request<br/>(Diajukan Atasan / HC)"] --> B["2. Job Posting & Pelamar Masuk"]
    B --> C["3. Pipeline Seleksi & Offering Letter"]
    C --> D["4. Hired & Tombol 'Jadikan Karyawan'"]

    %% Kepegawaian & Onboarding
    D --> E["5. Akun Dibuat & Daftarkan Foto Master<br/>(Bisa oleh HC saat Onboarding atau Karyawan Mandiri)"]
    E --> E2["5b. Kontrak · Dokumen Vault · Aset · Announcement"]

    %% Rutinitas Kerja
    E2 --> F["6. Operasional Harian Karyawan"]
    F --> F1["Presensi (Web / Mobile)<br/>Validasi Radius & Wajah"]
    F --> F2["Pengajuan Cuti / Izin Sakit<br/>Approval Atasan Langsung"]
    F --> F3["Gerakan Karir / Disiplin (HC)<br/>atau Offboarding (resign)"]

    %% Otomasi
    F1 -- Tidak Absen s.d 23:59 --> G1["Cron Otomatis Menandai ALPHA"]
    F1 -- Hadir Tepat Waktu / Telat --> G2["Rekap Absensi Masuk Database"]
    F2 -- Disetujui Atasan --> G3["Saldo Cuti Terpotong"]

    %% Payroll
    G1 & G2 & G3 --> H["7. Tutup Periode Payroll Bulanan"]
    H --> I["8. Kalkulasi Otomatis Gaji (Satu Bulan Penuh)"]
    I --> I1["Gaji Pokok + Tunjangan Tetap"]
    I1 --> I2["Dikurangi Potongan Absensi (Alpha)"]
    I2 --> I3["Dikurangi Iuran BPJS (Kes & TK)"]
    I3 --> I4["Dikurangi Pajak PPh 21 Skema TER"]
    I4 --> J["9. Review HC & Finalisasi"]
    J --> K["10. Data Dikunci & Slip Gaji PDF + QR Verify di R2"]
```

### 1.3. Diagram Sekuens: Presensi Wajah Ringan (On-Device Extraction)

```mermaid
sequenceDiagram
    autonumber
    actor Karyawan as Karyawan (Web / Mobile)
    participant Client as Web (TF.js) / Mobile (TFLite)
    participant GoAPI as Go Backend API
    participant DB as PostgreSQL
    participant R2 as Cloudflare R2

    Karyawan->>Client: Tekan 'Clock In' / 'Clock Out'
    Client->>Client: Cek GPS (Koordinat vs Radius Branch Kantor)
    Client->>Client: Tangkap Wajah via Kamera & Kompresi Foto
    Note over Client: Ekstrak Face Vector Embedding<br/>(Array Float 192/512 Dimensi)
    Client->>GoAPI: POST /api/v1/attendance/clock-in<br/>{ lat, lng, face_embedding, photo_file }
    GoAPI->>DB: Ambil Master Embedding Wajah Karyawan
    GoAPI->>GoAPI: Hitung Cosine Similarity Antar Vektor
    alt Kecocokan < Threshold (85%)
        GoAPI-->>Client: 400 Bad Request (Wajah Tidak Cocok)
    else Kecocokan >= Threshold (85%)
        GoAPI->>R2: Upload Foto Selfie Presensi
        GoAPI->>DB: Catat Kehadiran (Waktu, Lokasi, Status)
        GoAPI-->>Client: 200 OK (Presensi Sukses Tercatat)
    end
```

## 2. Tujuan Produk & Kriteria Sukses

HRIS multi-perusahaan (multi-tenant) modular yang mengelola siklus hidup karyawan secara _end-to-end_ mulai dari Manpower Request, rekrutmen, onboarding, absensi, cuti, hingga penggajian (payroll). Dirancang sebagai showcase portfolio berkualitas _production-grade_ dan arsitektur _SaaS-ready_.

### Indikator Keberhasilan Portofolio

- **Alur Penuh (End-to-End):** Manpower Request $\rightarrow$ Job Posting $\rightarrow$ Pipeline Pelamar $\rightarrow$ Hired & Auto Onboarding $\rightarrow$ Absensi & Cuti $\rightarrow$ Payroll Engine $\rightarrow$ Slip Gaji PDF.
- **Kualitas Testing:** Modul payroll memiliki unit test matematis (perhitungan TER PPh 21 dan BPJS matching 100%).
- **Kemudahan Evaluasi Demo (Recruiter-Friendly):**
  - Terdapat fitur **Quick Switch / Demo Login** di halaman login web (1 klik login langsung sebagai Super Admin, Admin PT, HC, Manager, atau Karyawan).
  - Dilengkapi database seeder berisi data histori absensi dan payroll dummy 1-2 bulan ke belakang agar grafik dashboard terisi langsung saat demo dibuka.

## 3. Ruang Lingkup Sistem

### Termasuk dalam Ruang Lingkup (In-Scope)

- **Multi-tenancy:** Registrasi perusahaan oleh Super Admin dengan isolasi data berbasis tenant context.
- **Manajemen Karyawan:** Profil data dasar, struktur atasan langsung, enrollment master wajah, serta vault dokumen pribadi karyawan di R2 (KTP/NPWP/BPJS/sertifikat; HC + pemilik).
- **Kontrak Kerja:** Pelacakan PKWT/PKWTT/PROBATION/INTERNSHIP dengan PDF opsional, baca mandiri oleh karyawan, dan widget kontrak segera berakhir untuk HC.
- **Gerakan Karir:** Riwayat promotion / mutation / demotion / salary-adjustment (audit log + SK PDF opsional; tidak memutasi payroll otomatis).
- **Company Assets:** Inventaris aset perusahaan (laptop/phone/access card/other) dengan alur assign/return; karyawan melihat aset yang sedang dipinjam.
- **Disciplinary Records:** Surat peringatan VERBAL/SP1–SP3 dengan masa berlaku, PDF opsional, notifikasi, dan baca mandiri oleh karyawan.
- **Announcements:** Feed pengumuman/kebijakan perusahaan di dashboard (kategori, pin, notify opsional) dikelola Admin/HC, dibaca seluruh user tenant.
- **Offboarding:** Alur resign → review atasan/HC (`review_note` saat reject) → clearance HC → complete (nonaktifkan akun) tanpa mengubah histori absensi/payroll.
- **QR Verification (Publik):** Kode unik pada PDF slip gaji & offering letter; endpoint publik rate-limited (`/verify/:code`) menampilkan status keaslian tanpa gaji/PII sensitif.
- **Absensi Multi-Platform (Web & Mobile):** Validasi geolokasi (radius branch) dan pencocokan wajah berbasis _client-side vector embeddings_.
- **Cuti & Izin:** Saldo cuti tahunan, pengajuan, validasi hari kerja, dan persetujuan atasan langsung.
- **Payroll Engine (Regulasi Indonesia):** Komponen gaji sebulan penuh, kalkulasi PPh 21 skema TER (PP 58/2023), kalkulasi BPJS Kesehatan & Ketenagakerjaan dengan batasan upah (_salary cap_), potongan absensi, serta penerbitan slip gaji PDF.
- **Rekrutmen & Onboarding:** Manpower Request, job vacancy publik, pelacakan kandidat (_pipeline_), generate offering letter otomatis, konversi kandidat ke karyawan, serta checklist onboarding otomatis untuk karyawan baru.
- **In-App Notification:** Notifikasi internal aplikasi (lonceng notifikasi) menggunakan teknik polling sederhana atau Server-Sent Events (SSE).
- **Penghapusan Data Praktis:** Menggunakan _Hard Delete_ langsung dengan relasi _Cascade_ pada level database tanpa mekanisme soft-delete yang rumit.
- **Bahasa UI (i18n):** English default + Bahasa Indonesia (UI saja; PDF/export tetap English). Pengguna memilih lewat language switcher (top-bar, login, halaman careers publik); pilihan disimpan di browser (`localStorage`), tanpa kolom backend dan tanpa auto-detect bahasa browser. Istilah regulasi (`PPh 21 TER`, `BPJS`, `PTKP`, `NIK`, `NPWP`, `WIB`, `KPI`), data pengguna, dan teks notifikasi dari backend tidak diterjemahkan; format IDR tetap `12.000.000` dan waktu tetap WIB di kedua bahasa.
- **Fitur AI (Opsional, `AI_ENABLED=false` default):** Python sidecar internal (`ai-service`, FastAPI + LangChain + LangGraph + Gemini) di belakang Go API gateway: (a) auto-fill CV (PDF/DOCX) dengan persetujuan eksplisit & badge verifikasi pada form karir publik + profil pelamar di pipeline, (b) knowledge base RAG global di PostgreSQL `pgvector` (`kb_chunks`, isolasi audiens `public`/`auth` di SQL), dan (c) floating chatbot SSE terjaga pada halaman publik & login (dengan 8 tool read-only `GET`-only memakai bearer token pemanggil sendiri). Lihat detail di §6.6 dan `docs/ai_security_checklist.md`.

### Ditunda untuk Fase Lanjutan (Out-of-Scope)

- Prorata gaji untuk karyawan masuk/keluar di tengah bulan (gaji selalu dihitung per siklus penuh satu bulan).
- Notifikasi email atau WhatsApp pihak ketiga (murni in-app).
- Lembur (Overtime) otomatis.
- Penilaian 360 derajat.
- Integrasi otomatis API lowongan JobStreet/LinkedIn.
- Mesin fingerprint fisik / hardware integration.
- Shift lintas hari (overnight shift).
- Hitung ulang SPT PPh 21 Masa Desember (annual reconciliation).
- Tanda tangan digital bersertifikasi (PSrE).

### Pembaruan Pasca-Smoke (`prepare/fixes/`, `prepare/i18n/`, `prepare/ai/`, `prepare/enhancements/`)

Jalur pengembangan pasca-smoke (`prepare/00_ROADMAP.md` Fase 9–13) telah selesai secara kode/otomatisasi (smoke manual UI dicatat di `prepare/reminder/`):

- **Perbaikan & UX ronde 2** (`prepare/fixes/12`–`31` `DONE`): hapus user yatim saat tenant dihapus, `reports_to_id` wajib untuk cuti, alasan reject (`review_note`), rincian rumus payslip, aksi tabel icon-only, foto di tabel, kelola master face, identitas aktor di audit log, dashboard interaktif, simpan offer terms, preview file, dan penghapusan tab _Schedules & Cron Demo_ dari UI.
- **Internasionalisasi** (`prepare/i18n/01`–`11` `DONE`): tercatat pada *Bahasa UI (i18n)* di In-Scope.
- **Fitur AI** (`prepare/ai/01`–`08` `DONE`): tercatat pada *Fitur AI* di In-Scope; diagram arsitektur & alur AI tersedia pada `docs/prd_diagrams.md` §16–§19.
- **HRIS quick wins / enhancements** (`prepare/enhancements/01`–`16` `DONE`): Documents Vault, Announcements, QR Verification, Contracts, Offboarding, Career Movements, Company Assets, Disciplinary Records — tercatat di In-Scope dan §6.7; diagram aktor/lifecycle di `prd_diagrams.md` §1/§3/§6.

## 4. Arsitektur & Teknologi

| Komponen          | Pilihan Teknologi                                  | Keterangan                                                                                             |
| :---------------- | :------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| **Web Frontend**  | React (Vite, TypeScript, Tailwind CSS)             | Mendukung seluruh modul, quick login demo switcher, floating AI chatbot, dan Clock-in/out via Web Cam |
| **Mobile App**    | Flutter (Android APK & PWA iOS)                    | Khusus Employee self-service: Absen, Cuti, Slip Gaji, Approval                                         |
| **Backend API**   | Go (Golang) REST API, JWT & AI Gateway             | Arsitektur Clean Architecture, RBAC, rate limit & budget AI, serta proxy SSE ke sidecar                |
| **AI Sidecar**    | Python 3.12 (FastAPI, LangChain, LangGraph, Gemini)| Internal-only (port 8001, non-root), CV extraction, pgvector RAG, guarded chatbot + own-data tools     |
| **Database**      | PostgreSQL 16+ (`pgvector/pgvector:pg16`)          | Shared Schema dengan `company_id` Scoping + tabel global `kb_chunks` (vector 768)                      |
| **Storage**       | Cloudflare R2 (S3-compatible)                      | Foto master, bukti sakit, CV, slip/offering PDF, vault dokumen, kontrak/SK, warning letter             |
| **Job Scheduler** | Go Native Cron (`robfig/cron`)                     | Evaluasi otomatis absensi Alpha harian pada pukul 23:59 WIB                                            |
| **Notification**  | In-App (HTTP Polling / SSE)                        | Ringan, tanpa dependensi layanan eksternal berbayar                                                    |

## 5. Multi-Tenancy & Pemisahan Wewenang (RBAC)

### 5.1. Struktur Akun & Tenant Context

- **Tabel `users` (Global):** Menyimpan identitas autentikasi (`id`, `email`, `password_hash`, `is_super_admin`).
- **Tabel `user_companies` (Tenant Pivot):** Memetakan relasi `user_id`, `company_id`, dan `role` (Admin, HC, Karyawan).
- **Tabel `employees` (Data Bisnis):** Seluruh data profil dan operasional terikat ke `company_id`.
- **Mekanisme Scoping:**
  - Token JWT menyematkan klaim `company_id` aktif.
  - Middleware Go memvalidasi token, mengekstrak `company_id`, dan menyuntikkannya ke `context.Context`.
  - Repository Go memfilter seluruh query: `WHERE company_id = context.CompanyID`.
  - Super Admin memiliki endpoint terpisah (`/api/v1/superadmin/*`) tanpa filter `company_id`.

### 5.2. Definisi Role & Pemisahan Wewenang

| Role                        | Tanggung Jawab Utama                                                                                                                      | Akses Sensitif                                                                    |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| **Super Admin**             | Mendaftarkan perusahaan, mengaktifkan/menonaktifkan tenant.                                                                               | Akses global tenant, tanpa akses ke data karyawan individual.                     |
| **Admin Perusahaan**        | Mengatur akun karyawan, master branch/shift, audit log, announcements, inventaris aset.                                                   | **Tidak boleh melihat payroll/slip gaji** demi menjaga kerahasiaan data internal. |
| **HC (Human Capital)**      | Karyawan (dokumen/kontrak/gerakan/disiplin), rekrutmen, payroll, announcements, aset, clearance offboarding.                              | Akses penuh modul rekrutmen, data karyawan, dan data finansial gaji.              |
| **Atasan (Direct Manager)** | Menyetujui cuti/koreksi bawahan, review KPI, Manpower Request, dan review pengajuan offboarding bawahan.                                  | Hanya data operasional bawahan langsung.                                          |
| **Karyawan**                | Clock in/out, cuti, KPI, slip gaji, vault dokumen sendiri, baca kontrak/gerakan/disiplin/aset sendiri, ajukan resign.                     | Data pribadi mandiri.                                                             |

## 6. Spesifikasi Fungsional per Modul

### 6.1. Absensi Multi-Platform & Enrollment Master Wajah

- **Pendaftaran Master Wajah (Enrollment):**
  - Dapat dilakukan oleh **HC** saat proses onboarding atau oleh **Karyawan** saat pertama kali menggunakan menu profil.
  - Validasi Enrollment: Model AI di sisi klien (TF.js / ML Kit) memastikan gambar memiliki **tepat 1 wajah terdeteksi** sebelum diekstrak menjadi embedding master.
  - File foto dikompresi dan diunggah ke Cloudflare R2, sedangkan array float embedding (vektor) disimpan di database `employees.face_embedding`.
  - **Kelola master foto (fix `22`):** HC (karyawan mana pun) dan karyawan (milik sendiri, `/profile`) dapat **Replace** (enroll ulang via `POST …/face-enrollment`, key lama di R2 dihapus) atau **Delete** (`DELETE /employees/{id}/face-enrollment` · `DELETE /employees/me/face-enrollment`). Delete mengosongkan `face_embedding` + `face_photo_url` (DB dulu, lalu hapus objek R2 best-effort), idempoten, audit `DELETE_FACE`; setelahnya clock-in/out ditolak `FACE_NOT_ENROLLED` sampai enroll ulang. Admin tetap read-only. Riwayat absensi tidak diubah.
- **Metode Presensi Harian:**
  - **Geofencing:** Memvalidasi koordinat GPS perangkat terhadap latitude/longitude branch kantor dengan ambang batas radius (misal: 100 meter) menggunakan formula Haversine.
  - **Pencocokan Biometrik:** Klien mengekstrak vektor selfie saat tombol absen ditekan. Backend Go membandingkan vektor tersebut dengan master embedding menggunakan _Cosine Similarity_. Presensi valid jika kemiripan $\ge 85\%$.
- **Automasi Status Alpha:** Background cron Go berjalan setiap pukul **23:59:00 WIB**. Karyawan aktif yang tidak memiliki jadwal libur/shift OFF, tidak memiliki approval cuti/izin, dan tidak memiliki record clock-in otomatis dibuatkan record berstatus `ALPHA`.

### 6.2. Cuti & Saldo

- **Saldo Cuti:** Kuota cuti tahunan diberikan per karyawan. Pengambilan cuti mengurangi kuota secara langsung.
- **Validasi Hari Kerja:** Pengajuan cuti secara otomatis menghitung durasi berdasarkan hari kerja efektif (mengabaikan akhir pekan dan tanggal merah).
- **Hirarki Approval:** Pengajuan langsung diteruskan ke atasan langsung (`reports_to_id`) dan notifikasi hanya dikirim ke atasan tersebut. Karyawan (termasuk HC) **tanpa** `reports_to_id` tidak dapat mengajukan cuti — API mengembalikan `422 REPORTS_TO_REQUIRED` tanpa menulis data, dan UI menampilkan banner agar HC mengisi _Reports To_. HC dapat mengatur `reports_to_id` siapa pun (termasuk dirinya sendiri ke orang lain), tetapi tidak ada yang boleh melapor ke dirinya sendiri dan hirarki tidak boleh membentuk siklus. HC tetap dapat me-review pengajuan mana pun (kecuali miliknya sendiri). **Alasan reject:** menolak cuti (juga koreksi absensi & manpower request) wajib menyertakan `review_note` (5–500 karakter, trim); disimpan di record, ditampilkan ke pemohon (riwayat + notifikasi) dan dicatat di audit; approve tidak memakai catatan; pembatalan oleh karyawan tidak butuh alasan.

### 6.3. Payroll Engine (Regulasi Indonesia)

- **Asumsi Siklus Penuh:** Perhitungan gaji selalu berlaku untuk satu periode kalender penuh (tidak ada rumus prorata tengah bulan).
- **Komponen Gaji:** Gaji pokok, tunjangan tetap, potongan absensi (alfa), potongan BPJS, dan PPh 21.
- **Perhitungan Potongan Alpha:**

  $$\text{Potongan Alpha} = \frac{\text{Gaji Pokok}}{\text{Jumlah Hari Kerja Efektif Periode}} \times \text{Jumlah Hari Alpha}$$

- **Kalkulasi PPh 21 (Skema TER Bulanan - PP 58/2023):**
  - Master status PTKP karyawan: Kategori A (TK/0, TK/1, K/0), Kategori B (TK/2, TK/3, K/1, K/2), atau Kategori C (K/3).
  - Penghasilan Bruto dihitung dari total penghasilan kena pajak periode berjalan.
  - Tarif Efektif Rata-Rata (TER) ditentukan dari tabel master persentase berdasarkan Kategori dan rentang Bruto.

  $$\text{PPh 21 Bulanan} = \text{Penghasilan Bruto} \times \text{Tarif TER}$$

- **Kalkulasi BPJS:**
  - **BPJS Kesehatan:** 4% kantor, 1% karyawan (batas upah maksimal Rp12.000.000).
  - **BPJS Ketenagakerjaan:** JHT (3.7% kantor, 2% karyawan), JP (2% kantor, 1% karyawan dengan batas cap upah tahunan), JKK & JKM (ditanggung penuh perusahaan).
- **Alur Payroll:** `DRAFT` $\rightarrow$ `CALCULATED` $\rightarrow$ `REVIEWED_BY_HC` $\rightarrow$ `FINALIZED`. Tahap Finalize mengunci data (_immutable snapshot_) dan menerbitkan slip gaji PDF ke Cloudflare R2.
- **Transparansi Rumus Slip:** Saat kalkulasi, setiap slip menyimpan snapshot nilai antara (penghasilan bruto kena pajak, kategori & tarif TER, status PTKP, basis upah BPJS Kesehatan & JP). Dialog rincian slip (HC dan karyawan) menampilkan bagian _Formula details_ dengan angka nyata; slip lama tanpa snapshot tidak menghitung ulang pajak.

### 6.4. Rekrutmen & Onboarding

- **Manpower Request Dinamis:** Pengajuan penambahan tenaga kerja dengan satu kali approval (`DIRECT_MANAGER` atau `HC_DEPARTMENT`). Daftar mengembalikan `approval_policy`, `requester_manager_name`, dan `can_review` (aturan reviewer yang sama dengan endpoint review) sehingga UI menampilkan siapa reviewer dan tombol Approve/Reject hanya untuk yang berhak.
- **Pipeline Kandidat:** `APPLIED` $\rightarrow$ `SCREENING` $\rightarrow$ `INTERVIEW` $\rightarrow$ `OFFERING` $\rightarrow$ `HIRED` / `REJECTED`. Kandidat yang sudah dikonversi menjadi karyawan (*Onboarded*) disembunyikan dari papan default setelah 7 hari (tetap dapat dilihat melalui toggle _Show all onboarded_ atau pencarian, tanpa memengaruhi `hired_count`).
- **Konversi Kandidat:** Ketentuan offering letter terbaru (posisi, gaji pokok, tunjangan tetap, tanggal mulai, tenggat konfirmasi, catatan) tersimpan pada kandidat dan otomatis mengisi awal form _Convert to Employee_ (tetap dapat diedit; gaji pokok wajib > 0). Aksi _Convert to Employee_ menyalin biodata pelamar menjadi karyawan aktif, membuat akun login, dan mengarahkan ke enrollment wajah.

### 6.5. Notifikasi & Manajemen Data Praktis

- **In-App Notification:** Notifikasi alert internal (pengajuan cuti baru, approval cuti, slip gaji terbit) yang diambil klien via interval polling reguler atau SSE.
- **Strategi Hapus Data (Hard Delete):** Data transaksi atau master yang tidak dipakai dihapus langsung secara permanen (`DELETE CASCADE`) untuk mempermudah pemeliharaan skema database pada tingkat portofolio.

### 6.6. Fitur AI (Sidecar Python, CV Auto-Fill, RAG & Chatbot Terjaga)

- **Gateway & Aktivasi:** Seluruh endpoint AI melalui Go API (`/api/v1/ai/*`, `/api/v1/public/chat`, `/api/v1/chat`, `/api/v1/public/careers/{companyCode}/cv-parse`). Default `AI_ENABLED=false` agar core HRIS tetap berjalan tanpa Gemini key. Komunikasi internal ke `ai-service` memakai `X-AI-Service-Secret` (constant-time compare) tanpa mengekspos port sidecar ke host.
- **CV Auto-Fill & Profil Kandidat:** Pada halaman karir publik, kandidat dapat menekan **Auto-fill from CV** (persetujuan eksplisit, tanpa upload diam-diam, tanpa penyimpanan file di `cv-parse`). PDF dikirim inline ke Gemini ($\le$ 15 halaman, $\le$ 5 MB); DOCX diekstrak teksnya di Python (`python-docx`). Field terisi diberi badge verifikasi, nilai yang sudah diketik user tidak ditimpa diam-diam, tidak pernah auto-submit, dan divalidasi ulang di server saat `apply` (`profile_source = CV_AI | MANUAL`).
- **RAG Knowledge Base (`pgvector`):** Tabel global `kb_chunks` (`vector(768)`, tanpa `company_id`, zero PII) menyimpan chunk dokumentasi berbahasa Inggris (`public/` dan `auth/`). Retriever memfilter `audience` langsung di SQL (`public` hanya membaca `public`).
- **Chatbot LangGraph (Public vs Auth):** Widget mengambang tersedia di seluruh rute (streaming SSE tanpa HTML mentah; riwayat hanya in-memory/`sessionStorage` per sesi dan dihapus saat logout/ganti peran). Classifier memblokir topik luar Nakama, prompt injection, dan permintaan data karyawan lain (`others_data`) di semua role. Dalam mode login, intent `own_data` memanggil maksimal 3 tool `GET`-only yang di-allow-list menggunakan token bearer pemanggil (`X-User-Authorization`), sehingga RBAC (seperti blokir Admin pada payroll) tetap ditegakkan API Go.
- **Kontrol Biaya, Ketahanan & Observabilitas:** Rate limit per IP/user, batas panjang input/history/output, fallback chain model terurut + cooldown provider (`AI_UNAVAILABLE` generik untuk publik; diagnostik `llm_state` khusus Super Admin di `GET /api/v1/ai/admin/status`), `AI_DAILY_TOKEN_BUDGET` (reset 00:00 WIB), dan agregat metrik `GET /api/v1/ai/usage` (khusus Admin & Super Admin, hanya hitungan tanpa konten/PII). Detail keamanan & hasil evaluasi tercatat di `docs/ai_security_checklist.md`.

### 6.7. HR Lifecycle Extensions (Documents, Contracts, Assets, Offboarding, …)

Modul tambahan Fase 13 (`prepare/enhancements/`) melengkapi siklus karyawan tanpa mengubah engine Payroll/Tenant/Auth:

- **Employee Documents Vault:** Upload PDF/JPG/PNG (maks. 5 MB) ke R2 per karyawan; daftar + preview presigned URL; hard-delete objek R2. HC mengelola dokumen siapa pun; karyawan hanya miliknya (`/employees/me/documents`).
- **Announcements:** CRUD Admin/HC (`announcements`) dengan kategori, pin, dan opsi notify; seluruh user tenant membaca feed di dashboard.
- **QR Verification:** Saat finalize payslip / generate offering letter, sistem menyimpan `verification_code` unik. Publik membuka `/verify/:code` (rate-limited) untuk konfirmasi keaslian dokumen tanpa menampilkan nominal gaji atau PII sensitif.
- **Contracts:** HC mencatat tipe kontrak (PKWT/PKWTT/PROBATION/INTERNSHIP), periode, dan PDF opsional; endpoint `GET /contracts/expiring` untuk alert; karyawan hanya read-own.
- **Career Movements:** Timeline promotion/mutation/demotion/salary-adjustment + SK PDF opsional; bersifat audit/histori (tidak menulis ulang komponen gaji aktif).
- **Company Assets:** Inventaris tenant dengan status available/assigned; Admin/HC assign & return; karyawan melihat aset yang sedang dipinjam di profil.
- **Disciplinary Records:** HC menerbitkan VERBAL/SP1–SP3 dengan tanggal berlaku & PDF opsional; karyawan read-own; notifikasi in-app saat diterbitkan.
- **Offboarding:** Karyawan (atau Admin/HC atas nama) mengajukan resign → review atasan langsung atau HC (`review_note` wajib saat reject) → checklist clearance HC → `complete` menonaktifkan akun login tanpa menghapus histori absensi/payroll.

## 7. Rencana Rilis Pengembangan (Roadmap)

### Fase 1: Fondasi Multi-Tenancy, Master Data, & Absensi Multi-Platform

- Setup database PostgreSQL, Docker container, dan middleware tenant di Go.
- Registrasi Tenant Super Admin & Master Data Perusahaan.
- Profil Karyawan & Enrollment Face Vector Embedding (Validasi 1 wajah).
- Presensi Clock-in/out berbasis geofence dan ekstraksi wajah di Web (TF.js) & Flutter (TFLite).
- Cron worker Go harian penanda Alpha pukul 23:59 WIB.
- Pengajuan dan persetujuan Cuti.

### Fase 2: Payroll Engine & Regulasi Indonesia

- Master skema PPh 21 TER dan persentase BPJS dengan batas cap upah.
- Engine kalkulator gaji Go (Bruto, Potongan Alpha, BPJS, PPh 21 TER).
- Unit testing matematis payroll engine.
- Siklus payroll: draft, review, finalisasi, dan generate PDF Payslip ke Cloudflare R2.

### Fase 3: Rekrutmen, Onboarding, & Portofolio Polishing

- Modul Manpower Request dan approval.
- Form lowongan publik & pipeline kandidat rekrutmen.
- Fitur auto-convert kandidat Hired menjadi Karyawan aktif.
- Modul KPI kuartalan dan ekspor data laporan (Excel/PDF).
- Pembuatan **Quick-Login Switcher** dan seeding data absensi/payroll dummy historis 1-2 bulan ke belakang.
- Dokumentasi final: README, OpenAPI docs, Docker compose setup, dan video showcase LinkedIn.
