# Hesperia Energy & Trading

Simulated international energy enterprise platform and transversal Quality Assurance
System Under Test (SUT), covering **Oil**, **Gas**, **Power Generation**, **Asset
Management**, **Energy Trading**, supporting corporate functions, and an integrated **QA
Lab**.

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
- **Implemented Capabilities:**
  - Next.js `16.5.0` (App Router), React `19.3.1`, strict TypeScript `6.0.3`, Tailwind CSS `3.4.19` (`Light Precision` UI)
  - PostgreSQL 16 (Neon) persistence + Drizzle ORM (`0.45.4`) schema (53 tables) & migrations (`0000`–`0004`) applied to `hesperia_dev` and `hesperia_test`
  - Pure `precision-kernel` (`src/platform/precision-kernel/`) implementing Spec 15/16/17 currency (`BIGINT` minor units, ISO 4217), Oil VCF (`15 °C` vs `60 °F`), Gas (`Sm³` -> `MMBtu` by batch `PCS/HHV`), Power capacity/overlap, `MTBF`/`MTTR`, `FIXED`/`FLOATING`/`HYBRID` trading pricing, balanced double-entry accounting, procurement estimates, risk scoring, SHA-256 document checksums, and seeded exploratory anomaly determinism
  - Vertical Slice 5: Supply Chain & Logistics (`/api/v1/supply-chain/requisitions`, `.../review`, `purchase-orders`, `.../receive`), Governance (`/api/v1/governance/records` for Risk, HSE & immutable Document Versions), seeded Exploratory Mode (`/api/v1/exploratory/trigger`), QA Executions (`/api/v1/qa-executions`), and Real-Data Reporting/BI (`/api/v1/reports/overview`)
- **Next Milestone:** Stage 9 — Final Acceptance & Polish (full audit against all 20 Specifications, queued UI/UX refinements, and hardening backlog closure).

## Prerequisites & Local Setup (Windows PowerShell)

1. Copy `.env.example` to `.env` and configure `DATABASE_URL`, `TEST_DATABASE_URL`, and `SESSION_SECRET`.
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

## Documentation Index

- `docs/ARCHITECTURE_DECISIONS.md` — Formal log of `APPROVED` vs `IMPLEMENTED` engineering decisions across Stages 1–9.