# Hesperia Energy & Trading — Architecture & Engineering Decisions Log

Status legend:
- `PROPOSED`: Proposed, awaiting project owner approval.
- `APPROVED`: Approved by project owner, pending implementation.
- `IMPLEMENTED`: Approved, implemented in code, and verified.

---

## Stage 1 — Document Review
- **Status:** `IMPLEMENTED` (Completed)
- **Reference Source:** `Hesperia Energy & Trading — Documento Mestre Consolidado` (20 Specifications, Dec 1, 2026).

## Stage 2 — Technical Architecture
- **2.1 Stack, Durable Persistence & Workspace Isolation** — `IMPLEMENTED` *(Slices 1–3 scope)*
- **2.2 Four-Layer Modular Architecture & Transversal Pipeline** — `IMPLEMENTED`
- **2.3 Server-Side Session, Persona Switching, RBAC/SoD & Visitor vs. Actor Audit** — `IMPLEMENTED`
- **2.4 Bi-Temporal Model, Selective Clock Advance, Exploratory Mode & QA Lab** — `APPROVED` *(QA Lab fault controls & selective `time/advance` `IMPLEMENTED`; Exploratory Mode scheduled for Slice 5)*

## Stage 3 — Domain & Data Modeling
- **3.1** Platform core (`34` tables across migrations `0000`, `0001`, `0002` applied to `hesperia_dev` and `hesperia_test`) — `IMPLEMENTED`
- **3.2** `assets` domain — `IMPLEMENTED`
- **3.3** `oil`, `gas`, `power` domains — `IMPLEMENTED`
- **3.4** `trading` (`counterparties`, `market_indices`, `contracts`, `trades`, `schedules`) `IMPLEMENTED`; `finance` (`settlements`, `invoices`, `payments`, `journal_entries`, `budgets`) `APPROVED` for Slice 4
- **3.5** Corporate support (`supply-chain`, `governance`, `Reporting/BI`) — `APPROVED` *(scheduled for Slice 5)*

## Stage 4 — API & Process Design
- **4.1** Versioned `/api/v1/*` + `/api/health`, envelopes, anti-enumeration `404`, `Idempotency-Key`, `expectedVersion` (`409`), `422` validation, correlation & QA headers — `IMPLEMENTED`
- **4.2** Platform contracts (`session/bootstrap`, `session/actor`, `workspace/reset`, `qa-lab/config`, `audit-logs`, `time/advance`) — `IMPLEMENTED` *(`exploratory/trigger` `APPROVED` for Slice 5)*
- **4.3** Operational contracts — `IMPLEMENTED`
- **4.4** Commercial contracts (`trading/trades`, `trading/trades/[id]/review`, `trading/indices/[id]/quote`, `schedules`, `schedules/[id]/deliver`) + Workflows C & D `IMPLEMENTED`; Financial & Corporate contracts (`Settlement -> Invoice -> Payment -> Double-Entry Ledger`, `supply-chain`, `governance`, `reports`) `APPROVED` for Slices 4–5

## Stage 5 — Development Foundation
- **Status:** `IMPLEMENTED` (Next.js `16.5.0`, React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `3.4.19`, Neon PostgreSQL 16, `precision-kernel`, Light Precision shell).

## Stage 6 & Stage 8 — Vertical Slice Roadmap
- **Slice 1 (`IMPLEMENTED`):** Core Platform + critical Asset telemetry/alarm -> corrective work order & availability event -> Oil unit capacity impact + protected Reset + QA Lab + Unit/Integration/E2E verification.
- **Slice 2 (`IMPLEMENTED`):** Full Oil VCF (`15 °C` ↔ `60 °F`), Gas (`Sm³`, composition, batch `PCS/HHV`, `MMBtu`), Power Generation (separated metrics, thermal-only efficiency, MW/MWh overlap reservations), Asset Inspections, Preventive Plans & Selective Simulated Clock (`time/advance`) + Unit/Integration/E2E verification.
- **Slice 3 (`IMPLEMENTED`):** Energy Trading (`FIXED`/`FLOATING`/`HYBRID`), Counterparty credit limits, SoD + financial authority limits, Concurrent Allocation (`SELECT ... FOR UPDATE`), Physical Delivery & Deviation tracking + Grafana `k6` scripts (`tests/k6/`) + Unit/Integration/E2E verification.
- **Slice 4 (`APPROVED`):** Finance (`Settlement -> Invoice -> Payments -> General Ledger` + `FX` + `Budgets`).
- **Slice 5 (`APPROVED`):** Supply Chain, Governance, Exploratory Mode, QA Executions, Reporting/BI + Stage 9 Acceptance.