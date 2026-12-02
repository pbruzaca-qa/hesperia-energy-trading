# Hesperia Energy & Trading

Simulated international energy enterprise platform and transversal Quality Assurance System Under Test (SUT), covering **Oil**, **Gas**, **Power Generation**, **Asset Management**, **Energy Trading**, supporting corporate functions, and an integrated **QA Lab**.

> **Simulation Notice:** All facilities, assets, counterparties, personnel, contracts, operational readings, and financial records in this system are entirely fictional. No real industrial commands, binding contracts, or real financial transactions occur.

---

## Current Project Status

- **Stage:** Stage 5 — Development Foundation (`IMPLEMENTED`)
- **Implemented Capabilities:**
  - Next.js `16.5.0` (App Router), React `19.3.1`, strict TypeScript `6.0.3`, Tailwind CSS `3.4.19` (`Light Precision` base layout)
  - PostgreSQL 16 (Neon) connection pool + Drizzle ORM (`0.45.4`) entrypoint
  - `GET /api/health` live database connectivity probe
  - Pure `precision-kernel` (`src/platform/precision-kernel/`) implementing Spec 15 industrial unit conversions and Spec 16 ISO 4217 integer minor currency math, verified by Vitest (`7/7` unit tests)
- **Next Milestone:** Stage 6 — Vertical Slice 1 (isolated per-visitor workspace + 12-month baseline, DB-backed sessions & RBAC/SoD, Asset telemetry/alarm to Oil capacity causal impact, protected reset, and QA Lab fault injection).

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
npm.cmd run build
npm.cmd run dev
```

---

## Documentation Index

- `docs/ARCHITECTURE_DECISIONS.md` — Formal log of `APPROVED` vs `IMPLEMENTED` engineering decisions across Stages 1–8.