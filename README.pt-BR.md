# Hesperis Grid

🌐 **Idioma:** [English](README.md) | **Português (Brasil)**

[![API & Quality Suite (Vitest)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/api-suite.yml)
[![E2E Suite (Playwright)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/e2e-suite.yml)
[![Performance Suite (k6)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperis-grid/actions/workflows/performance-suite.yml)

**Aplicação em Produção:** [https://hesperis-grid.vercel.app](https://hesperis-grid.vercel.app)

Plataforma corporativa internacional simulada do setor de energia e *System Under Test* (SUT)
transversal de Garantia da Qualidade (QA), cobrindo **Óleo**, **Gás**, **Geração de Energia**,
**Gestão de Ativos**, **Mesa de Trading**, **Financeiro em Partidas Dobradas**, **Supply Chain & Governança**,
**QA Study Hub** integrado e **Chaos Monkey / QA Lab**.

> **Aviso de Simulação e Cookies:** Todas as instalações, ativos, contrapartes, pessoas,
> contratos, leituras operacionais e registros financeiros são inteiramente fictícios.
> Utiliza apenas um cookie técnico de sessão estritamente necessário (`hesperis_session`)
> para isolamento do workspace — sem cookies de rastreamento, anúncios ou analytics.

## Destaques

- **Workspaces Isolados em 1 Clique:** Seed determinístico de 12 meses (`53` tabelas PostgreSQL) por sessão de visitante.
- **Pirâmide de QA em 4 Camadas:** Unitários (`27`), Integração & HTTP Negativos (`18`), Playwright E2E (`5` specs) e Grafana `k6` (Smoke, Carga 20 VUs e Contenção `SELECT ... FOR UPDATE`).
- **Controles de Borda e Concorrência:** Idempotência com `pg_advisory_xact_lock`, precisão financeira `BIGINT`, cabeçalhos CSP/HSTS e rate limiting no bootstrap.

## Setup Local Rápido (Docker + PowerShell)

1. Copie `.env.example` para `.env` e defina `SESSION_SECRET` com **ao menos 32 caracteres**:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Suba o PostgreSQL 16 (`hesperis_dev` na porta `55432` e `hesperis_test` na `55433`) e instale as dependências:
   ```powershell
   docker compose up -d
   npm ci
   ```
3. Aplique as migrações Drizzle (`0000`–`0004`) nos dois bancos:
   ```powershell
   npm.cmd run db:migrate
   $env:DRIZZLE_USE_TEST_DB = "true"; npm.cmd run db:migrate; Remove-Item Env:DRIZZLE_USE_TEST_DB
   ```

## Quality Gate Local

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run test:e2e
```

Com o servidor de produção ativo (`npm.cmd run start`), execute as suítes `k6`:

```powershell
npm.cmd run test:k6:smoke
npm.cmd run test:k6
npm.cmd run test:k6:contention
```

Para apontar para um ambiente publicado via `HESPERIS_BASE_URL`:

```powershell
$env:HESPERIS_BASE_URL = "https://hesperis-grid.vercel.app"; npm.cmd run test:k6:smoke; Remove-Item Env:HESPERIS_BASE_URL
```

## Índice de Documentação

- [`docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore`](./docs/ARCHITECTURE_DECISIONS.md#trivia--ecosystem-lore) — Lore do ecossistema (**Graias Lab ↔ Graias Fintech ↔ Hesperis Grid**), `@hermes-hesperis` e normas ISA-101 / HP-HMI.
- [`docs/ARCHITECTURE_DECISIONS.md`](docs/ARCHITECTURE_DECISIONS.md) — Registro formal de decisões de engenharia das Etapas 1–9 e rebranding.
- [`docs/QA_AND_SECURITY.md`](docs/QA_AND_SECURITY.md) — Estado completo por etapa, pirâmide de QA em 4 camadas, segurança de borda e `npm audit`.
- [`docs/PRODUCTION_RUNBOOK.md`](docs/PRODUCTION_RUNBOOK.md) — Operação em produção, janela de 6h do Neon Free, proteção do bootstrap e rollback.
- [`README.md`](README.md) — English version of this documentation.
- [`LICENSE`](LICENSE) — Termos de uso do repositório (`All Rights Reserved`).
