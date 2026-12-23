# API & Module Reference

This reference documents verified serverless endpoints, ML microservice routes, smart contract functions, database tables, npm scripts, and core frontend modules in ArthaDesk.

---

## 1. Vercel Serverless Routes (`api/`)

### Chat Coach Backend (`api/chat.ts`)

| Method & Path | Auth | Request / Query | Response |
| :--- | :--- | :--- | :--- |
| `OPTIONS /api/chat` | None | CORS preflight (`Origin` checked against `CHAT_ALLOWED_ORIGINS`) | `204 No Content` |
| `GET /api/chat` | None | — | `{ ok, service: "arthadesk-chat-api", hasServerGeminiKey, hasServerGroqKey }` |
| `POST /api/chat` | None (uses server env or optional client `apiKey`) | `{ provider: "gemini" \| "groq", apiKey?, systemPrompt, history?, userText }` | `{ reply, modelId, provider }` |

### Zero-PII Blockchain Proof API (`api/proof.ts`)

| Method & Path | Auth | Request / Query | Response |
| :--- | :--- | :--- | :--- |
| `OPTIONS /api/proof` | None | CORS preflight | `204 No Content` |
| `GET /api/proof` | None | No `id` query param | `{ ok, service: "arthadesk-proof-api", chainId, explorerBase, configured: { contractAddress, relayerConfigured, supabaseAdmin } }` |
| `GET /api/proof?id=<uuid>` | None (public verify) | `id`: Proof UUID | Recomputed Merkle match + `contract.verifyBatch` on-chain status (`merkleMatch`, `onChainVerified`, `snapshotPresent`, `snapshotErased`, `explorerUrl`) |
| `POST /api/proof` | `Authorization: Bearer <supabase_jwt>` | `{ periodLabel?, schemaVersion?, trades: CanonicalTradeInput[] }` (`1..500` trades) | `{ ok, proofId, merkleRoot, batchIdHex, txHash, chainId, contractAddress, explorerUrl, verifyPath }` |

---

## 2. Behavioral ML Microservice (`ml-service/main.py`)

| Method & Path | Auth | Body Schema | Behavior |
| :--- | :--- | :--- | :--- |
| `GET /health` | None | — | Returns service status, active `model_version`, and non-advisory disclaimer |
| `POST /ml/predict` | None | `PredictRequest`: `{ features: TiltFeaturesInput, recent_trade_vectors? }` | Returns tilt probability, `risk_level` (`Low`/`Moderate`/`High`), feature drivers, anomaly flag (`IsolationForest`), and auto mistake suggestion |
| `POST /ml/retrain` | `X-Admin-Key` header matching `ML_ADMIN_KEY` | `RetrainRequest`: `{ version_tag, rows: RetrainRow[] }` | Retrains the `StandardScaler` + `LogisticRegression` pipeline and persists `ml-service/models/tilt_model.joblib` |

**`TiltFeaturesInput` Bounded Features:** `loss_streak` (`0..50`), `minutes_since_last_loss` (`0..10080`), `lot_size_ratio` (`0..20`), `daily_max_loss_used_pct` (`0..1000`), `trades_today_ratio` (`0..20`), `hour_ist` (`0..24`).

---

## 3. Polygon Smart Contract (`blockchain/contracts/ArthaProofRegistry.sol`)

| Function | Access | Parameters | Description |
| :--- | :--- | :--- | :--- |
| `anchorBatch` | `onlyOwnerOrRelayer` | `bytes32 batchId, bytes32 merkleRoot, uint32 tradeCount, uint16 schemaVersion` | Stores immutable commitment once per unique `batchId` |
| `verifyBatch` | Public `view` | `bytes32 batchId, bytes32 expectedRoot` | Returns `(matches, anchoredAt, tradeCount, schemaVersion)` |
| `getAnchor` | Public `view` | `bytes32 batchId` | Returns stored `AnchorRecord` fields + `exists` |
| `setRelayer` | `onlyOwner` | `address newRelayer` | Rotates the server relayer address |
| `transferOwnership` | `onlyOwner` | `address newOwner` | Transfers contract ownership |

