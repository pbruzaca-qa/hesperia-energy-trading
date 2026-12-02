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
- **2.1 Stack, Durable Persistence & Workspace Isolation** — `APPROVED` *(Foundation `IMPLEMENTED` in Block 5A/5B)*
  - Modular monolith: Next.js 16 App Router, React 19, TypeScript (`strict: true`), Tailwind CSS, PostgreSQL 16 (Neon), Drizzle ORM, Zod.
  - Logical per-visitor workspace isolation (`workspace_id`), 12-month historical baseline, transactional individual reset.
- **2.2 Four-Layer Modular Architecture & Transversal Pipeline** — `APPROVED`
  - Unidirectional layers: `UI / API Transport` -> `Transversal Command Pipeline` -> `Application Workflows` -> `Bounded Domains` + `Platform Core`.
  - Dual audit trail: same ACID transaction for completed actions; independent transaction surviving rollback for rejected/failed attempts.
  - Transversal enforcement (RBAC, isolation, idempotency, audit) across all commands, including inter-module invocations.
- **2.3 Server-Side Session, Persona Switching, RBAC/SoD & Visitor vs. Actor Audit** — `APPROVED`
  - Random server session stored as `token_hash` in PostgreSQL; cookie `HttpOnly`, `Secure` (HTTPS/prod), `SameSite=Lax`.
  - Audit preserves both human/automation session controller (`session_id`) and fictional employee (`actor_id`).
  - Server-side SoD (`requester_actor_id !== approver_actor_id`) and financial/criticality threshold checks; QA test-token provisioning strictly isolated from production.
- **2.4 Bi-Temporal Model, Selective Clock Advance, Exploratory Mode & QA Lab** — `APPROVED`
  - `simulated_at` (company history) vs `recorded_at` (system audit UTC).
  - Explicit clock advance evaluates only due events up to target time, preserving per-event transactional integrity.
  - Formal separation between `Exploratory Mode` (domain anomalies with reproducible `seed`) and `QA Lab` (workspace-scoped technical fault injection). `Bypass Client Validation` never disables server validation.

## Stage 3 — Domain & Data Modeling (`APPROVED`)
- **3.1** Platform core (`workspaces` with `reset_epoch`, `workspace_temporal_events`, `departments`, `roles`, normalized `role_permissions`, `actors`, `sessions`, append-only `audit_logs`, `idempotency_records` partial unique index, `qa_fault_configs`, `qa_executions`, optimistic `version`).
- **3.2** `assets` domain (`facilities`, acyclic `assets`, `telemetry_points`/`readings` with 5 quality classes, 4-state SCADA `alarms` preserving re-activation history, inspections, plans, work orders, overlap-safe `asset_availability_events`, `MTBF`/`MTTR` with explicit zero handling).
- **3.3** `oil`, `gas`, `power` domains (`NUMERIC` physical precision, density/VCF thermal conversion between `15 °C` and `60 °F`, gas `15 °C / 101.325 kPa / DRY` with batch `PCS/HHV`, physical traceability via movement history, separate availability/utilization/capacity factor/thermal-only efficiency, simultaneous `MW`/`MWh`/overlap validation).
- **3.4** `trading` & `finance` domains (`counterparties`, `market_indices`, `contracts`, `trades`, `schedules`, `fx_rates`, `settlements`, `invoices`, `payments`, double-entry `journal_entries`/`journal_lines` in `BIGINT` minor currency units with ISO 4217, `budgets`).
- **3.5** Corporate support (`supply-chain`, `governance`: risk, HSE, compliance, versioned `documents`), real-data `Reporting/BI`, and deterministic 12-month `WorkspaceBaselineSeeder`.

## Stage 4 — API & Process Design (`APPROVED`)
- **4.1** Versioned `/api/v1/*` + `/api/health`, `{ data, meta }` / `{ error, meta }` envelopes, anti-enumeration `404` across workspaces, `Idempotency-Key` + `request_hash` (`409` on mismatch), `expectedVersion` (`409`), `422` server validation, `X-Hesperia-Correlation-Id` and `X-Hesperia-QA-Injected`.
- **4.2** Platform contracts (session bootstrap/actor switch, RBAC-protected reset, selective `time/advance`, `exploratory/trigger`, anti-lockout `qa-lab/config` exempt from `500/504/429`, `audit-logs`).
- **4.3** Operational contracts (`assets`, `telemetry`, `alarms`, `maintenance`, `oil`, `gas`, `power`) + Workflows A & B.
- **4.4** Commercial/Financial/Corporate contracts + Workflows C (`SELECT ... FOR UPDATE`), D, E (`Settlement -> Invoice -> Payment -> Double-Entry Ledger`).

## Stage 5 — Development Foundation (`5.1 APPROVED`, `5A/5B` in progress)
- **5.1** Next.js `16.5.0`, React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `3.4.19`, Neon PostgreSQL 16 (`hesperia_dev` + `hesperia_test`), exact pinned versions (`save-exact=true`).
- **Implemented so far:** Repository setup, Neon DB pool & health probe (`GET /api/health`), pure `precision-kernel` (`src/platform/precision-kernel/` + 7 Vitest unit tests), Light Precision base shell.

## Stage 6 & Stage 8 — Vertical Slice Roadmap (`6.1 & 8.1 APPROVED`)
- **Slice 1 (`APPROVED`, pending implementation):** Core Platform + 1 critical Asset telemetry/alarm -> corrective work order & availability event -> 1 linked Oil production unit capacity impact + protected Reset + QA Lab + Unit/Integration/API/E2E tests.
- **Slice 2 (`APPROVED`):** Full Oil (movements/VCF), Gas, Power, Preventive Plans, Simulated Clock (`time/advance`).
- **Slice 3 (`APPROVED`):** Energy Trading, Scheduling, Concurrent Allocation (`k6` tests).
- **Slice 4 (`APPROVED`):** Finance (`Settlement -> Invoice -> Payments -> General Ledger` + `FX` + `Budgets`).
- **Slice 5 (`APPROVED`):** Supply Chain, Governance, Exploratory Mode, QA Executions, Reporting/BI + Stage 9 Acceptance.