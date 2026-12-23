# Local Setup Guide (Windows PowerShell)

This guide covers setting up **ArthaDesk** locally on Windows (PowerShell 5.1+ / PowerShell 7), including the React frontend, Supabase schema, optional Python ML microservice, and Capacitor Android asset build.

---

## 1. Prerequisites

- **Node.js** `22.x` (matches `.github/workflows/deploy.yml` and `.github/workflows/build-apk.yml`) and **npm**
- **Git**
- **Supabase project** (optional for `Demo Preview`; required for `My Real Desk` persistence and auth)
- **Python 3.10+** (optional; only needed to run `ml-service/` locally)
- **Java 21 (Temurin) + Android SDK API 36** (optional; only needed for local Gradle APK builds outside GitHub Actions)

---

## 2. Clone & Install Frontend Dependencies

```powershell
git clone https://github.com/ankitpareek4955/ArthaDesk.git
cd ArthaDesk
npm install
```

---

## 3. Configure Environment Variables

Copy `.env.example` to `.env` and populate only the values you need. **Never commit `.env` or prefix server secrets with `VITE_`.**

```powershell
Copy-Item .env.example .env
```

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Frontend | Supabase project URL (`https://<ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Frontend | Supabase public `anon` / publishable key |
| `VITE_BASE_PATH` | Frontend (optional) | Base path override (GitHub Pages uses `/ArthaDesk/`; Vercel uses `/`) |
| `VITE_ML_API_URL` | Frontend (optional) | ML service base URL (defaults to `http://localhost:8000` on localhost) |
| `GEMINI_API_KEY` | Server (`/api/chat`) | Server-side Google Gemini API key (Vercel) |
| `GROQ_API_KEY` | Server (`/api/chat`) | Server-side Groq API key (Vercel) |
| `SUPABASE_URL` | Server (`/api/proof`) | Supabase URL used by the Vercel proof relayer |
| `SUPABASE_SERVICE_ROLE_KEY` | Server (`/api/proof`) | Supabase service role key (server-only, never expose to client) |
| `POLYGON_RPC_URL` | Server (`/api/proof`) | Polygon RPC endpoint (default: `https://polygon-amoy-bor-rpc.publicnode.com`) |
| `POLYGON_CHAIN_ID` | Server (`/api/proof`) | `80002` (Polygon Amoy testnet) or `137` (Polygon PoS mainnet) |
| `PROOF_CONTRACT_ADDRESS` | Server (`/api/proof`) | Deployed `ArthaProofRegistry` contract address |
| `RELAYER_PRIVATE_KEY` | Server (`/api/proof`) | Hex private key of relayer wallet paying gas for `anchorBatch` |

---

## 4. Initialize Supabase Database

In your Supabase Dashboard (**SQL Editor → New Query**), execute both SQL files in order:

1. [`supabase/schema.sql`](../supabase/schema.sql) — Creates `broker_accounts`, `ledger_entries`, `bot_strategies`, grants, RLS policies, and the new-user broker auto-seed trigger.
2. [`supabase/ml_blockchain_migration.sql`](../supabase/ml_blockchain_migration.sql) — Creates `trade_proofs`, `trade_proof_snapshots`, `ml_risk_logs`, and owner-only RLS policies.

### Supabase Auth Redirect URLs
Under **Authentication → URL Configuration**, add:
- Local web: `http://localhost:5173/`
- Capacitor Android deep link (for Google OAuth in APK): `com.arthadesk.app://auth-callback`

---

## 5. Run the Frontend Locally

```powershell
npm run dev
```

Open `http://localhost:5173/` in your browser. You can immediately test **Demo Preview** without signing in, or sign in for **My Real Desk**.

---

## 6. Run the Behavioral ML Microservice (Optional)

In a separate PowerShell terminal:

```powershell
cd ml-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Verify health in PowerShell:

```powershell
Invoke-RestMethod -Uri http://localhost:8000/health
```

*(Optional environment variables for `ml-service/`: `ALLOWED_ORIGINS` comma-separated CORS origins, and `ML_ADMIN_KEY` required by `POST /ml/retrain`.)*

---

## 7. Build Verification & Mobile Asset Sync

Run TypeScript check, Vite web build, and Capacitor relative-path mobile build:

```powershell
npm run typecheck
npm run build
npm run build:mobile
```

To sync the built `dist/` assets into the Capacitor Android project:

```powershell
npx cap sync android
```

> **Note:** Cloud debug APKs are built automatically on `main` via `.github/workflows/build-apk.yml` (`ArthaDesk-APK` artifact) without requiring local Android Studio installation.
