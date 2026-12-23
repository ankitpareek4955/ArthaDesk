# Contributing to ArthaDesk

Thank you for contributing to ArthaDesk! Please keep changes focused, non-breaking, and aligned with the project's safety and design standards.

---

## 1. Branch & Commit Conventions

- **Branch Naming:**
  - `feat/<short-topic>` — new features or UI enhancements
  - `fix/<short-topic>` — bug fixes or responsive/API patches
  - `docs/<short-topic>` — documentation updates
  - `chore/<short-topic>` — maintenance, templates, or tooling
- **Commit Messages:**
  - Use clear, imperative summaries (e.g., `fix: handle empty margin input in drawer`, `docs: clarify Windows setup steps`).
  - Append `[skip ci]` to documentation-only or metadata-only commits so GitHub Actions does not run redundant deployment or Android APK builds.

---

## 2. Project Guardrails (Non-Negotiable)

- **SEBI-Safe & Non-Advisory:** Never add buy/sell signals, price predictions, strike recommendations, or investment advice anywhere in `src/`, `api/`, or `ml-service/`.
- **Secret Hygiene:** Never commit `.env`, `android/local.properties`, `*.jks`, `*.keystore`, private keys, or API tokens. Server secrets (`GROQ_API_KEY`, `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RELAYER_PRIVATE_KEY`, `ML_ADMIN_KEY`) must **never** use the `VITE_` prefix.
- **P&L Integrity:** Keep capital `DEPOSIT` and `WITHDRAWAL` entries strictly separated from realized `TRADE` P&L and ROI calculations.
- **Responsive Compatibility:** Test layout changes on both desktop (`>= 768px`) and narrow mobile viewports (`360px–430px`) across Light and Dark themes.

---

## 3. Verification Before Opening a Pull Request

1. Run TypeScript checks and both web and mobile builds:
   ```powershell
   npm run typecheck
   npm run build
   npm run build:mobile
   ```
2. If you touched `ml-service/`, verify Python syntax/startup:
   ```powershell
   python -m py_compile ml-service/main.py ml-service/model.py
   ```
3. Inspect `git status` and `git diff` to ensure no unintended files, debug logs, or credentials are staged.
