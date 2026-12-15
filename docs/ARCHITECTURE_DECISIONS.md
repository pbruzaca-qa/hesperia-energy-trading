# Hesperis Grid — Architecture & Engineering Decisions Log

Status legend:
- `PROPOSED`: Proposed, awaiting project owner approval.
- `APPROVED`: Approved by project owner, pending implementation.
- `IMPLEMENTED`: Approved, implemented in code, and verified.

---

## Stage 1 — Document Review
- **Status:** `IMPLEMENTED` (Completed)
- **Reference Source:** `Hesperis Grid — Documento Mestre Consolidado` (20 Specifications, Dec 1, 2026).

---

## Stage 2 — Technical Architecture
- **2.1 Stack, Durable Persistence & Workspace Isolation** — `IMPLEMENTED` *(Slices 1–5 scope)*
- **2.2 Four-Layer Modular Architecture & Transversal Pipeline** — `IMPLEMENTED`
- **2.3 Server-Side Session, Persona Switching, RBAC/SoD & Visitor vs. Actor Audit** — `IMPLEMENTED`
- **2.4 Bi-Temporal Model, Selective Clock Advance, Exploratory Mode & QA Lab** — `IMPLEMENTED` *(QA Lab fault controls, selective `time/advance`, and reproducible seeded Exploratory Mode implemented)*

---

## Stage 3 — Domain & Data Modeling
- **3.1** Platform core (`53` tables across migrations `0000`–`0004` applied to `hesperis_dev` and `hesperis_test`) — `IMPLEMENTED`
- **3.2** `assets` domain — `IMPLEMENTED`
- **3.3** `oil`, `gas`, `power` domains — `IMPLEMENTED`
- **3.4** `trading` & `finance` domains — `IMPLEMENTED`
- **3.5** Corporate support (`supply-chain`: suppliers, spare parts, PR/PO, goods receipts & logistics; `governance`: risk, HSE, compliance, versioned documents; real-data `Reporting/BI`) — `IMPLEMENTED`

---

## Stage 4 — API & Process Design
- **4.1** Versioned `/api/v1/*` + `/api/health`, envelopes, anti-enumeration `404`, `Idempotency-Key`, `expectedVersion` (`409`), `422` validation, correlation & QA headers — `IMPLEMENTED`
- **4.2** Platform contracts (`session/bootstrap`, `session/actor`, `workspace/reset`, `qa-lab/config`, `audit-logs`, `time/advance`, `exploratory/trigger`, `qa-executions`) — `IMPLEMENTED`
- **4.3** Operational contracts — `IMPLEMENTED`
- **4.4** Commercial, Financial & Corporate support contracts (`trading/*`, `schedules/*`, `finance/*`, `supply-chain/*`, `governance/records`, `reports/overview`) + Workflows C, D & E — `IMPLEMENTED`

---

## Stage 5 — Development Foundation
- **Status:** `IMPLEMENTED` (Next.js `16.5.0`, React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `3.4.19`, Neon PostgreSQL 16, `precision-kernel`, Light Precision shell).

---

