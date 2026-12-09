# RE:FOUND — AI-Powered Intelligent Lost & Found Ecosystem

**Tagline:** *Every Lost Thing Deserves a Way Back.*

RE:FOUND is a production-ready, multi-agent AI belongings recovery platform built on **Google Cloud Run**, **Firebase** (Authentication, Cloud Firestore, Cloud Storage), and the **Google Gemini API**. It automates lost-and-found candidate discovery, non-leaking ownership verification, real-time alerts, and safe handover coordination.

---

## Architecture & Google Services Integration

| Layer | Technology | Role in Application |
| :--- | :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Leaflet + OpenStreetMap | Accessible (WCAG AA) responsive UI, interactive map coordinate pinning, multi-step reporting, matching evidence explorer |
| **Backend** | Node.js 22, Express.js, TypeScript, Zod, Multer, Helmet, Rate Limiter | REST API, magic-byte image validation, pre-filtering pipeline, static SPA hosting in production |
| **AI Engine** | Google Gemini API (`@google/genai`) | Multimodal Vision Agent, Description Agent, Matching Agent, and Verification Agent with retry & deterministic fallback |
| **Auth** | Firebase Authentication (`firebase/auth` & `firebase-admin/auth`) | Email/password login, registration, password reset, server-verified ID tokens, role enforcement |
| **Database** | Cloud Firestore (`firebase-admin/firestore`) + `firestore.rules` + `firestore.indexes.json` | Indexed reports, isolated `report_secrets`, cached `ai_analyses`, matches, verifications, recoveries, notifications, agent logs |
| **Storage** | Firebase Storage (`firebase-admin/storage`) + `storage.rules` | Validated item photograph storage (MIME + binary signature + 5 MB cap) |
| **Hosting** | Google Cloud Run (`Dockerfile`) | Stateless containerized Express + Vite SPA deployment on port `8080` with `/api/health` check |

---

## Multi-Agent Pipeline & Matching Efficiency

1. **Duplicate & Cache Guard:** Content SHA-256 hashing prevents duplicate identical submissions (`409 Conflict`) and reuses cached `ai_analyses` instead of re-calling Gemini.
2. **Vision Agent:** Analyzes uploaded photographs via Gemini Vision (`gemini-2.5-flash`) with retry and deterministic fallback.
3. **Description Agent:** Extracts normalized semantic keywords, brand, color, and internal contradictions.
4. **Deterministic Pre-Filter (Cost & Latency Guard):** Before calling the Gemini Matching Agent, opposite-type candidates are scored locally using category alignment, keyword overlap, **Location Agent** (Haversine distance), and **Temporal Agent** (chronological plausibility). Implausible candidates are pruned and only the top 5 shortlisted candidates proceed to Gemini evaluation.
5. **Matching Agent:** Aggregates configurable dimension weights (`0.30` visual, `0.25` description, `0.15` category/attributes, `0.20` location, `0.10` temporal) across *available* evidence—never treating missing metadata as a mismatch.
6. **Verification Agent:** Generates non-leaking challenge questions from isolated `report_secrets`, evaluates claimant responses, enforces a 3-attempt cap, and escalates uncertain cases for manual administrator review.
7. **Notification Agent:** Creates deduplicated in-app alerts via `dedup_key`.
8. **Recovery Agent:** Manages safe institutional handover hubs, scheduling, timestamped audit history, and dual-party confirmation.

---

## Project Structure

```
REFOUND/
├── client/                     # React + Vite + Tailwind + Firebase Auth frontend
├── server/                     # Express + TypeScript + Firebase Admin + Gemini backend
│   ├── src/
│   │   ├── agents/             # 8 specialized AI agents + pre-filtering orchestrator
│   │   ├── config/             # Environment config & service readiness checks
│   │   ├── lib/                # Firebase Admin SDK & Gemini retry client
│   │   ├── middleware/         # Firebase ID token verification, RBAC, rate limiters
│   │   ├── repositories/       # FirestoreRepository & InMemoryRepository (for tests)
│   │   ├── routes/             # Modular Express routers with cursor pagination
│   │   └── utils/              # Magic-byte image validation & confidentiality sanitizers
│   └── tests/
│       └── refound.test.ts     # Automated test suite (Auth, Upload, AI, Security, E2E)
├── firestore.rules             # Firestore Row/Document security rules
├── firestore.indexes.json      # Composite indexes for paginated & filtered queries
├── storage.rules               # Firebase Storage upload validation rules
├── Dockerfile                  # Production multi-stage container for Google Cloud Run
├── .dockerignore
├── .gitignore
├── .env.example
└── package.json
```

