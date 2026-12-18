# Hesperis Grid — Enterprise Energy, Trading & QA Simulation Platform

🌐 **Language:** **English** | [Português (Brasil)](./README.pt-BR.md)

[![API & Quality Suite (Vitest)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml)
[![E2E Suite (Playwright)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml)
[![Performance Suite (k6)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml)

> **Simulation & Cookie Notice:** All facilities, counterparties, contracts, and financial records are 100% fictional. Uses one strictly necessary session cookie (`hesperis_session`) — no tracking or analytics.

Simulated international energy enterprise platform and transversal QA System Under Test (SUT) built with **Next.js 16.5**, **React 19**, **TypeScript 6**, **Tailwind CSS**, **Drizzle ORM**, and **PostgreSQL 16**.

**Live Production App:** [https://hesperis-grid.vercel.app](https://hesperis-grid.vercel.app)

---

<details>
<summary>Preview — 30s Trailer</summary>

https://github.com/user-attachments/assets/9756bca3-21a1-4f45-ab9d-e08d88ca31f4

</details>

---

## Highlights

- **1-Click Isolated Sandboxes:** Deterministic 12-month seed across **53 PostgreSQL tables** (`0000`–`0004`) per `hesperis_session`.
- **7 Enterprise Domains:** Oil (VCF), Gas (`Sm³`/`MMBtu`), Power, Assets (`MTBF`/`MTTR`, simulated clock), Energy Trading, Double-Entry Finance (`BIGINT`, FX), and Supply Chain & Governance.
- **Concurrency & Edge Hardening:** `pg_advisory_xact_lock` idempotency, `SELECT ... FOR UPDATE`, `32+` char `SESSION_SECRET`, CSP/HSTS headers, and bootstrap rate limiting.
- **Built-in QA Tooling:** ISA-101 / HP-HMI **Light Precision** UI, 7-section **QA Study Hub**, seeded **Exploratory Mode**, and **Chaos Monkey / QA Lab**.

---

## Automated Quality Gates

| Suite | Tooling | Coverage | Workflow & Artifact |
| --- | --- | --- | --- |
| **Static, Unit & Integration** | `tsc`, `ESLint`, `Vitest` + `PostgreSQL 16` | `typecheck`, `lint`, Unit (`7` files / `27` tests), Integration & Negative HTTP (`8` files / `18` tests across Slices 1–5) | [`.github/workflows/api-suite.yml`](./.github/workflows/api-suite.yml) (`api-test-reports`) |
| **Browser E2E** | `Playwright` (Chromium) | **5 full-stack specs** (`slice1.spec.ts`–`slice5.spec.ts`) against `next start` + PostgreSQL 16 | [`.github/workflows/e2e-suite.yml`](./.github/workflows/e2e-suite.yml) (`playwright-e2e-reports`) |
| **Performance & Contention** | `Grafana k6` | `smoke.js`, `load.js` (`20` peak VUs, 3 scenarios), and `contention.js` (`5` VUs on `SELECT ... FOR UPDATE`, zero `5xx`) | [`.github/workflows/performance-suite.yml`](./.github/workflows/performance-suite.yml) (`k6-performance-reports`) |

**Verified Production Baseline (`v1.0.4`, Lighthouse):** Desktop **100** Perf / **100** A11y / **100** Best Practices / **100** SEO (`12` reqs · `163 KiB`) · Mobile **77** Perf / **100** A11y / **100** BP / **100** SEO · `0` critical/high runtime `npm audit` issues.

---

## Quick Start

Copy `.env.example` to `.env` (set a `32+` char `SESSION_SECRET`), start PostgreSQL 16 (`55432`/`55433`), migrate, and verify *(Windows PowerShell)*:

```powershell
Copy-Item .env.example .env
docker compose up -d; npm ci
npm.cmd run db:migrate
$env:DRIZZLE_USE_TEST_DB = "true"; npm.cmd run db:migrate; Remove-Item Env:DRIZZLE_USE_TEST_DB

npm.cmd run typecheck; npm.cmd run lint; npm.cmd run build
npm.cmd run test:unit; npm.cmd run test:integration; npm.cmd run test:e2e
```

*With `npm.cmd run start` running, execute `test:k6:smoke`, `test:k6`, or `test:k6:contention` (set `HESPERIS_BASE_URL` for remote targets).*

---

## Documentation

- [`docs/ARCHITECTURE_DECISIONS.md`](./docs/ARCHITECTURE_DECISIONS.md) — Engineering decisions across Stages 1–9 and `v1.0.2`–`v1.0.4`
- [`docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore`](./docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore) — Naming lore, `@hermes-hesgrid`, and ISA-101 / HP-HMI rationale
- [`docs/QA_AND_SECURITY.md`](./docs/QA_AND_SECURITY.md) — 4-layer QA pyramid, security headers, bootstrap guard, and `npm audit`
- [`docs/PRODUCTION_RUNBOOK.md`](./docs/PRODUCTION_RUNBOOK.md) — Production operations, Neon Free 6h window, and rollback procedure
- [`README.pt-BR.md`](./README.pt-BR.md) — Versão em Português (Brasil)
- [`LICENSE`](./LICENSE) — Repository terms (`All Rights Reserved`)
