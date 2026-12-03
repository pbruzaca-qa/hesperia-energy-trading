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
- **2.1 Stack, Durable Persistence & Workspace Isolation** — `IMPLEMENTED` *(Slice 1 scope)*
  - Modular monolith: Next.js 16 App Router, React 19, TypeScript (`strict: true`), Tailwind CSS, PostgreSQL 16 (Neon), Drizzle ORM, Zod.
  - Logical per-visitor workspace isolation (`workspace_id`) enforced via compound foreign keys, 12-month historical baseline, transactional individual reset.
- **2.2 Four-Layer Modular Architecture & Transversal Pipeline** — `IMPLEMENTED`
  - Unidirectional layers: `UI / API Transport` -> `Transversal Command Pipeline` -> `Application Workflows` -> `Bounded Domains` + `Platform Core`.
  - Dual audit trail: same ACID transaction for `SUCCESS`; independent pool write surviving rollback for `REJECTED` / `FAILED`.
- **2.3 Server-Side Session, Persona Switching, RBAC/SoD & Visitor vs. Actor Audit** — `IMPLEMENTED`
  - Random server session stored as HMAC-SHA256 `token_hash` in PostgreSQL; cookie `HttpOnly`, `Secure` (HTTPS/prod), `SameSite=Lax`.
  - Audit preserves both human/automation session controller (`session_id`) and fictional employee (`actor_id`).
  - Server-side SoD (`requester_actor_id !== approver_actor_id`) and criticality authority checks; QA test-token provisioning strictly isolated from production.
- **2.4 Bi-Temporal Model, Selective Clock Advance, Exploratory Mode & QA Lab** — `APPROVED` *(QA Lab fault controls `IMPLEMENTED` in Slice 1; selective `time/advance` & Exploratory Mode scheduled for Slice 2 & Slice 5)*

## Stage 3 — Domain & Data Modeling
- **3.1** Platform core (20-table initial schema + migration `0000_confused_agent_brand.sql` applied to `hesperia_dev` and `hesperia_test`) — `IMPLEMENTED`
- **3.2** `assets` domain (`facilities`, `assets`, `telemetry_points`/`readings`, partial unique open alarm index + `alarm_events`, `work_orders` with DB SoD check, `asset_availability_events`) — `IMPLEMENTED` *(Slice 1 scope; preventive plans & inspections scheduled for Slice 2)*
- **3.3** `oil` (`oil_production_units` causal capacity in Slice 1 `IMPLEMENTED`; full Oil VCF/movements, `gas`, `power` domains `APPROVED` for Slice 2)
- **3.4** `trading` & `finance` domains — `APPROVED` *(scheduled for Slice 3 & Slice 4)*
- **3.5** Corporate support (`supply-chain`, `governance`, `Reporting/BI`) — `APPROVED` *(scheduled for Slice 5)*

## Stage 4 — API & Process Design
- **4.1** Versioned `/api/v1/*` + `/api/health`, `{ data, meta }` / `{ error, meta }` envelopes, anti-enumeration `404` across workspaces, `Idempotency-Key` + `request_hash` (`409` on mismatch), `expectedVersion` (`409`), `422` server validation, `X-Hesperia-Correlation-Id` and `X-Hesperia-QA-Injected` — `IMPLEMENTED`
- **4.2** Platform contracts (`session/bootstrap`, `session/actor`, RBAC-protected `workspace/reset`, anti-lockout `qa-lab/config` exempt from `429/500/504`, `audit-logs`) — `IMPLEMENTED` *(Slice 1 scope; `time/advance` & `exploratory/trigger` `APPROVED` for Slice 2 & Slice 5)*
- **4.3** Operational contracts (`telemetry`, `alarms/[id]/transition`, `work-orders` create/review/execute/complete) + Workflows A & B — `IMPLEMENTED` *(Slice 1 scope)*
- **4.4** Commercial/Financial/Corporate contracts — `APPROVED` *(scheduled for Slices 3–5)*

## Stage 5 — Development Foundation
- **Status:** `IMPLEMENTED` (Next.js `16.5.0`, React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `3.4.19`, Neon PostgreSQL 16, `precision-kernel`, Light Precision shell).

## Stage 6 & Stage 8 — Vertical Slice Roadmap
- **Slice 1 (`IMPLEMENTED`):** Core Platform + 1 critical Asset telemetry/alarm -> corrective work order & availability event -> 1 linked Oil production unit capacity impact + protected Reset + QA Lab + Unit/Integration/E2E verification.
- **Slice 2 (`APPROVED`):** Full Oil (movements/VCF), Gas, Power, Preventive Plans, Simulated Clock (`time/advance`).
- **Slice 3 (`APPROVED`):** Energy Trading, Scheduling, Concurrent Allocation (`k6` tests).
- **Slice 4 (`APPROVED`):** Finance (`Settlement -> Invoice -> Payments -> General Ledger` + `FX` + `Budgets`).
- **Slice 5 (`APPROVED`):** Supply Chain, Governance, Exploratory Mode, QA Executions, Reporting/BI + Stage 9 Acceptance.
