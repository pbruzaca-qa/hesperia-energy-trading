# Hesperis Grid

🌐 **Language:** **English** | [Português (Brasil)](README.pt-BR.md)

[![API & Quality Suite (Vitest)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml)
[![E2E Suite (Playwright)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml)
[![Performance Suite (k6)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml)

**Live Production App:** [https://hesperis-grid.vercel.app](https://hesperis-grid.vercel.app)

Simulated international energy enterprise platform and transversal Quality Assurance
System Under Test (SUT), covering **Oil**, **Gas**, **Power Generation**, **Asset
Management**, **Energy Trading**, **Double-Entry Finance**, **Supply Chain & Governance**,
an integrated **QA Study Hub**, and **Chaos Monkey / QA Lab**.

> **Simulation & Cookie Notice:** All facilities, assets, counterparties, personnel,
> contracts, operational readings, and financial records are entirely fictional.
> Uses only one strictly necessary technical session cookie (`hesperis_session`)
> for isolated workspace persistence — no tracking, ads, or analytics cookies.

## Highlights

- **1-Click Isolated Workspaces:** Automatic deterministic 12-month seed (`53` PostgreSQL tables) per visitor session.
- **4-Layer QA Pyramid:** Unit (`27`), Integration & Negative HTTP (`18`), Playwright E2E (`5` specs), and Grafana `k6` (Smoke, 20-VU Load, and `SELECT ... FOR UPDATE` Contention).
- **Edge & Concurrency Guards:** `pg_advisory_xact_lock` idempotency, `BIGINT` minor-unit precision, CSP/HSTS headers, and bootstrap rate limiting.

## Quick Local Setup (Docker + PowerShell)

1. Copy `.env.example` to `.env` and set a `SESSION_SECRET` with **at least 32 characters**:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Start PostgreSQL 16 (`hesperis_dev` on `55432` & `hesperis_test` on `55433`) and install dependencies:
   ```powershell
   docker compose up -d
   npm ci
   ```
3. Apply Drizzle migrations (`0000`–`0004`) to both databases:
   ```powershell
   npm.cmd run db:migrate
   $env:DRIZZLE_USE_TEST_DB = "true"; npm.cmd run db:migrate; Remove-Item Env:DRIZZLE_USE_TEST_DB
   ```

## Local Quality Gate

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run test:e2e
```

With the production server running (`npm.cmd run start`), execute `k6`:

```powershell
npm.cmd run test:k6:smoke
npm.cmd run test:k6
npm.cmd run test:k6:contention
```

Target a live deployment with `HESPERIS_BASE_URL`:

```powershell
$env:HESPERIS_BASE_URL = "https://hesperis-grid.vercel.app"; npm.cmd run test:k6:smoke; Remove-Item Env:HESPERIS_BASE_URL
```

## Documentation Index

- [`docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore`](./docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore) — Ecosystem origin (**Graias Lab ↔ Graias Fintech ↔ Hesperis Grid**), `@hermes-hesperis`, and ISA-101 / HP-HMI design lore.
- [`docs/ARCHITECTURE_DECISIONS.md`](docs/ARCHITECTURE_DECISIONS.md) — Formal log of engineering decisions across Stages 1–9 and rebranding.
- [`docs/QA_AND_SECURITY.md`](docs/QA_AND_SECURITY.md) — Full implementation status, 4-layer QA pyramid, edge security controls, and `npm audit`.
- [`docs/PRODUCTION_RUNBOOK.md`](docs/PRODUCTION_RUNBOOK.md) — Production operations, Neon Free 6h recovery window, bootstrap guard, and rollback.
- [`README.pt-BR.md`](README.pt-BR.md) — Versão em Português (Brasil).
- [`LICENSE`](LICENSE) — Repository terms (`All Rights Reserved`).
