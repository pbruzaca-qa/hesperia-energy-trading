# Hesperia Energy & Trading

Simulated international energy enterprise platform and transversal Quality Assurance System Under Test (SUT), covering **Oil**, **Gas**, **Power Generation**, **Asset Management**, **Energy Trading**, supporting corporate functions, and an integrated **QA Lab**.

> **Simulation Notice:** All facilities, assets, counterparties, personnel, contracts, operational readings, and financial records in this system are entirely fictional. No real industrial commands, binding contracts, or real financial transactions occur.

---

## Current Project Status

- **Stage 5 — Development Foundation:** `IMPLEMENTED`
- **Stage 6 — Vertical Slice 1 (Causal Operational & QA Core):** `IMPLEMENTED`
- **Stage 8 — Vertical Slice 2 (Full Oil VCF, Gas, Power, Preventive & Simulated Clock):** `IMPLEMENTED`
- **Implemented Capabilities:**
  - Next.js `16.5.0` (App Router), React `19.3.1`, strict TypeScript `6.0.3`, Tailwind CSS `3.4.19` (`Light Precision` UI)
  - PostgreSQL 16 (Neon) persistence + Drizzle ORM (`0.45.4`) schema (29 tables) & migrations (`0000` + `0001`) applied to `hesperia_dev` and `hesperia_test`
  - Pure `precision-kernel` (`src/platform/precision-kernel/`) implementing Spec 15/16/17 currency, industrial conversions, Oil VCF (`15 °C` vs `60 °F`), Gas composition & batch `PCS/HHV` (`Sm³` → `MMBtu`), Power capacity/overlap & thermal-only efficiency, and `MTBF`/`MTTR`
  - Isolated per-visitor workspaces (`workspace_id`), 12-month telemetry baseline seeder, DB-backed server sessions (`token_hash`), RBAC/SoD, dual append-only `audit_logs`, and anti-lockout QA Lab fault controls
  - Vertical Slice 2 domains: Oil storage/movements (`/api/v1/oil/movements`), Dry Gas streams/movements (`/api/v1/gas/movements`), Power generation & reservations (`/api/v1/power/generation`, `/api/v1/power/reservations`), Asset inspections (`/api/v1/maintenance/inspections`), and selective Simulated Clock (`/api/v1/time/advance`) triggering due preventive plans
- **Next Milestone:** Stage 8 — Vertical Slice 3 (Energy Trading, Scheduling, Concurrent Allocation with `SELECT ... FOR UPDATE`, and Grafana `k6` load tests).

---

## Prerequisites & Local Setup (Windows PowerShell)

1. Copy `.env.example` to `.env` and configure:
   - `DATABASE_URL` (Neon Postgres 16 development database: `hesperia_dev`)
   - `TEST_DATABASE_URL` (Neon Postgres 16 isolated test database: `hesperia_test`)
   - `SESSION_SECRET` (random 32+ character hex secret)

2. Install exact dependencies:

```powershell
npm.cmd install
```

3. Run local checks:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run build
npm.cmd run test:e2e
```

---

## Documentation Index

- `docs/ARCHITECTURE_DECISIONS.md` — Formal log of `APPROVED` vs `IMPLEMENTED` engineering decisions across Stages 1–8.