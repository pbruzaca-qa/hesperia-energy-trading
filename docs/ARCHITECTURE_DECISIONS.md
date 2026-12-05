# Hesperia Energy & Trading — Architecture & Engineering Decisions Log

Status legend:
- `PROPOSED`: Proposed, awaiting project owner approval.
- `APPROVED`: Approved by project owner, pending implementation.
- `IMPLEMENTED`: Approved, implemented in code, and verified.

## Stage 1 — Document Review
- **Status:** `IMPLEMENTED` (Completed)
- **Reference Source:** `Hesperia Energy & Trading — Documento Mestre Consolidado` (20 Specifications, Dec 1, 2026).

## Stage 2 — Technical Architecture
- **2.1 Stack, Durable Persistence & Workspace Isolation** — `IMPLEMENTED` *(Slices 1–5 scope)*
- **2.2 Four-Layer Modular Architecture & Transversal Pipeline** — `IMPLEMENTED`
- **2.3 Server-Side Session, Persona Switching, RBAC/SoD & Visitor vs. Actor Audit** — `IMPLEMENTED`
- **2.4 Bi-Temporal Model, Selective Clock Advance, Exploratory Mode & QA Lab** — `IMPLEMENTED` *(QA Lab fault controls, selective `time/advance`, and reproducible seeded Exploratory Mode implemented)*

## Stage 3 — Domain & Data Modeling
- **3.1** Platform core (`53` tables across migrations `0000`–`0004` applied to `hesperia_dev` and `hesperia_test`) — `IMPLEMENTED`
- **3.2** `assets` domain — `IMPLEMENTED`
- **3.3** `oil`, `gas`, `power` domains — `IMPLEMENTED`
- **3.4** `trading` & `finance` domains — `IMPLEMENTED`
- **3.5** Corporate support (`supply-chain`: suppliers, spare parts, PR/PO, goods receipts & logistics; `governance`: risk, HSE, compliance, versioned documents; real-data `Reporting/BI`) — `IMPLEMENTED`

## Stage 4 — API & Process Design
- **4.1** Versioned `/api/v1/*` + `/api/health`, envelopes, anti-enumeration `404`, `Idempotency-Key`, `expectedVersion` (`409`), `422` validation, correlation & QA headers — `IMPLEMENTED`
- **4.2** Platform contracts (`session/bootstrap`, `session/actor`, `workspace/reset`, `qa-lab/config`, `audit-logs`, `time/advance`, `exploratory/trigger`, `qa-executions`) — `IMPLEMENTED`
- **4.3** Operational contracts — `IMPLEMENTED`
- **4.4** Commercial, Financial & Corporate support contracts (`trading/*`, `schedules/*`, `finance/*`, `supply-chain/*`, `governance/records`, `reports/overview`) + Workflows C, D & E — `IMPLEMENTED`

## Stage 5 — Development Foundation
- **Status:** `IMPLEMENTED` (Next.js `16.5.0`, React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `3.4.19`, Neon PostgreSQL 16, `precision-kernel`, Light Precision shell).

## Stage 6, Stage 8 & Stage 9 — Vertical Slice Roadmap
- **Slice 1 (`IMPLEMENTED`):** Core Platform + critical Asset telemetry/alarm -> corrective work order & availability event -> Oil unit capacity impact + protected Reset + QA Lab + Unit/Integration/E2E verification.
- **Slice 2 (`IMPLEMENTED`):** Full Oil VCF (`15 °C` ↔ `60 °F`), Gas (`Sm³`, composition, batch `PCS/HHV`, `MMBtu`), Power Generation (separated metrics, thermal-only efficiency, MW/MWh overlap reservations), Asset Inspections, Preventive Plans & Selective Simulated Clock (`time/advance`) + Unit/Integration/E2E verification.
- **Slice 3 (`IMPLEMENTED`):** Energy Trading (`FIXED`/`FLOATING`/`HYBRID`), Counterparty credit limits, SoD + financial authority limits, Concurrent Allocation (`SELECT ... FOR UPDATE`), Physical Delivery & Deviation tracking + Grafana `k6` scripts (`tests/k6/`) + Unit/Integration/E2E verification.
- **Slice 4 (`IMPLEMENTED`):** Finance (`Settlement -> Invoice -> Payments -> Balanced Double-Entry General Ledger` in `BIGINT` minor units + `FX` multi-currency preservation + `Cost Center Budgets` + SoD/approval limits) + Unit/Integration/E2E verification.
- **Slice 5 (`IMPLEMENTED`):** Supply Chain & Logistics (`PR -> SoD -> PO -> Goods Receipt`), Governance (`Risk`, `HSE`, `Compliance`, `Document Versioning`), Seeded Exploratory Mode, `QA Executions`, and Real-Data `Reporting/BI` (`MTBF`/`MTTR`, Ledger, Inventory) + Unit/Integration/E2E verification.
- **Stage 9 (`APPROVED`):** Final Acceptance against all 20 Specifications + queued UI/UX refinements and hardening backlog.