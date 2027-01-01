
# FindMyFamily — Missing & Found Person Assistance Platform

A privacy-first, full-stack Missing and Found Person Assistance Platform built for India, designed around **role-based access control**, **encrypted photo & PII storage**, **Google Maps integration (with OpenStreetMap fallback)**, **human-in-the-loop AI-assisted similarity matching**, and full **Hindi / English** bilingual support.

---

## 🎥 Application Demo

Watch the demonstration of FindMyFamily to explore its interface, features, and user workflows.

**Video Demo:**  
"C:\Users\Sakshi\Videos\Screen Recordings\Screen Recording 2027-01-01 075221.mp4"

*The video demonstrates the application interface and its main features.*

---

> **Important Legal & Safety Notice**  
> FindMyFamily never publicly exposes children's photos, names, phone numbers, or home addresses. AI-assisted photo similarity scores are **advisory suggestions only** — they never confirm identity or authorize releasing a child. In immediate emergencies, always contact **Police (112)** and **Childline India (1098)**.

---

## Key Features & Modules

1. **Family & Volunteer Registration / Login** — Bcrypt password hashing (`cost 12`), HttpOnly `SameSite=Lax` JWT session cookies, login rate limiting, DPDP Act 2023 & JJ Act 2015 consent acknowledgement.
2. **Missing Person Reporting** — Multi-section guided form with AES-256-GCM encryption for name, exact address, phone, and medical notes. Generates unique tracking code (`FMF-M-YYYY-XXXXXX`).
3. **Found Person Reporting** — Safe-custody intake form with shelter/police station notes and explicit reminders against posting child photos on social media (`FMF-F-YYYY-XXXXXX`).
4. **Secure Photo Upload Vault** — Memory-buffered multipart uploads (`multer` 2.x), magic-byte validation via `sharp` (JPEG/PNG/WebP, max 5 MB), automatic **EXIF/GPS metadata stripping**, **blurred + watermarked preview generation**, and **AES-256-GCM encryption at rest** in `server/private_storage/photos/`. Never exposed as static files; every decrypted view requires auth + RBAC and is recorded in `audit_logs`.
5. **Google Maps Integration + OSM Fallback** — Dynamically loads Google Maps JavaScript API when `VITE_GOOGLE_MAPS_API_KEY` is configured and uses an interactive **Leaflet + OpenStreetMap** fallback otherwise. Backend `/api/geocode/search` uses Google Geocoding API when `GOOGLE_MAPS_SERVER_API_KEY` is set or Nominatim fallback.
6. **Last Seen / Found Location** — Interactive pin drop, coordinate sync, landmark search, Haversine distance calculation between candidate reports, and automatic **~2 km coordinate coarsening** for non-admin volunteer views.
7. **AI-Assisted Photo Similarity Matching** — Real server-side descriptor engine (`server/src/services/similarity.js`) computing:
   - **dHash (64-bit)** & **pHash (DCT 64-bit)** Hamming similarity
   - **Spatial RGB band color histogram** cosine similarity
   - **Sobel edge orientation** cosine similarity
   - **Metadata compatibility** (age band overlap, gender, Haversine distance, incident date plausibility)
   - Optional external AI endpoint hooks (`EXTERNAL_AI_ENDPOINT`, `EXTERNAL_AI_API_KEY`) documented in `.env.example`.
