# System Architecture

ArthaDesk is a multi-tier web and mobile trading journal designed for Indian retail F&O and equity traders using **Groww**, **Upstox**, **Angel One**, and **Zerodha**. It combines a client-first React ledger and OCR/spreadsheet ingestion engine with Vercel serverless functions, Supabase PostgreSQL (RLS), an optional FastAPI behavioral ML microservice, and a zero-PII Polygon Merkle proof registry.

---

## High-Level Architecture Diagram

```mermaid
flowchart TB
  subgraph Client["Client App (React 19 + Vite + TypeScript)"]
    UI["UI Views & Modals (Header, KPIs, Calendar, Charts, Ledger, ArthaChat)"]
    Ingest["Zero-API Ingestion (SheetJS xlsx, Tesseract.js OCR, Web Speech API)"]
    DemoStore["Demo Preview Store (localStorage)"]
    Native["Capacitor 8 Shell (App, Browser, SplashScreen, Android WebView)"]
  end

  subgraph Edge["Vercel Serverless API (/api/*)"]
    ChatAPI["/api/chat (Groq & Gemini Auto-Model Discovery)"]
    ProofAPI["/api/proof (Canonicalize, Salted SHA-256 Merkle Root, Relayer)"]
  end

  subgraph Data["Supabase Cloud"]
    Auth["Supabase Auth (Email/Password + Google PKCE OAuth)"]
    DB["PostgreSQL + RLS (broker_accounts, ledger_entries, bot_strategies, trade_proofs, trade_proof_snapshots, ml_risk_logs)"]
  end

  subgraph ML["Behavioral ML Microservice (ml-service/)"]
    FastAPI["FastAPI (/health, /ml/predict, /ml/retrain)"]
    Sklearn["scikit-learn (LogisticRegression + IsolationForest)"]
  end

  subgraph Chain["Polygon Registry (blockchain/)"]
    Contract["ArthaProofRegistry.sol (Chain 80002 Amoy / 137 Mainnet)"]
  end

  UI --> Ingest
  UI --> DemoStore
  UI --> Native
  UI -->|"HTTPS REST"| Auth
  UI -->|"Authenticated RLS Queries"| DB
  UI -->|"POST /api/chat"| ChatAPI
  UI -->|"POST & GET /api/proof"| ProofAPI
  UI -->|"POST /ml/predict"| FastAPI
  FastAPI --> Sklearn
  ProofAPI -->|"Service Role Persistence"| DB
  ProofAPI -->|"anchorBatch / verifyBatch"| Contract
  ChatAPI -->|"Dynamic Model Fallback"| ExtLLM["Groq / Google Gemini APIs"]
```

---

## Core Data Flows

### 1. Ledger Storage & Workspace Isolation
- **My Real Desk (`REAL` mode):** Authenticates via Supabase Auth (Email/Password or Google PKCE OAuth, including `com.arthadesk.app://auth-callback` deep linking on Capacitor Android). All reads and writes go directly to Supabase PostgreSQL under Row Level Security (`auth.uid() = user_id`).
- **Demo Preview (`DEMO` mode):** Runs completely isolated in browser `localStorage` (`tradeledger_in_demo_v1`) seeded from `src/data/demoData.ts` so visitors can inspect analytics without touching real Supabase tables.

### 2. Zero-API Trade Ingestion
- **Spreadsheet Parsing (`src/utils/importParsers.ts`):** Uses `xlsx` (SheetJS) client-side to normalize P&L and tradebook exports from Groww, Zerodha, Upstox, and Angel One.
- **Screenshot OCR (`src/utils/ocrImagePreprocessor.ts`, `src/utils/growwScreenshotParser.ts`):** Preprocesses dark/light broker screenshots on an offscreen `<canvas>` (2x upscaling, adaptive grayscale, dark-mode inversion) and runs `tesseract.js` spatial row reconstruction in the browser.
- **Voice-to-Log (`src/utils/voiceTradeParser.ts`):** Parses spoken Indian F&O entries via the browser Web Speech API (`en-IN`).
- **Indian Tax Math (`src/utils/growwCharges.ts`, `src/utils/ledgerAnalytics.ts`):** Computes round-trip brokerage, STT, Exchange/SEBI turnover fees, Stamp Duty, and GST to derive net post-tax P&L and Return on Margin (ROM).

### 3. ArthaChat Dual-Engine Coaching
- **Primary Cloud Path (`api/chat.ts`, `src/utils/arthaChatEngine.ts`):** Sends trimmed live desk summaries and Strategy Vault context to `/api/chat`, which resolves either server-configured keys (`GROQ_API_KEY` / `GEMINI_API_KEY`) or optional user-supplied BYOK keys and discovers active chat models dynamically with retry fallback.
- **Offline Fallback:** If no cloud AI provider is available or reachable, `arthaChatEngine.ts` falls back deterministically to the local **Quant Engine** using live ledger metrics and `bot_strategies` rules.

### 4. Post-Trade Behavioral ML (`ml-service/`)
- Strictly non-advisory behavioral risk analytics (no price predictions or trade signals).
- `src/utils/mlProofAdapters.ts` extracts 6 bounded behavioral features (`loss_streak`, `minutes_since_last_loss`, `lot_size_ratio`, `daily_max_loss_used_pct`, `trades_today_ratio`, `hour_ist`) and recent 6-float trade vectors.
- `ml-service/main.py` evaluates tilt probability via `LogisticRegression` (`StandardScaler` pipeline) and anomaly status via `IsolationForest`, logging audits to `public.ml_risk_logs` when authenticated.

### 5. Zero-PII Blockchain Proof Layer (`api/proof.ts`, `blockchain/`)
- `POST /api/proof` validates the caller's Supabase JWT, canonicalizes up to 500 trades per batch (`canonicalizeTrade`), generates a random 16-byte hex salt, and builds a salted SHA-256 Merkle root (`computeSaltedMerkleRoot`).
- A server relayer wallet calls `anchorBatch(batchId, merkleRoot, tradeCount, schemaVersion)` on `ArthaProofRegistry.sol` (Polygon Amoy `80002` by default, or Polygon Mainnet `137`).
- Only `(merkleRoot, anchoredAt, tradeCount, schemaVersion)` is stored on-chain. Off-chain proof metadata lives in `public.trade_proofs`, and private canonical snapshots live in DPDP-erasable `public.trade_proof_snapshots`.
- Anyone can inspect a proof publicly via `GET /api/proof?id=<proofId>` or `/?verify=<proofId>`, which compares the recomputed Merkle root against `contract.verifyBatch(...)`.
