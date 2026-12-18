# Hesperis Grid — Plataforma Corporativa de Energia, Trading & Simulação de QA

🌐 **Idioma:** [English](./README.md) | **Português (Brasil)**

[![API & Quality Suite (Vitest)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml)
[![E2E Suite (Playwright)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml)
[![Performance Suite (k6)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml)

> **Aviso de Simulação e Cookies:** Todas as instalações, contrapartes, contratos e registros financeiros são 100% fictícios. Utiliza apenas um cookie técnico de sessão estritamente necessário (`hesperis_session`) — sem cookies de rastreamento ou analytics.

Plataforma corporativa internacional simulada do setor de energia e *System Under Test* (SUT) transversal de Garantia da Qualidade (QA), construída com **Next.js 16.5**, **React 19**, **TypeScript 6**, **Tailwind CSS**, **Drizzle ORM** e **PostgreSQL 16**.

**Aplicação em Produção:** [https://hesperis-grid.vercel.app](https://hesperis-grid.vercel.app)

---

<details>
  <summary>Prévia — Trailer de 30s (em inglês)</summary>
https://github.com/user-attachments/assets/3fcb6e1a-2ecf-4627-9321-abd345947316

</details>

---

## Destaques

- **Sandboxes Isolados em 1 Clique:** Seed determinístico de 12 meses em **53 tabelas PostgreSQL** (`0000`–`0004`) por `hesperis_session`.
- **7 Domínios Corporativos:** Óleo (VCF), Gás (`Sm³`/`MMBtu`), Energia, Ativos (`MTBF`/`MTTR`, relógio simulado), Energy Trading, Financeiro em Partidas Dobradas (`BIGINT`, FX) e Supply Chain & Governança.
- **Concorrência e Segurança de Borda:** Idempotência com `pg_advisory_xact_lock`, `SELECT ... FOR UPDATE`, `SESSION_SECRET` (`32+` chars), cabeçalhos CSP/HSTS e rate limiting no bootstrap.
- **Ferramentas de QA Integradas:** Interface **Light Precision** (ISA-101 / HP-HMI), **QA Study Hub** (7 seções), **Modo Exploratório** com seed e **Chaos Monkey / QA Lab**.

---

## Portões de Qualidade Automatizados

| Suíte | Ferramenta | Cobertura | Workflow & Artefato |
| --- | --- | --- | --- |
| **Estática, Unitária e Integração** | `tsc`, `ESLint`, `Vitest` + `PostgreSQL 16` | `typecheck`, `lint`, Unitários (`7` arquivos / `27` testes), Integração & HTTP Negativos (`8` arquivos / `18` testes nas Fatias 1–5) | [`.github/workflows/api-suite.yml`](./.github/workflows/api-suite.yml) (`api-test-reports`) |
| **E2E em Navegador** | `Playwright` (Chromium) | **5 specs full-stack** (`slice1.spec.ts`–`slice5.spec.ts`) contra `next start` + PostgreSQL 16 | [`.github/workflows/e2e-suite.yml`](./.github/workflows/e2e-suite.yml) (`playwright-e2e-reports`) |
| **Performance e Contenção** | `Grafana k6` | `smoke.js`, `load.js` (`20` VUs de pico, 3 cenários) e `contention.js` (`5` VUs em `SELECT ... FOR UPDATE`, zero `5xx`) | [`.github/workflows/performance-suite.yml`](./.github/workflows/performance-suite.yml) (`k6-performance-reports`) |

**Baseline Verificado em Produção (`v1.0.4`, Lighthouse):** Desktop **100** Perf / **100** A11y / **100** Best Practices / **100** SEO (`12` reqs · `163 KiB`) · Mobile **77** Perf / **100** A11y / **100** BP / **100** SEO · `0` vulnerabilidades críticas/altas em runtime (`npm audit`).

---

## Início Rápido

Copie `.env.example` para `.env` (defina `SESSION_SECRET` com `32+` caracteres), suba o PostgreSQL 16 (`55432`/`55433`), aplique as migrações e valide *(Windows PowerShell)*:

```powershell
Copy-Item .env.example .env
docker compose up -d; npm ci
npm.cmd run db:migrate
$env:DRIZZLE_USE_TEST_DB = "true"; npm.cmd run db:migrate; Remove-Item Env:DRIZZLE_USE_TEST_DB

npm.cmd run typecheck; npm.cmd run lint; npm.cmd run build
npm.cmd run test:unit; npm.cmd run test:integration; npm.cmd run test:e2e
```

*Com `npm.cmd run start` ativo, execute `test:k6:smoke`, `test:k6` ou `test:k6:contention` (use `HESPERIS_BASE_URL` para alvos remotos).*

---

## Documentação

> A documentação técnica detalhada do repositório é mantida em inglês.

- [`docs/ARCHITECTURE_DECISIONS.md`](./docs/ARCHITECTURE_DECISIONS.md) — Decisões de engenharia das Etapas 1–9 e `v1.0.2`–`v1.0.4` (EN)
- [`docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore`](./docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore) — Origem conceitual, `@hermes-hesgrid` e racional ISA-101 / HP-HMI (EN)
- [`docs/QA_AND_SECURITY.md`](./docs/QA_AND_SECURITY.md) — Pirâmide de QA em 4 camadas, headers de segurança, bootstrap guard e `npm audit` (EN)
- [`docs/PRODUCTION_RUNBOOK.md`](./docs/PRODUCTION_RUNBOOK.md) — Operação em produção, janela de 6h do Neon Free e procedimento de rollback (EN)
- [`README.md`](./README.md) — English version of this documentation
- [`LICENSE`](./LICENSE) — Termos de uso do repositório (`All Rights Reserved`)