8. **Family Notifications** — Persistent bilingual in-app notifications (`notifications` table, bell popover, unread count, mark read/all read) + optional **SMTP email delivery** via `nodemailer` (honestly reported as `not_configured` when SMTP env vars are unset).
9. **Admin Dashboard** — Overview metrics, system security/integration status, report verification queue, side-by-side **AI Similarity Review Console** (escalate to police / escalate safe notice to family / confirm reunification / dismiss), volunteer approval/suspension, and immutable audit log viewer.
10. **Verified Volunteer / Help Desk Dashboard** — Newly registered volunteers start `pending` and are strictly blocked (`403`) from protected cases until admin-verified. Verified volunteers see only their assigned region with masked names/phones, protected addresses, coarsened map circles, and watermarked photo previews.
11. **Report Status Tracking** — Public anonymized lookup (`/track`, `GET /api/public/track/:code`) showing ONLY non-PII status milestones.
12. **Hindi & English Language Support** — Complete bilingual UI dictionary (`client/src/i18n/en.js` & `hi.js`) with instant toggle (`EN` / `हिं`) persisted in `localStorage` and persisted to user profile when signed in.

---

## Architecture & Directory Structure

```text
findmyfamily/
├── .env.example              # Environment template (secrets, Maps, AI, SMTP)
├── server/
│   ├── src/
│   │   ├── index.js          # Express app, Helmet, CORS, routes, static dist serve
│   │   ├── config.js         # Env validation & dev key provisioning
│   │   ├── db.js             # SQLite WAL relational schema & indexes
│   │   ├── seed.js           # Synthetic demo seed (abstract silhouettes, NOT real photos)
│   │   ├── middleware/       # JWT cookie auth, RBAC, volunteer gate, error handler
│   │   ├── services/         # AES-256-GCM vault, image sanitizer, AI matcher, notifications, audit
│   │   ├── routes/           # auth, public, reports, matches, notifications, volunteer, admin, geocode
│   │   ├── utils/            # Zod validators, Haversine geo, access-tier report serializer
│   │   └── tests/verify.js   # Automated security, RBAC, upload & AI matching test suite
│   ├── data/                 # SQLite database file (gitignored)
│   └── private_storage/      # Encrypted photo vault (gitignored, never served publicly)
└── client/
    ├── public/assets/        # Editorial hero illustration
    └── src/
        ├── i18n/             # Complete English & Hindi dictionaries
        ├── api/client.js     # Credentialed fetch wrapper
        ├── context/          # AuthContext (session + notifications)
        ├── components/       # EmergencyStrip, Navbar, MapPicker, ProtectedPhoto, StatusBadge, Toast, Footer
        └── pages/            # Home, Auth, ReportForm, Track, FamilyDashboard, ReportDetail, VolunteerDashboard, AdminDashboard
```

---

## Local Setup

### Prerequisites
- Node.js 20+ (tested on Node 22.23.5)
- npm 10+

### 1. Install Dependencies

```bash
cd findmyfamily/server && npm install
cd ../client && npm install
```

*(On npm 12+, if native build scripts are blocked for `better-sqlite3`, `sharp`, or `esbuild`, approve and rebuild them:)*

```bash
cd findmyfamily/server && npm install-scripts approve better-sqlite3 sharp && npm rebuild better-sqlite3 sharp
cd ../client && npm install-scripts approve esbuild && npm rebuild esbuild
```

### 2. Configure Environment

Copy `.env.example` to `findmyfamily/.env` (or `server/.env` and `client/.env`):

```bash
cp .env.example .env
```

- Generate strong production keys:

  ```bash
  node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
  node -e "console.log('STORAGE_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
  ```

- **In development**, if `JWT_SECRET` or `STORAGE_ENCRYPTION_KEY` are omitted, `server/src/config.js` auto-generates and persists them into `server/.env` (`0600` mode).
- **In production (`NODE_ENV=production`)**, startup aborts unless both secrets are explicitly provided.

### 3. Build Frontend & Run Server

```bash
# Build React production bundle (served automatically by Express on port 4000)
cd findmyfamily/client && npm run build

# Start Express API + static SPA
cd ../server && npm start
```

Or run separately in development mode:

```bash
# Terminal 1
cd findmyfamily/server && npm run dev

# Terminal 2
cd findmyfamily/client && npm run dev   # http://localhost:5173 (proxies /api to :4000)
```

---

## Configuring Optional External Integrations

