# Hesperia Energy & Trading

Simulated international energy enterprise platform and transversal Quality Assurance System Under Test (SUT), covering **Oil**, **Gas**, **Power Generation**, **Asset Management**, **Energy Trading**, supporting corporate functions, and an integrated **QA Lab**.

> **Simulation Notice:** All facilities, assets, counterparties, personnel, contracts, operational readings, and financial records in this system are entirely fictional. No real industrial commands, binding contracts, or real financial transactions occur.

---

## Current Project Status

- **Stage 5 — Development Foundation:** `IMPLEMENTED`
- **Stage 6 — Vertical Slice 1 (Causal Operational & QA Core):** `IMPLEMENTED`
- **Implemented Capabilities:**
  - Next.js `16.5.0` (App Router), React `19.3.1`, strict TypeScript `6.0.3`, Tailwind CSS `3.4.19` (`Light Precision` UI)
  - PostgreSQL 16 (Neon) persistence + Drizzle ORM (`0.45.4`) schema (20 tables) & initial migration applied to `hesperia_dev` and `hesperia_test`
  - Pure `precision-kernel` (`src/platform/precision-kernel/`) implementing Spec 15/16/17 currency, industrial unit, capacity propagation, and MTBF/MTTR math
  - Isolated per-visitor workspaces (`workspace_id`), deterministic 12-month telemetry baseline seeder, DB-backed server sessions (`token_hash`), persona switching, RBAC & Separation of Duties (`requester_actor_id !== approver_actor_id`)
  - Transversal command pipeline with `Idempotency-Key` + `request_hash`, optimistic `version` locking, dual append-only `audit_logs` (surviving rollbacks & resets), and anti-lockout QA Lab fault controls (`/api/v1/qa-lab/config`)
  - Vertical Slice 1 causal flow: Asset telemetry (`TAG-COMP01-VIB`) -> SCADA 4-state alarm (`ACTIVE_UNACK` / `ACTIVE_ACK` / `RTN_UNACK` / `NORMAL`) -> Corrective Work Order -> `UNPLANNED` Availability Event -> `OPU-NORTE-01` available capacity (`bpd`) separated from realized production (`bpd`)
- **Next Milestone:** Stage 8 — Vertical Slice 2 (Full Oil movements & VCF `15 °C` / `60 °F`, Gas `Sm³` / `MMBtu`, Power Generation, Preventive Plans, and Simulated Clock `time/advance`).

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
