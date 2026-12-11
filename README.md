# Hesperia Energy & Trading

Simulated international energy enterprise platform and transversal Quality Assurance
System Under Test (SUT), covering **Oil**, **Gas**, **Power Generation**, **Asset
Management**, **Energy Trading**, supporting corporate functions, an integrated **QA
Study Hub**, and **Chaos Monkey / QA Lab**.

> **Simulation Notice:** All facilities, assets, counterparties, personnel, contracts,
> operational readings, and financial records in this system are entirely fictional. No real
> industrial commands, binding contracts, or real financial transactions occur.

## Current Project Status

- **Stage 5 — Development Foundation:** `IMPLEMENTED`
- **Stage 6 — Vertical Slice 1 (Causal Operational & QA Core):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 2 (Full Oil VCF, Gas, Power, Preventive & Simulated Clock):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 3 (Energy Trading, Concurrent Scheduling & Delivery):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 4 (Finance: Settlement, Billing, Payments, General Ledger, FX & Budgets):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 5 (Supply Chain, Governance, Exploratory Mode, QA Executions & Reporting/BI):** `IMPLEMENTED`
- **Stage 9 — Final Acceptance & Polish:** In final review (`Light Precision` UI, geometric brand identity, 7-section `QA Study Hub`, `Chaos Monkey` integration with `staleBalanceSimulation`, hardened `command-pipeline`, 32-char `SESSION_SECRET` guard, and reproducible Docker PostgreSQL setup).

## Prerequisites & Reproducible Local Setup (Docker + Windows PowerShell)

1. **Prerequisites:** Node.js 20+ (LTS), npm, and Docker Desktop (or PostgreSQL 16+). *(Optional: Grafana `k6` for load/smoke scripts).*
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
   Each visitor workspace is automatically seeded deterministically with a 12-month baseline on `POST /api/v1/session/bootstrap` (or by clicking **Enter Workspace → Initialize Isolated Workspace** in the UI).

## Local Quality Gate & Verification

Run sequentially in PowerShell:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run test:e2e
```

With the production server running (`npm.cmd run start`), run `k6` smoke & load checks:

```powershell
npm.cmd run test:k6:smoke
npm.cmd run test:k6
```

## Documentation Index

- `docs/ARCHITECTURE_DECISIONS.md` — Formal log of `APPROVED` vs `IMPLEMENTED` engineering decisions across Stages 1–9.
