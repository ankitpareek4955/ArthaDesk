# TradeLedger IN — Multi-Broker Indian F&O + Equity Trading Ledger

**TradeLedger IN** is a full-stack Indian Stock Market (F&O + Equity) Multi-Broker Trading Ledger & Capital Management dashboard that unifies **Groww (Primary Account)**, **Upstox**, **Angel One**, and **Zerodha** into a single balanced ledger backed by **Supabase (PostgreSQL + Auth + RLS + Edge Functions)**.

---

## Key Features

- **Groww-First Multi-Broker Hierarchy:** Top-level global switcher pinned with **Groww (Primary)** first (`[Groww (Primary) | All Brokers Combined | Upstox | Angel One | Zerodha]`), and all quick-log modals pre-selected to Groww.
- **Balanced Capital vs. Trading P&L:** Strictly separates `Net Deposited Capital (Deposits - Withdrawals)` from `Net Realized P&L (Gross P&L - Brokerage & Taxes)` so capital flows never distort trading ROI or win rate.
- **Interactive Day-Wise Calendar & NSE/BSE Holiday Tracker:** Color-coded monthly cells (Green profit, Red loss, Amber NSE/BSE holidays, Gray weekends, Indigo dot for deposits/withdrawals) + Day Detail Drawer with **Auto-estimate Groww Charges** (₹20/order + STT + Exchange Txn + SEBI + Stamp Duty + 18% GST).
- **Broker-Wise Capital & Performance Matrix:** Prominent Groww Primary Desk spotlight (balance, editable margin utilized, free margin, today's P&L) + 4 side-by-side broker comparison cards.
- **Unified Chronological Running Balance Ledger:** Searchable, filterable table calculating exact per-broker and combined running balances chronologically.
- **Visual Analytics:** Combined Equity Curve (with optional individual broker curve overlays), Monthly Net P&L Bar Chart, and Segment/Broker Contribution Breakdowns.
- **Groww API Sync, Report Importers & Backup:**
  - `sync-groww` Supabase Edge Function + modular stubs for `sync-upstox`, `sync-angelone`, and `sync-zerodha`.
  - Drag-and-drop parser for **Groww F&O P&L / Stocks P&L `.xlsx`** and CSV reports from **Zerodha Console**, **Upstox**, and **Angel One** with duplicate detection.
  - One-click **JSON Backup/Restore** and **CSV Export**.
- **Instant Guest/Demo Mode:** Pre-loaded realistic multi-broker Indian F&O + Equity sample data in `localStorage` so you can explore the dashboard before connecting Supabase.

---

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Lucide Icons, Recharts, SheetJS (`xlsx`), `@supabase/supabase-js`
- **Backend:** Supabase PostgreSQL, Row Level Security (RLS), Supabase Auth (Email/Password + Google OAuth), Deno Edge Functions

---

## 1. Local Setup

```bash
git clone <your-github-repo-url>
cd ArthaDesk
npm install
cp .env.example .env
```

Fill in `.env` (optional — leaving `.env` unset runs the app in **Guest Demo Mode**):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Start the dev server:

```bash
npm run dev
```

---

## 2. Supabase Database & Auth Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, paste the full contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - Creates `public.broker_accounts` and `public.ledger_entries`.
   - Enables strict RLS policies (`auth.uid() = user_id`) for `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
   - Adds the `on_auth_user_created_seed_brokers` trigger so every new signup automatically receives **Groww (`is_primary = true`)**, **Upstox**, **Angel One**, and **Zerodha**.
3. *(Optional)* Enable **Google OAuth** under **Authentication → Providers → Google**, and add your local/production URLs to **Authentication → URL Configuration → Redirect URLs**.

---

## 3. Supabase Edge Functions (Groww Trade API Sync)

Install the [Supabase CLI](https://supabase.com/docs/guides/cli), link your project, set your broker token securely in **Supabase Secrets** (never in frontend `.env`), and deploy:

```bash
supabase login
supabase link --project-ref your-project-ref

# Store Groww Trade API token securely in Supabase Secrets
supabase secrets set GROWW_ACCESS_TOKEN=your_groww_trade_api_token

# Deploy Groww sync + secondary broker stubs
supabase functions deploy sync-groww
supabase functions deploy sync-upstox
supabase functions deploy sync-angelone
supabase functions deploy sync-zerodha
```

---

## 4. GitHub Pages & Vercel Deployment

### GitHub Pages (Included CI/CD)
1. Push this repository to GitHub (`main` branch).
2. In GitHub **Settings → Secrets and variables → Actions**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. In **Settings → Pages**, set **Source** to **GitHub Actions**.
4. Every push to `main` triggers [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), builds with `postbuild` copying `dist/index.html` → `dist/404.html` for SPA routing, and deploys automatically.

### Vercel (Alternative)
1. Import the GitHub repository into [Vercel](https://vercel.com).
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Project Environment Variables (`VITE_BASE_PATH` = `/`).
3. Deploy (`npm run build` outputs to `dist/`).
