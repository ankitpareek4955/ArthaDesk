# ArthaDesk — Multi-Broker Indian F&O Trading Ledger & AI Coach

[![Live on Vercel](https://img.shields.io/badge/Live%20App-arthadesk.vercel.app-00B386?style=for-the-badge&logo=vercel&logoColor=white)](https://arthadesk.vercel.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Capacitor](https://img.shields.io/badge/Capacitor-8%20Android-119EFF?style=for-the-badge&logo=capacitor&logoColor=white)](https://capacitorjs.com/)

**ArthaDesk** is a multi-broker Indian F&O and equity trading journal, capital ledger, behavioral analytics platform, and AI trading coach. Built for retail traders using **Groww**, **Upstox**, **Angel One**, and **Zerodha**, it combines zero-API client-side trade ingestion with **Supabase** cloud sync, **ArthaChat** coaching, a **FastAPI/scikit-learn** behavioral tilt-risk microservice, **Polygon** zero-PII Merkle proof anchoring, and a **Capacitor 8** Android shell.

🔗 **Live App:** [https://arthadesk.vercel.app](https://arthadesk.vercel.app)  
🧪 **Instant Demo:** Switch to **Demo Preview** at any time without creating an account.

---

## Key Features

### 1. Multi-Broker Capital & Exact Post-Tax F&O Accounting
- **Unified Broker Tracking:** Inspect **Groww**, **Upstox**, **Angel One**, and **Zerodha** individually (`Broker` workspace) or combined (`Single Board` / `Multi-Tab` layouts) with **Overall**, **Monthly**, and **Weekly** boards.
- **Capital Separation & Indian Charges Math:** Keeps `DEPOSIT` and `WITHDRAWAL` flows separate from trading P&L, and computes brokerage, STT, Exchange/SEBI turnover charges, Stamp Duty, and 18% GST to display exact **Net Won After Taxes** and **Return on Margin (ROM)**.
- **Risk Guardrails & Calculators:** Pre-trade Indian F&O Lot Size & Breakeven Calculator (`NIFTY = 65`, `SENSEX = 20`, `BANKNIFTY = 30`), Mistake Cost Tracker, Daily Loss / Trade Count Kill-Switch, and ITR-3 CA Tax Exporter.

### 2. Zero-API Trade Ingestion
- **Spreadsheet Import (`xlsx` / SheetJS):** Client-side parser for `.xlsx` and `.csv` P&L statements and tradebooks across all 4 brokers.
- **Universal Screenshot OCR (`tesseract.js`):** Adaptive dark/light `<canvas>` preprocessing and spatial row-reconstruction parser with inline review staging.
- **Voice-to-Log (`Web Speech API`):** Hands-free `en-IN` voice entry filling broker, contract, quantity, buy/sell price, and strategy.

### 3. ArthaChat Coach & Strategy Vault
- **Dual-Engine Coaching:** Serverless `/api/chat` backend supporting dynamic **Groq** and **Google Gemini** model discovery (with optional user BYOK keys) plus a deterministic offline **Quant Engine**.
- **Cloud Strategy Vault (`bot_strategies`):** Pre-seeded with 16 Indian F&O setups across market regimes, bulk playbook import, and conversational rule/strategy updates.

### 4. Behavioral ML & Zero-PII Polygon Proofs
- **Post-Trade Behavioral Tilt ML (`ml-service/`):** FastAPI + `scikit-learn` (`LogisticRegression` + `IsolationForest`) evaluating 6 post-trade discipline features (strictly non-advisory).
- **Tamper-Evident Merkle Proofs (`api/proof.ts`, `blockchain/`):** Anchors salted SHA-256 Merkle roots to `ArthaProofRegistry.sol` on Polygon (`80002` Amoy / `137` Mainnet) with public verification via `?verify=<proofId>` and DPDP-erasable off-chain snapshots.

### 5. Minimalist UI, `Ctrl+K` Search & Android APK
- **Groww-Inspired Workspace:** Airy 2-row header with underline tabs, slim broker ticker strip, `Ctrl+K` trade/command palette, branded emerald splash loader (`AppSplashLoader`), and Light/Dark themes.
- **Mobile & Capacitor 8 Android:** Safe-area aware mobile header, bottom navigation bar, slide-up command sheet, Google PKCE deep linking (`com.arthadesk.app://auth-callback`), and automated cloud APK builds via `.github/workflows/build-apk.yml`.

---

## Documentation

| Guide | Description |
| :--- | :--- |
| [System Architecture](docs/ARCHITECTURE.md) | Component diagram, end-to-end data flows, ML pipeline, and Polygon proof architecture |
| [Local Setup Guide](docs/LOCAL_SETUP.md) | Prerequisites, environment variables, Supabase migrations, and Windows PowerShell commands |
| [API & Module Reference](docs/REFERENCE.md) | Serverless routes, FastAPI ML endpoints, Solidity ABI, database tables, and scripts |
| [Architecture Decisions](docs/DECISIONS.md) | Engineering tradeoffs behind zero-API ingestion, dual-engine AI, DPDP proofs, and Capacitor |
| [Changelog](CHANGELOG.md) | Chronological project milestones from `git log` |
| [Contributing](CONTRIBUTING.md) | Branch naming, commit conventions, safety guardrails, and PR checklist |
| [License](LICENSE) | MIT License |

---

## Project Structure

```text
ArthaDesk/
├── .github/
│   ├── ISSUE_TEMPLATE/        # Bug report & feature request templates
│   ├── workflows/             # GitHub Pages deploy & Cloud Android APK build workflows
│   └── pull_request_template.md
├── android/                   # Capacitor 8 Android native project
├── api/
│   ├── chat.ts                # Vercel serverless AI coach endpoint (Groq / Gemini)
│   └── proof.ts               # Vercel serverless Polygon Merkle anchor & verify endpoint
├── blockchain/
│   ├── contracts/             # ArthaProofRegistry.sol
│   ├── scripts/               # Polygon contract deployment helper
│   └── README.md
├── docs/                      # Architecture, setup, reference, and decision docs
├── ml-service/                # FastAPI + scikit-learn post-trade behavioral ML service
├── public/                    # PWA manifest & static assets
├── src/
│   ├── components/            # Dashboard cards, HeaderBar, Modals, ArthaChat, SplashLoader
│   ├── context/               # Light/Dark ThemeContext
│   ├── data/                  # Demo dataset & 16 starter F&O playbooks
│   ├── hooks/                 # useTradeLedger, useBotStrategies
│   ├── lib/                   # Supabase PKCE client
│   ├── pages/                 # LandingPage
│   ├── services/              # ML & Polygon proof client
│   ├── types/                 # TypeScript domain models
│   └── utils/                 # Parsers, OCR, charges math, Quant Engine, native helpers
├── supabase/                  # PostgreSQL schemas & RLS migrations
├── .env.example
├── capacitor.config.ts
├── package.json
├── vercel.json
└── vite.config.ts
```

---

## Disclaimer

ArthaDesk, ArthaChat, and `ml-service/` are strictly **personal trading journaling, analytics, and behavioral risk-management tools**. They do not provide SEBI-registered investment advice, stock tips, price predictions, or buy/sell recommendations.

---

## Author

**Ankit Pareek** — [@ankitpareek4955](https://github.com/ankitpareek4955)
