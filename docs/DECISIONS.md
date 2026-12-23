# Architecture Decisions & Tradeoffs

This document captures five concrete engineering decisions reflected in ArthaDesk's codebase, along with the tradeoffs accepted for each.

---

## 1. Client-Side Zero-API Ingestion vs. Paid Broker APIs

- **Context:** Retail trading APIs in India often require paid monthly subscriptions, app approvals, or daily TOTP/access-token rotations that add friction for individual traders.
- **Decision:** Implement client-side ingestion directly in the browser using SheetJS (`xlsx`) for Excel/CSV reports, `tesseract.js` + `<canvas>` preprocessing (`src/utils/ocrImagePreprocessor.ts`, `src/utils/growwScreenshotParser.ts`) for broker screenshots, and the Web Speech API (`src/utils/voiceTradeParser.ts`) for voice logging.
- **Tradeoffs:**
  - *Pros:* Zero recurring API costs, no broker credentials stored on servers, and immediate support for Groww, Upstox, Angel One, and Zerodha.
  - *Cons:* Larger client bundle footprint (`tesseract.js` + `xlsx`), occasional OCR edge cases when broker UIs change (mitigated by staging preview tables before saving to Supabase), and dependence on user-initiated report/screenshot uploads rather than automatic background pulls.

---

## 2. Dual-Engine ArthaChat with Dynamic Model Discovery

- **Context:** LLM providers frequently deprecate model IDs or enforce rate limits (`404`, `400`, `429`, `503`), and offline/quota-limited sessions shouldn't break coaching.
- **Decision:** Combine a Vercel Serverless backend (`api/chat.ts`) supporting dynamic model discovery across **Groq** and **Google Gemini** (`ListModels` caching + sequential candidate fallback + concise thinking budgets) with a deterministic client-side **Quant Engine** (`src/utils/arthaChatEngine.ts`).
- **Tradeoffs:**
  - *Pros:* Zero single-model lock-in, works out-of-the-box without requiring users to bring an API key, protects server secrets from browser bundles, and stays functional offline via the Quant Engine.
  - *Cons:* Slightly higher first-call cold latency when populating model discovery caches (mitigated via module-level warm caches and strict `7.5s` per-model timeouts).

---

## 3. Zero-PII Salted Merkle Roots + Off-Chain Erasable Snapshots

- **Context:** Traders want tamper-evident proof of journal integrity over a period without publishing personal identities, broker accounts, or raw trade amounts onto a public blockchain—while remaining compatible with DPDP data-erasure expectations.
- **Decision:** Store **only** `(batchId, merkleRoot, tradeCount, schemaVersion, anchoredAt)` in `ArthaProofRegistry.sol` on Polygon, while keeping canonicalized trade JSON and the random 16-byte `salt` off-chain in `public.trade_proof_snapshots` (separate from `public.trade_proofs`). A server relayer signs transactions via `RELAYER_PRIVATE_KEY` in `api/proof.ts`.
- **Tradeoffs:**
  - *Pros:* Zero PII on-chain, no MetaMask/wallet setup required by end users, public read-only verification via `GET /api/proof?id=`, and clean erasure of off-chain snapshot payloads without rewriting blockchain history.
  - *Cons:* Relies on a funded server relayer wallet for gas and assumes off-chain snapshots remain intact if full per-trade root recomputation is requested later.

---

## 4. Strict Client-Side P&L Math & Non-Advisory Post-Trade ML

- **Context:** Mixing capital deposits/withdrawals with trading P&L distorts ROI, and automated trading suggestions raise SEBI compliance concerns.
- **Decision:** Separate `DEPOSIT` / `WITHDRAWAL` flows from realized `TRADE` P&L across `src/utils/ledgerAnalytics.ts`, isolate `ml-service/` into a standalone FastAPI service running `scikit-learn` (`LogisticRegression` + `IsolationForest`) strictly over 6 behavioral discipline features, and enforce bounded validation in `src/utils/mlProofAdapters.ts`.
- **Tradeoffs:**
  - *Pros:* Accurate Return on Margin (ROM), clear behavioral mistake attribution (e.g., FOMO/Revenge tilt risk), and strict adherence to non-advisory boundaries.
  - *Cons:* Requires running or hosting a separate Python process (`ml-service/`) outside Vercel's static/Node serverless functions when ML tilt scoring is enabled.

---

## 5. Single Codebase Across Web, GitHub Pages, and Capacitor 8 Android APK

- **Context:** Traders review logs on desktop screens at home and check/log trades on phones near market close.
- **Decision:** Keep a single React 19 + Vite codebase using conditional `base` configuration (`CAPACITOR_BUILD=1` / `vite build --base=./` for Android WebView, `/` on Vercel, `/ArthaDesk/` on GitHub Pages), native wrappers (`@capacitor/app`, `@capacitor/browser`, `@capacitor/splash-screen`), and CORS allowlisting for `https://localhost` / `capacitor://localhost` origins in `api/chat.ts` and `api/proof.ts`.
- **Tradeoffs:**
  - *Pros:* Fast iteration across web and Android without maintaining two UI codebases, native Google OAuth deep-link callback support (`com.arthadesk.app://auth-callback`), and automated cloud APK builds via `.github/workflows/build-apk.yml`.
  - *Cons:* Requires careful responsive header/bottom-nav layout rules, safe-area padding (`env(safe-area-inset-*)`), and dual build checks (`npm run build` + `npm run build:mobile`).