## Stage 6, Stage 8 & Stage 9 — Vertical Slice Roadmap
- **Slice 1 (`IMPLEMENTED`):** Core Platform + critical Asset telemetry/alarm -> corrective work order & availability event -> Oil unit capacity impact + protected Reset + QA Lab + Unit/Integration/E2E verification.
- **Slice 2 (`IMPLEMENTED`):** Full Oil VCF (`15 °C` ↔ `60 °F`), Gas (`Sm³`, composition, batch `PCS/HHV`, `MMBtu`), Power Generation (separated metrics, thermal-only efficiency, MW/MWh overlap reservations), Asset Inspections, Preventive Plans & Selective Simulated Clock (`time/advance`) + Unit/Integration/E2E verification.
- **Slice 3 (`IMPLEMENTED`):** Energy Trading (`FIXED`/`FLOATING`/`HYBRID`), Counterparty credit limits, SoD + financial authority limits, Concurrent Allocation (`SELECT ... FOR UPDATE`), Physical Delivery & Deviation tracking + Grafana `k6` scripts (`tests/k6/`) + Unit/Integration/E2E verification.
- **Slice 4 (`IMPLEMENTED`):** Finance (`Settlement -> Invoice -> Payments -> Balanced Double-Entry General Ledger` in `BIGINT` minor units + `FX` multi-currency preservation + `Cost Center Budgets` + SoD/approval limits) + Unit/Integration/E2E verification.
- **Slice 5 (`IMPLEMENTED`):** Supply Chain & Logistics (`PR -> SoD -> PO -> Goods Receipt`), Governance (`Risk`, `HSE`, `Compliance`, `Document Versioning`), Seeded Exploratory Mode, `QA Executions`, and Real-Data `Reporting/BI` (`MTBF`/`MTTR`, Ledger, Inventory) + Unit/Integration/E2E verification.
- **Stage 9 (`IMPLEMENTED`):** Final Acceptance against all 20 Specifications, `Light Precision` two-experience UI + Kibisis SVG identity, 7-section `QA Study Hub`, traceable `staleBalanceSimulation` (`[QA_FAULT: STALE_UI_DESYNC]`), `pg_advisory_xact_lock` atomic idempotency, `deliverSchedule` thermal VCF & BUY tank capacity guards, procurement EXPENSE budget resolution, HTTP route-level negative test coverage across Slices 1–5 (`8` integration suites / `18` tests), `20`-VU multi-scenario `k6` load & `SELECT ... FOR UPDATE` contention suites, reproducible `docker-compose.yml` PostgreSQL setup, and dedicated GitHub Actions CI workflows (`api-suite.yml`, `e2e-suite.yml`, `performance-suite.yml`).
- **Production Launch Hardening & Refinement (`v1.0.2`–`v1.0.3`):** Added HTTP security headers (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, production-gated `HSTS`), custom `error.tsx` boundary without internal stack exposure, production bootstrap rate limiting (`429 RATE_LIMIT_EXCEEDED` per-IP + global DB circuit breaker) and 7-day abandoned workspace TTL cleanup, Open Graph / Apple icon / `robots.txt` / `sitemap.xml`, `SiteFooter` (`fixed` with cookie notice on Landing, `static` in Workspace), WCAG AA `#0369A1` brand contrast, lazy-loaded `WorkspaceShell` (`next/dynamic`), `LICENSE`, and `docs/PRODUCTION_RUNBOOK.md`. (`npm audit`: `0` critical/high runtime vulnerabilities; `4` moderate dev-only alerts in `drizzle-kit` transitive `esbuild`).
- **Universal Rebranding (`v1.0.4`):** Standardized codebase, HTTP headers (`X-Hesperis-Correlation-Id`, `X-Hesperis-QA-Injected`, `X-Hesperis-QA-Token`), session cookie (`hesperis_session`), TypeScript contracts (`HesperisDb`, `HesperisTransaction`, `HesperisDbExecutor`, `HesperisErrorCode`, `HesperisAppError`), UI components (`HesperisLogo`, `HesperisIcons`), PostgreSQL databases (`hesperis_dev`, `hesperis_test`, `hesperis_prod`), CI workflows, k6 (`HESPERIS_BASE_URL`), and documentation under **Hesperis Grid** (`pbruzaca-qa/hesperis-grid`, `https://hesperis-grid.vercel.app`).

## Trivia & Ecosystem Lore

### Why "Hesperis Grid" (The Evening Star & the Garden of the Hesperides)
In Greek mythology, after intercepting the **Graias** (**Graias Lab** and **Graias Fintech**), Perseus continues his journey toward the **Garden of the Hesperides** — guided by **Hesperus**, the Evening Star — where he receives the instruments needed to complete his mission. **Hesperis Grid** represents this final proving ground: while 100% independent in source code, runtime, and infrastructure, it forms the third chapter of a unified engineering journey focused on deterministic precision, concurrency control, and cross-domain validation.

## Trivia & Ecosystem Lore

- **Beyond the Graeae (The Garden of the Hesperides & Standalone Independence):** In Greek mythology, after intercepting the **Graeae** (**Graias Lab** and **Graias Fintech**), Perseus continues onward—guided by **Hesperus**, the Evening Star—toward the **Garden of the Hesperides**, where he receives the instruments needed for his final trial. **Hesperis Grid** embodies that next proving ground: while **100% independent in source code, runtime, infrastructure, and portfolio scope**, it serves as the thematic third chapter of a technical progression spanning CLI contract oracles (`Graias Lab`), isolated banking rails (`Graias Fintech`), and multi-domain energy operations with double-entry finance and PostgreSQL concurrency control.
- **Light Precision & Industrial Control Standards (ISA-101 / HP-HMI):** Rather than adopting a dark consumer aesthetic, the UI implements the **Light Precision** design system inspired by **ISA-101** and **High-Performance HMI (HP-HMI)** guidelines used in real energy control rooms: low-glare neutral surfaces and strict `tabular-nums` typography keep routine telemetry calm and legible, reserving saturated amber and signal red exclusively for abnormal states and SCADA alarms.
- **Hermes as External Engineering Collaborator (`@hermes-hesperis`):** Just as Hermes equips Perseus before the final stretch, **Hesperis Grid** collaborates with an external AI-assisted Software Engineering & QA reviewer (**Hermes**, operating from its own isolated GitHub account and repository, `hermes-hesperis/hermes-hesperis`). Governed by ten strict technical integrity principles and a read-only default posture, Hermes executes on-demand reviews (`engineering_review`, `qa_analysis`, and `oracle_audit`) via GitHub Actions—auditing alignment across specifications, architecture, implementation, and tests from the outside without embedding any AI dependencies or API keys inside the System Under Test (SUT).