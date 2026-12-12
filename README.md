# Hesperia Energy & Trading

🌐 **Language:** **English** | [Português (Brasil)](README.pt-BR.md)

[![API & Quality Suite (Vitest)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/api-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/api-suite.yml)
[![E2E Suite (Playwright)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/e2e-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/e2e-suite.yml)
[![Performance Suite (k6)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/performance-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/performance-suite.yml)

**Live Production App:** [https://hesperia-energy-trading.vercel.app](https://hesperia-energy-trading.vercel.app)

Simulated international energy enterprise platform and transversal Quality Assurance
System Under Test (SUT), covering **Oil**, **Gas**, **Power Generation**, **Asset
Management**, **Energy Trading**, supporting corporate functions, an integrated **QA
Study Hub**, and **Chaos Monkey / QA Lab**.

> **Simulation & Cookie Notice:** All facilities, assets, counterparties, personnel,
> contracts, operational readings, and financial records in this system are entirely
> fictional. No real industrial commands, binding contracts, or real financial
> transactions occur. The application uses only one strictly necessary technical session
> cookie (`hesperia_session`) for isolated workspace persistence — no tracking, ads,
> or analytics cookies.

## Current Project Status

- **Stage 5 — Development Foundation:** `IMPLEMENTED`
- **Stage 6 — Vertical Slice 1 (Causal Operational & QA Core):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 2 (Full Oil VCF, Gas, Power, Preventive & Simulated Clock):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 3 (Energy Trading, Concurrent Scheduling & Delivery):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 4 (Finance: Settlement, Billing, Payments, General Ledger, FX & Budgets):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 5 (Supply Chain, Governance, Exploratory Mode, QA Executions & Reporting/BI):** `IMPLEMENTED`
- **Stage 9 — Hardening, Automated QA Pyramid & CI/CD:** `IMPLEMENTED` (`Light Precision` UI, Kibisis SVG identity, 7-section `QA Study Hub`, `Chaos Monkey` with `staleBalanceSimulation`, atomic `pg_advisory_xact_lock` idempotency, 32-char `SESSION_SECRET` guard, full HTTP route-level negative test coverage, 20-VU `k6` load & contention suites, reproducible Docker PostgreSQL setup, and GitHub Actions CI workflows).
- **Production Launch Hardening & Refinement (`v1.0.2`–`v1.0.3`):** `IMPLEMENTED` (HTTP security headers in `next.config.ts`, custom `500` error boundary without stack exposure, production rate limiting & 7-day TTL cleanup for `POST /api/v1/session/bootstrap`, Open Graph / Apple icon / `robots.txt` / `sitemap.xml`, `SiteFooter` with cookie notice, WCAG AA `#0369A1` brand contrast, lazy-loaded `WorkspaceShell`, `LICENSE`, bilingual README, and `docs/PRODUCTION_RUNBOOK.md`).

## Automated QA Pyramid & CI/CD

The repository ships with a complete 4-layer automated verification suite and three dedicated GitHub Actions workflows under `.github/workflows/`:

- **API & Quality Suite (`api-suite.yml`):**
  - `npm run typecheck` (`tsc --noEmit`) & `npm run lint` (`eslint .`)
  - **Unit (`npm run test:unit`):** 7 files, 27 tests (precision kernel, capacity kernel, thermal VCF, finance/FX, envelope/SHA-256).
  - **Integration & HTTP Routes (`npm run test:integration`):** 8 files, 18 tests against PostgreSQL 16 (atomic concurrent idempotency, `SELECT ... FOR UPDATE`, dual-audit rollback survival, RBAC/SoD, cross-workspace isolation, negative HTTP routes across Slices 1–5, and QA Lab anti-lockout).
- **E2E Suite (`e2e-suite.yml`):**
  - **Playwright (`npm run test:e2e`):** 5 full-stack specs (`tests/e2e/slice1.spec.ts`–`slice5.spec.ts`) in headless Chromium against `next start` + PostgreSQL 16.
- **Performance & Contention Suite (`performance-suite.yml`):**
  - **Smoke (`npm run test:k6:smoke`):** health, isolated workspace bootstrap, and snapshot read (`tests/k6/smoke.js`).
  - **Load (`npm run test:k6`):** 3 concurrent scenarios (Read / Write + Idempotent Replay / Burst, 20 peak VUs) with per-endpoint `p95` and `p99` thresholds (`tests/k6/load.js`).
  - **Contention (`npm run test:k6:contention`):** 5 concurrent VUs competing on `POST /api/v1/schedules` (`SELECT ... FOR UPDATE`) with zero `5xx` errors (`tests/k6/contention.js`).

## Security & Production Edge Controls

- **HTTP Security Headers (`next.config.ts`):** `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and production-gated `Strict-Transport-Security`.
- **Bootstrap Abuse Protection (`src/platform/auth/bootstrap-guard.ts`):** Per-IP sliding window (`20` bootstraps / 15 min) + global DB circuit breaker (`250` workspaces / 15 min) + opportunistic 7-day TTL cleanup of abandoned workspaces in Vercel production.
- **Dependency Audit (`npm audit`):** `0` critical and `0` high runtime vulnerabilities (`4` moderate dev-only transitive alerts inside `drizzle-kit`'s `esbuild` CLI dependency, without production runtime exposure).

## Prerequisites & Reproducible Local Setup (Docker + Windows PowerShell)

1. **Prerequisites:** Node.js 20+ (LTS), npm, and Docker Desktop (or PostgreSQL 16+). *(Optional: Grafana `k6` for load/smoke/contention scripts).*
2. **Environment configuration:**
   Copy `.env.example` to `.env` and ensure `SESSION_SECRET` has **at least 32 characters**:
   ```powershell
   Copy-Item .env.example .env
   ```
3. **Start PostgreSQL 16 containers (`hesperia_dev` on port `55432` & `hesperia_test` on port `55433`):**
   ```powershell
   docker compose up -d
   docker compose ps
   ```
4. **Install exact dependencies:**
   ```powershell
   npm ci
   ```
5. **Apply Drizzle ORM migrations (`0000`–`0004`, 53 tables) to both databases:**
   ```powershell
   npm.cmd run db:migrate
   $env:DRIZZLE_USE_TEST_DB = "true"; npm.cmd run db:migrate; Remove-Item Env:DRIZZLE_USE_TEST_DB
   ```
   *(Linux/macOS bash: `npm run db:migrate && DRIZZLE_USE_TEST_DB=true npm run db:migrate`)*
6. **Baseline Seed (`src/platform/seed/workspace-baseline.ts`):**
   Each visitor workspace is automatically seeded deterministically with a 12-month baseline on `POST /api/v1/session/bootstrap` (or automatically upon clicking **Enter Workspace** in the UI).

## Local Quality Gate & Verification

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run test:e2e
```

With the production server running (`npm.cmd run start`), run the `k6` suites:

```powershell
npm.cmd run test:k6:smoke
npm.cmd run test:k6
npm.cmd run test:k6:contention
```

## Documentation Index

- [`docs/ARCHITECTURE_DECISIONS.md`](docs/ARCHITECTURE_DECISIONS.md) — Formal log of `APPROVED` vs `IMPLEMENTED` engineering decisions across Stages 1–9 and production hardening.
- [`docs/PRODUCTION_RUNBOOK.md`](docs/PRODUCTION_RUNBOOK.md) — Production operations, Neon Free 6-hour recovery window, bootstrap protection, and rollback runbook.
- [`README.pt-BR.md`](README.pt-BR.md) — Versão em Português (Brasil) desta documentação.
- [`LICENSE`](LICENSE) — Repository usage terms (`All Rights Reserved`).