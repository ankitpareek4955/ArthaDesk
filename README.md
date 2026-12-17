# ArthaDesk — Multi-Broker Indian F&O Trading Ledger & AI Coach

[![Live on Vercel](https://img.shields.io/badge/Live%20App-arthadesk.vercel.app-10b981?style=for-the-badge&logo=vercel&logoColor=white)](https://arthadesk.vercel.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-Responsive-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**ArthaDesk** is a full-stack Indian F&O and equity trading journal, multi-broker P&L analytics platform, and discipline-focused AI trading coach. Built for active retail traders using **Groww, Upstox, Angel One, and Zerodha**, it eliminates recurring paid broker API subscriptions through client-side spreadsheet parsing, screenshot OCR, and voice trade logging — while calculating exact post-tax net P&L and auditing trades against a personal Strategy Vault.

🔗 **Live App:** [https://arthadesk.vercel.app](https://arthadesk.vercel.app)  
🧪 **Instant Access:** Includes a zero-signup **Demo Preview** workspace alongside **My Real Desk** cloud sync.

---

## Key Features

### 1. Multi-Broker Ledger & Exact Indian F&O Math
- **Unified Broker Tracking:** Track accounts and realized P&L across **Groww**, **Upstox**, **Angel One**, and **Zerodha** individually or in a combined Desk Overview.
- **Accurate Charges & Taxes:** Automatically computes ₹40/round-trip flat brokerage along with statutory taxes (STT, Exchange Transaction Charges, SEBI fees, Stamp Duty, and GST) to surface **Net Won After Taxes**, **ROI**, and **Margin Deployed**.
- **Standardized Index Lot Sizing:** Built-in position sizing and risk calculator calibrated for Indian index derivatives (`NIFTY = 65`, `SENSEX = 20`, `BANKNIFTY = 30`).

### 2. Zero-API Trade Ingestion
- **Spreadsheet Import (`SheetJS`):** Upload broker `.xlsx` and `.csv` P&L reports directly in the browser.
- **Screenshot OCR (`Tesseract.js`):** Extract executed orders from mobile/desktop broker screenshots client-side with a review staging table.
- **Voice Trade Logging (`Web Speech API`):** Hands-free rapid trade entry with strategy and mistake tagging (`Clean Execution`, `FOMO Entry`, `Early Exit`, `Overtrading`).

### 3. ArthaChat — AI Trading Coach & Strategy Vault
- **Dual-Engine Architecture:**
  - **Cloud AI Mode:** Powered by a secure Vercel Serverless backend (`/api/chat`) supporting **Groq** and **Google Gemini** with automatic model discovery and multi-model fallback (`400`/`404`/`429`/`503` resilience), plus optional BYOK (Bring Your Own Key) settings.
  - **Offline Quant Engine:** Deterministic fallback engine that calculates live P&L audits, broker comparisons, expiry-day win rates, and rule checks with zero API dependency.
- **Strategy Vault (`bot_strategies`):** Pre-loaded with **16 Indian F&O setups** across Trending, Sideways, Volatile, and Expiry Day regimes, complete with historical win-rate matching against logged trades.
- **Bulk Playbook Importer & Conversational Training:** Paste dozens of setups at once (`.md`, `.txt`, `.csv`) or train the bot directly in chat (`save strategy: ...` / `add rule: ...`).
- **Discipline Rule Auditor:** Monitors trades against customizable guardrails (Daily Max Loss cap, Two-Strike Rule, Max Trades/Day, and mandatory Stop-Loss discipline).

### 4. Analytics, Calendar & Mobile-First Experience
- **Interactive Views:** Desk Overview, Monthly P&L Calendar Heatmap, Strategy & Mistake Analytics (`Recharts`), Full Ledger, and Shareable P&L Cards.
- **Mobile-Optimized UI:** Responsive bottom-sheet chat drawer, overflow-safe calendar grid, and zoom-safe form inputs (`16px` mobile inputs with `touch-action: manipulation`).

---

## Architecture Overview

```text
┌──────────────────────────────────────────────────────────┐
│                React 19 + Vite + TypeScript              │
│  (Tailwind CSS · Recharts · SheetJS · Tesseract.js OCR)  │
└──────────────┬───────────────────────────┬───────────────┘
               │                           │
               ▼                           ▼
┌──────────────────────────────┐  ┌────────────────────────┐
│   Vercel Serverless API      │  │   Supabase Cloud       │
│   POST /api/chat             │  │   • Auth (Email/OAuth) │
│   • Groq / Gemini Auto-Model │  │   • PostgreSQL + RLS   │
│   • Server-side API Keys     │  │     - ledger_entries   │
└──────────────────────────────┘  │     - broker_accounts  │
                                  │     - bot_strategies   │
                                  └────────────────────────┘
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, Recharts |
| **Client-Side Ingestion** | SheetJS (`xlsx`), Tesseract.js (OCR), Web Speech API |
| **Backend API** | Vercel Serverless Functions (`/api/chat.ts`) |
| **AI / LLM Providers** | Groq API & Google Gemini API (Dynamic Model Discovery + Offline Quant Engine) |
| **Database & Auth** | Supabase (PostgreSQL, Row Level Security, Email/Password & Google OAuth) |
| **Deployment** | Vercel (Full-Stack Production) & GitHub Actions (Static Backup) |

---

## Database Schema (Supabase)

All tables enforce **Row Level Security (RLS)** scoped strictly to `auth.uid() = user_id`:

- **`broker_accounts`** — Broker balances, capital inflows/outflows, and primary broker status (`Groww`, `Upstox`, `Angel One`, `Zerodha`).
- **`ledger_entries`** — Trade logs, gross P&L, itemized taxes/brokerage, net P&L, strategy tags, mistake tags, and expiry flags.
- **`bot_strategies`** — Custom and pre-seeded trading strategies (`name`, `category`, `market_regime`, `instruments`, `timeframe`, `entry_rules`, `exit_target_rules`, `stop_loss_rules`, `avoid_conditions`, `is_active`).

Run `supabase/schema.sql` in the Supabase SQL Editor to initialize tables and RLS policies.

---

## Local Development Setup

### 1. Clone & Install
```bash
git clone [https://github.com/ankitpareek4955/ArthaDesk.git](https://github.com/ankitpareek4955/ArthaDesk.git)
cd ArthaDesk
npm install
```

### 2. Configure Environment Variables
Create a `.env` file in the project root (see `.env.example`):

```env
# Client-side Supabase Config
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_public_key

# Server-side AI Keys (used by /api/chat on Vercel — never prefix with VITE_)
GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_gemini_api_key
```

### 3. Run Locally
```bash
npm run dev
```

### 4. Production Build Check
```bash
npm run build
```

---

## Deployment (Vercel)

1. Import the repository into [Vercel](https://vercel.com) with Framework Preset **`Vite`**.
2. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `GROQ_API_KEY`, and `GEMINI_API_KEY` under **Project Settings → Environment Variables**.
3. In **Supabase Dashboard → Authentication → URL Configuration**, set:
   - **Site URL:** `https://arthadesk.vercel.app`
   - **Redirect URLs:** `https://arthadesk.vercel.app/**`
4. Push to `main` — Vercel automatically builds the React frontend and deploys `/api/chat` as a serverless function.

---

## Disclaimer

ArthaDesk and ArthaChat are strictly **trading analytics, journaling, and personal risk-management tools**. They do not provide SEBI-registered investment advice, stock tips, or buy/sell recommendations. All trades and risk decisions remain the sole responsibility of the user.

---

## Author

**Ankit Pareek**  
- GitHub: [@ankitpareek4955](https://github.com/ankitpareek4955)