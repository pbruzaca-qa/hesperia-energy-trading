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
- **Implemented Capabilities:**
  - Next.js `16.5.0` (App Router), React `19.3.1`, strict TypeScript `6.0.3`, Tailwind CSS `3.4.19` (`Light Precision` UI)
  - PostgreSQL 16 (Neon) persistence + Drizzle ORM (`0.45.4`) schema (43 tables) & migrations (`0000`–`0003`) applied to `hesperia_dev` and `hesperia_test`
  - Pure `precision-kernel` (`src/platform/precision-kernel/`) implementing Spec 15/16/17 currency (`BIGINT` minor units, ISO 4217), Oil VCF (`15 °C` vs `60 °F`), Gas (`Sm³` -> `MMBtu` by batch `PCS/HHV`), Power capacity/overlap, `MTBF`/`MTTR`, `FIXED`/`FLOATING`/`HYBRID` trading pricing, and balanced double-entry accounting
  - Vertical Slice 4: Delivery settlements (`/api/v1/finance/settlements`), multi-currency `AR`/`AP` invoices with FX preservation (`/api/v1/finance/invoices`), SoD & financial authority gated issuance (`/api/v1/finance/invoices/[id]/issue`), inbound/outbound payments with counterparty credit release (`/api/v1/finance/payments`), Cost Center Budgets, and balanced double-entry General Ledger
- **Next Milestone:** Stage 8 — Vertical Slice 5 (Supply Chain, Governance: Risk/HSE/Compliance/Documents, Exploratory Mode with reproducible seed, `QA Executions`, and Reporting/BI over real database records).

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