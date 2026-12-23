# Changelog

All notable milestones in ArthaDesk's development history, derived from the repository's commit log.

---

## 2026-12-23 — Mobile App Shell, Capacitor 8 Android APK & Minimalist UI Redesign
- **`1e4ac3c`** — Redesigned the workspace UI with a Groww-inspired minimalist palette, `@capacitor/splash-screen` + `AppSplashLoader` emerald ring loader, `Ctrl+K` command search palette, and 2-column overview grid (`DeskSidebarCards`).
- **`d159c13`** — Fixed mobile header overlap on 360px–430px viewports, added a slide-up Mobile Bottom Sheet, smooth horizontal tab scrolling, and compact mobile `ArthaChat` FAB.
- **`1792f07` / `a26ca24`** — Added Capacitor 8 Android project (`com.arthadesk.app`), Google OAuth PKCE deep linking (`com.arthadesk.app://auth-callback`), CORS support for native WebView origins, and `.github/workflows/build-apk.yml` cloud debug APK workflow.

## 2026-12-22 — Trader Profile Dashboard
- **`9c4373a`** — Added `ProfileDashboardModal` displaying per-broker account summaries, trading records overview, and profile/workspace controls.

## 2026-12-19 to 2026-12-20 — Multi-Broker Workspaces & Layout Modes
- **`fed7728`** — Introduced the `Single Board | Multi-Tab` layout switcher defaulting to the full Single Board command view.
- **`32c782b` / `9b02b38`** — Built `BrokerWorkspace` for focused per-broker analytics, calendar, and ledger inspection, and unified dark/light contrast (`e21895c`).

## 2026-12-18 to 2026-12-19 — Behavioral ML & Zero-PII Polygon Proof Layer
- **`8d6abee`** — Added `ml-service/` (FastAPI + `scikit-learn` post-trade tilt risk scoring), `blockchain/` (`ArthaProofRegistry.sol` + deploy script), `api/proof.ts` (salted SHA-256 Merkle commitments + public verification), `supabase/ml_blockchain_migration.sql`, and `ProofVerifyBadge`.
- **`f9acae7`** — Aligned `recent_trade_vectors` payload bounds and formatted FastAPI Pydantic error details cleanly.

## 2026-12-17 — ArthaChat AI Coach & Vercel Serverless Backend
- **`a2ccd5f` / `67c37f4`** — Built `ArthaChat` F&O coach, 16-playbook `bot_strategies` Cloud Strategy Vault, bulk playbook importer, and offline Quant Engine fallback.
- **`af053fb` / `88ae2c4`** — Added dynamic model auto-discovery and multi-model fallback across Google Gemini and Groq.
- **`d5783ff` – `5737193`** — Added Vercel `/api/chat.ts` serverless backend, `vercel.json`, server-side key fallback, fast Flash-Lite/Groq timeouts, and input autofill hardening.

## 2026-12-16 — Zero-API Imports, Indian Tax Math, Risk Guardrails & Auth Hardening
- **`b466715` / `47586ba` / `9f08a57`** — Added client-side Tesseract.js screenshot OCR with adaptive dark/light image preprocessing and extended Excel/CSV/OCR/Snapshot sync across Groww, Upstox, Angel One, and Zerodha.
- **`e7e8020` / `86c966b`** — Added Mistake Cost Tracker, Daily Loss & Overtrading Kill-Switch (`RiskRulesModal`), Expiry vs. Normal analytics, Lot & Breakeven Calculator, ITR-3 CA Tax Exporter, Shareable Verified P&L PNG Card generator, Voice-to-Log, Chart Vault, and PWA manifest.
- **`9f480b9` / `0495c77` / `7fe4419`** — Separated `My Real Desk` from `Demo Preview`, added `Overall | Monthly | Weekly` boards, and added 2026 Indian tax/brokerage breakdowns.
- **`993b92d` / `53b39b7` / `9cb9ba4`** — Fixed Supabase auth listener deadlocks, upgraded `AuthScreen` onboarding & password recovery, tightened mobile calendar responsiveness, and removed experimental sound/FX overlays (`4111d4a`).

## 2026-12-15 — Initial Release
- **`2d77210` – `b4b489d`** — Initialized ArthaDesk multi-broker trading ledger, Landing Page, Supabase `schema.sql` with RLS grants/triggers, and free Groww report importer.
