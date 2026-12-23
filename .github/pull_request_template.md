## Summary
Briefly describe what changed and why.

## Scope
- [ ] Frontend (`src/`)
- [ ] Serverless API (`api/`)
- [ ] ML Microservice (`ml-service/`)
- [ ] Blockchain (`blockchain/`)
- [ ] Documentation / Metadata (`docs/`, `README.md`, `.github/`)

## Verification Checklist
- [ ] `npm run typecheck` passed
- [ ] `npm run build` passed (`dist/` + `dist/404.html`)
- [ ] `npm run build:mobile` passed (`vite build --base=./`)
- [ ] Verified in both Light Mode and Dark Mode
- [ ] Verified mobile responsiveness (`360px–430px`) with zero horizontal overflow
- [ ] Confirmed no `.env`, keystores, or server secrets are staged (`git status`)
- [ ] Confirmed changes preserve SEBI-safe / non-advisory boundaries
