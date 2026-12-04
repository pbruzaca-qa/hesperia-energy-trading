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
- **2.1 Stack, Durable Persistence & Workspace Isolation** — `IMPLEMENTED` *(Slices 1–2 scope)*
- **2.2 Four-Layer Modular Architecture & Transversal Pipeline** — `IMPLEMENTED`
- **2.3 Server-Side Session, Persona Switching, RBAC/SoD & Visitor vs. Actor Audit** — `IMPLEMENTED`
- **2.4 Bi-Temporal Model, Selective Clock Advance, Exploratory Mode & QA Lab** — `APPROVED` *(QA Lab fault controls `IMPLEMENTED` in Slice 1; selective `/api/v1/time/advance` `IMPLEMENTED` in Slice 2; Exploratory Mode scheduled for Slice 5)*

## Stage 3 — Domain & Data Modeling
- **3.1** Platform core (`29` tables across migrations `0000` + `0001` applied to `hesperia_dev` and `hesperia_test`) — `IMPLEMENTED`
- **3.2** `assets` domain (`facilities`, `assets`, `telemetry_points`/`readings`, partial unique open alarm index + `alarm_events`, `work_orders` with DB SoD check, `asset_availability_events`, `inspections`, `preventive_plans`) — `IMPLEMENTED`
- **3.3** `oil` (`oil_production_units`, `oil_tanks`, `oil_movements` with VCF `15 °C` vs `60 °F`), `gas` (`gas_streams`, `gas_movements` at `15 °C / 101.325 kPa / DRY` with batch `PCS/HHV`), `power` (`power_units`, `power_generation_records`, `power_capacity_reservations`) — `IMPLEMENTED`
- **3.4** `trading` & `finance` domains — `APPROVED` *(scheduled for Slice 3 & Slice 4)*
- **3.5** Corporate support (`supply-chain`, `governance`, `Reporting/BI`) — `APPROVED` *(scheduled for Slice 5)*

## Stage 4 — API & Process Design
- **4.1** Versioned `/api/v1/*` + `/api/health`, `{ data, meta }` / `{ error, meta }` envelopes, anti-enumeration `404`, `Idempotency-Key` + `request_hash`, `expectedVersion` (`409`), `422` server validation, correlation & QA headers — `IMPLEMENTED`
- **4.2** Platform contracts (`session/bootstrap`, `session/actor`, `workspace/reset`, `qa-lab/config`, `audit-logs`, `time/advance`) — `IMPLEMENTED` *(Slice 1–2 scope; `exploratory/trigger` `APPROVED` for Slice 5)*
- **4.3** Operational contracts (`telemetry`, `alarms/[id]/transition`, `work-orders`, `oil/movements`, `gas/movements`, `power/generation`, `power/reservations`, `maintenance/inspections`) — `IMPLEMENTED`
- **4.4** Commercial/Financial/Corporate contracts — `APPROVED` *(scheduled for Slices 3–5)*

## Stage 5 — Development Foundation
- **Status:** `IMPLEMENTED` (Next.js `16.5.0`, React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `3.4.19`, Neon PostgreSQL 16, `precision-kernel`, Light Precision shell).

## Stage 6 & Stage 8 — Vertical Slice Roadmap
- **Slice 1 (`IMPLEMENTED`):** Core Platform + critical Asset telemetry/alarm -> corrective work order & availability event -> Oil unit capacity impact + protected Reset + QA Lab + Unit/Integration/E2E verification.
- **Slice 2 (`IMPLEMENTED`):** Full Oil (`oil_tanks`, `oil_movements`, VCF `15 °C` ↔ `60 °F`), Gas (`Sm³`, composition, batch `PCS/HHV`, `MMBtu`), Power Generation (separated metrics, thermal-only efficiency, MW/MWh overlap reservations), Asset Inspections, Preventive Plans & Selective Simulated Clock (`time/advance`) + Unit/Integration/E2E verification.
- **Slice 3 (`APPROVED`):** Energy Trading, Scheduling, Concurrent Allocation (`SELECT ... FOR UPDATE`) + Grafana `k6`.
- **Slice 4 (`APPROVED`):** Finance (`Settlement -> Invoice -> Payments -> General Ledger` + `FX` + `Budgets`).
- **Slice 5 (`APPROVED`):** Supply Chain, Governance, Exploratory Mode, QA Executions, Reporting/BI + Stage 9 Acceptance.