---

## Local Setup

### 1. Prerequisites
- Node.js `>= 20`
- A Firebase project with **Authentication (Email/Password)**, **Cloud Firestore**, and **Firebase Storage** enabled
- A **Google Gemini API key**

### 2. Install Dependencies

```bash
npm install
npm --prefix server install
npm --prefix client install
```

### 3. Configure Environment Variables

```bash
cp .env.example .env
```

Populate `.env` with your Firebase Web config (`VITE_FIREBASE_*`), Firebase Admin credentials (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET`), and `GEMINI_API_KEY`.

> **Security:** Never expose `GEMINI_API_KEY` or `FIREBASE_PRIVATE_KEY` in `client/` or with a `VITE_` prefix.

### 4. Deploy Firebase Security Rules & Indexes

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
```

To promote an administrator account in Firestore, set `role: "admin"` on `profiles/{uid}` in the Firebase Console (users cannot elevate their own role).

### 5. Run Locally

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8080`
- Health check: `GET http://localhost:8080/api/health`
- Isolated Demo Sandbox: `http://localhost:5173/demo`

---

## Automated Testing & Verification

Run the automated TypeScript verification suite (`node --test` via `tsx`):

```bash
npm test
```

Covers:
1. User Authentication (missing/invalid tokens, suspended account blocks, valid profile resolution)
2. Image Upload Validation (magic-byte signature detection, spoofed file rejection, 5 MB limit)
3. Location & Timestamp Compatibility (Haversine proximity, missing coordinate neutrality, chronological checks)
4. AI Matching & Candidate Pre-Filtering
5. Notification Creation & Deduplication
6. End-to-End Lifecycle (`Lost Report -> Found Report -> AI Match -> Ownership Verification -> Notifications -> Coordinated Recovery`)
7. Unauthorized Access Prevention (non-participant 403, non-admin 403, role self-elevation block, `private_details` / `storage_notes` / `expected_criteria` stripping)

Run TypeScript typechecks across both packages:

```bash
npm run typecheck
```

---

## Deploying to Google Cloud Run

1. Authenticate & set project:
   ```bash
   gcloud auth login
   gcloud config set project YOUR_GCP_PROJECT_ID
   ```

2. Build the container image via Google Cloud Build (passing public `VITE_FIREBASE_*` build args):
   ```bash
   gcloud builds submit --tag gcr.io/YOUR_GCP_PROJECT_ID/refound \
     --build-arg VITE_FIREBASE_API_KEY=your-web-api-key \
     --build-arg VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com \
     --build-arg VITE_FIREBASE_PROJECT_ID=your-project \
     --build-arg VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app \
     --build-arg VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id \
     --build-arg VITE_FIREBASE_APP_ID=your-app-id
   ```

3. Deploy to Cloud Run (uses Cloud Run's bound service account for Firestore & Storage via Application Default Credentials):
   ```bash
   gcloud run deploy refound \
     --image gcr.io/YOUR_GCP_PROJECT_ID/refound \
     --platform managed \
     --region us-central1 \
     --allow-unauthenticated \
     --port 8080 \
     --set-env-vars "NODE_ENV=production,FIREBASE_PROJECT_ID=your-project,FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app,CLIENT_URL=https://your-cloud-run-url.a.run.app" \
     --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
   ```

---

## Deploying to Vercel

RE:FOUND supports single-project deployment on Vercel (both the Vite frontend in `client/dist` and the Express backend via `api/index.ts` configured in `vercel.json`):

1. Import the GitHub repository in the Vercel dashboard (Framework Preset: **Other** — `vercel.json` handles `installCommand`, `buildCommand`, `outputDirectory`, and `/api/*` rewrites automatically).
2. Add the required Environment Variables in Vercel (**Project Settings -> Environment Variables**):
   - **Server-only:** `NODE_ENV=production`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (keep `\n` escaped newlines)
   - **Frontend (`VITE_*`):** `VITE_API_URL=/api`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET`
3. Deploy, then add your generated `*.vercel.app` domain in **Firebase Console -> Authentication -> Settings -> Authorized domains**.