---

## 4. Supabase PostgreSQL Tables (`supabase/`)

| Table | Source Migration | Access Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `public.broker_accounts` | `schema.sql` | Owner RLS (`auth.uid() = user_id`) | Broker definitions (`Groww`, `Upstox`, `Angel One`, `Zerodha`), `is_primary`, `initial_capital`, `margin_utilized` |
| `public.ledger_entries` | `schema.sql` | Owner RLS | Trades, deposits, withdrawals, holidays, `tax_breakdown`, `strategy`, `mistake_tag`, `chart_image`, `external_ref` |
| `public.bot_strategies` | `schema.sql` | Owner RLS | Strategy Vault setups scoped by market regime & instruments |
| `public.trade_proofs` | `ml_blockchain_migration.sql` | Owner RLS + server admin public verify lookup | Anchored proof metadata, Merkle root, `batch_id_hex`, `tx_hash` |
| `public.trade_proof_snapshots` | `ml_blockchain_migration.sql` | Owner RLS (cascade delete) | Salted canonical trade JSON for verification & DPDP erasure |
| `public.ml_risk_logs` | `ml_blockchain_migration.sql` | Owner RLS | Historical tilt probability scores & auto-tagged mistakes |

---

## 5. NPM Scripts (`package.json`)

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `npm run dev` | `vite` | Start Vite local development server |
| `npm run typecheck` | `tsc --noEmit` | Run strict TypeScript typechecking |
| `npm run build` | `tsc --noEmit && vite build` | Typecheck, build web bundle, and run `postbuild` (`dist/404.html` SPA fallback) |
| `npm run build:mobile` | `vite build --base=./` | Build relative-asset bundle for Capacitor Android WebView |
| `npm run preview` | `vite preview` | Preview built production bundle locally |

---

## 6. Core Frontend Modules (`src/`)

| Path | Responsibility |
| :--- | :--- |
| `src/hooks/useTradeLedger.ts` | Manages `REAL` (Supabase) vs `DEMO` (`localStorage`) ledger state, broker auto-seeding, deduplicated bulk import, and error formatting |
| `src/hooks/useBotStrategies.ts` | Syncs ArthaChat Strategy Vault (`bot_strategies` or `localStorage`) and seeds the 16 Indian F&O starter playbooks |
| `src/utils/ledgerAnalytics.ts` | Computes running balances, KPI summaries, equity curves, mistake cost breakdown, strategy stats, and expiry vs non-expiry metrics |
| `src/utils/growwCharges.ts` | Calculates 2026 Indian F&O / Equity brokerage, STT, exchange fees, SEBI turnover, stamp duty, and 18% GST |
| `src/utils/importParsers.ts` | SheetJS multi-broker `.xlsx`/`.csv` normalizer and snapshot text parser |
| `src/utils/ocrImagePreprocessor.ts` & `growwScreenshotParser.ts` | Adaptive dark/light canvas preprocessing and spatial bounding-box OCR parser for broker screenshots |
| `src/utils/arthaChatEngine.ts` | Dual-engine AI/Quant prompt builder, BYOK/server transport, and deterministic fallback logic |
| `src/utils/mlProofAdapters.ts` & `src/services/mlAndProofClient.ts` | Bounded ML feature extraction, FastAPI validation error formatting, and `/api/proof` client |
| `src/utils/nativePlatform.ts` | Capacitor native detection, Vercel API base resolution for APK, and `@capacitor/browser` external URL handling |
| `src/components/HeaderBar.tsx` & `CommandPaletteModal.tsx` | Responsive header, underline tabs, broker ticker strip, `Ctrl+K` command search, mobile bottom nav & slide-up drawer |
| `src/components/AppSplashLoader.tsx` | Branded circular emerald splash overlay and shimmer skeletons during session/data loading |