| Integration | Env Variable(s) | Status When Unset |
|---|---|---|
| **Google Maps JS API** | `VITE_GOOGLE_MAPS_API_KEY` (client build) | Interactive **Leaflet + OpenStreetMap** fallback works automatically |
| **Google Geocoding API** | `GOOGLE_MAPS_SERVER_API_KEY` (server) | **OpenStreetMap Nominatim** proxy fallback works automatically |
| **SMTP Email Alerts** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | In-app notifications work fully; email status logs honestly as `not_configured` |
| **External Face AI Microservice** | `EXTERNAL_AI_ENDPOINT`, `EXTERNAL_AI_API_KEY` | Built-in local perceptual engine (`dHash` + `pHash` + spatial RGB + Sobel edge + Haversine/age) runs automatically |

---

## Demo Sandbox Accounts (Synthetic Data Only)

Created automatically when `ENABLE_DEMO_SEED=true` (disable in production!). Demo report images are abstract generated silhouettes — **zero real children's photos or real personal data**.

**Important:** These are local demonstration credentials only. Never reuse them in a deployed or production environment.

| Role | Email | Password |
|---|---|---|
| Admin Verification Desk | `admin@findmyfamily.in` | `AdminPass@2026` |
| Verified Volunteer (Delhi) | `volunteer.delhi@findmyfamily.in` | `Volunteer@2026` |
| Pending Volunteer (Approval Gate) | `volunteer.pending@findmyfamily.in` | `Volunteer@2026` |
| Family Reporter | `family.demo@findmyfamily.in` | `FamilyPass@2026` |

Sample public tracking codes: `FMF-M-2026-DL104A` (Active Missing), `FMF-M-2026-MH102R` (Reunified).

---

## Automated Verification Suite

With the server running on `http://localhost:4000`:

```bash
cd findmyfamily/server && npm run test:security
```

Verifies:
- Public aggregate stats & tracking codes expose zero PII
- Direct `/uploads`, `/private_storage`, and `/data` paths return `403`
- Unauthenticated calls to protected endpoints return `401`
- Pending volunteers are strictly blocked (`403 VOLUNTEER_NOT_VERIFIED`)
- Verified volunteers receive masked names/phones, coarsened coordinates, and watermarked `image/webp` previews
- Cross-family isolation prevents reading another family's report or photo (`403`)
- Spoofed non-image uploads are rejected via magic-byte validation (`400`)
- Valid uploads are encrypted (AES-256-GCM), scanned by the AI similarity engine, and logged in `audit_logs`

---

## Production Deployment Checklist

1. Set `NODE_ENV=production`, `TRUST_PROXY=true` (behind HTTPS reverse proxy such as Nginx / Caddy / Cloud Run), and `ENABLE_DEMO_SEED=false`.
2. Provide strong `JWT_SECRET` and 64-hex-char `STORAGE_ENCRYPTION_KEY` from a secret manager (AWS Secrets Manager / GCP Secret Manager / Vault).
3. Put the server strictly behind **HTTPS/TLS** so `HttpOnly; Secure; SameSite=Lax` cookies protect sessions.
4. For multi-instance horizontal scaling, migrate SQLite (`server/src/db.js`) to PostgreSQL (with `pgcrypto` or app-layer AES-256-GCM) and store encrypted blobs in private S3 / GCS buckets (public access blocked).
5. Restrict `VITE_GOOGLE_MAPS_API_KEY` by HTTP referrer and `GOOGLE_MAPS_SERVER_API_KEY` by server IP + Geocoding API scope.
6. Establish formal legal SOPs with local Police, **Child Welfare Committees (CWC)**, **Mission Vatsalya / TrackChild**, and retain `audit_logs` per Indian DPDP Act 2023 & JJ Act 2015 rules.
7. Run scheduled encrypted backups of both the database and `private_storage/` vault (keep encryption keys backed up separately!).
