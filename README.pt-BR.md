# Hesperia Energy & Trading

🌐 **Idioma:** [English](README.md) | **Português (Brasil)**

[![API & Quality Suite (Vitest)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/api-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/api-suite.yml)
[![E2E Suite (Playwright)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/e2e-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/e2e-suite.yml)
[![Performance Suite (k6)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/performance-suite.yml/badge.svg)](https://github.com/pbruzaca-qa/hesperia-energy-trading/actions/workflows/performance-suite.yml)

**Aplicação em Produção:** [https://hesperia-energy-trading.vercel.app](https://hesperia-energy-trading.vercel.app)

Plataforma corporativa internacional simulada do setor de energia e *System Under Test* (SUT)
transversal de Garantia da Qualidade (QA), cobrindo **Óleo**, **Gás**, **Geração de Energia**,
**Gestão de Ativos**, **Mesa de Trading**, funções corporativas de apoio, **QA Study Hub**
integrado e **Chaos Monkey / QA Lab**.

> **Aviso de Simulação e Cookies:** Todas as instalações, ativos, contrapartes, pessoas,
> contratos, leituras operacionais e registros financeiros deste sistema são inteiramente
> fictícios. Não ocorrem comandos industriais reais, contratos vinculantes ou transações
> financeiras verdadeiras. A aplicação utiliza apenas um cookie técnico estritamente necessário
> (`hesperia_session`) para isolamento do workspace de cada visitante — sem rastreamento,
> anúncios ou analytics.

## Estado Atual do Projeto

- **Etapa 5 — Fundação de Desenvolvimento:** `IMPLEMENTED`
- **Etapa 6 — Vertical Slice 1 (Núcleo Causal Operacional e de QA):** `IMPLEMENTED`
- **Etapa 8 — Vertical Slice 2 (Óleo VCF completo, Gás, Energia, Preventiva e Relógio Simulado):** `IMPLEMENTED`
- **Etapa 8 — Vertical Slice 3 (Energy Trading, Alocação Concorrente e Entrega):** `IMPLEMENTED`
- **Etapa 8 — Vertical Slice 4 (Financeiro: Liquidação, Faturamento, Pagamentos, Razão Contábil, Câmbio e Orçamentos):** `IMPLEMENTED`
- **Etapa 8 — Vertical Slice 5 (Supply Chain, Governança, Modo Exploratório, Execuções de QA e Reporting/BI):** `IMPLEMENTED`
- **Etapa 9 — Hardening, Pirâmide Automatizada de QA e CI/CD:** `IMPLEMENTED` (interface `Light Precision`, identidade SVG Kibisis, `QA Study Hub` em 7 seções, `Chaos Monkey` com `staleBalanceSimulation`, idempotência atômica via `pg_advisory_xact_lock`, guarda de 32 caracteres em `SESSION_SECRET`, cobertura negativa completa de rotas HTTP nos Slices 1–5, suítes `k6` de carga com 20 VUs e contenção, setup Docker reproduzível e esteiras CI no GitHub Actions).
- **Hardening de Publicação e Refinos em Produção (`v1.0.2`–`v1.0.3`):** `IMPLEMENTED` (cabeçalhos HTTP de segurança no `next.config.ts`, página de erro `500` sem exposição de stack trace, rate limiting e limpeza por TTL de 7 dias em `POST /api/v1/session/bootstrap`, Open Graph / ícone Apple / `robots.txt` / `sitemap.xml`, `SiteFooter` com aviso de cookies, contraste WCAG AA `#0369A1`, lazy loading do `WorkspaceShell`, `LICENSE`, README bilíngue e `docs/PRODUCTION_RUNBOOK.md`).

## Pirâmide Automatizada de QA e CI/CD

O repositório conta com uma suíte automatizada em 4 camadas e três workflows dedicados no GitHub Actions em `.github/workflows/`:

- **API & Quality Suite (`api-suite.yml`):**
  - `npm run typecheck` (`tsc --noEmit`) e `npm run lint` (`eslint .`)
  - **Unitários (`npm run test:unit`):** 7 arquivos, 27 testes (kernel de precisão, kernel de capacidade, VCF térmico, financeiro/FX, envelope e SHA-256).
  - **Integração e Rotas HTTP (`npm run test:integration`):** 8 arquivos, 18 testes contra PostgreSQL 16 (idempotência concorrente atômica, `SELECT ... FOR UPDATE`, sobrevivência da auditoria dual após rollback, RBAC/SoD, isolamento entre workspaces, rotas HTTP negativas nos Slices 1–5 e proteção anti-lockout do QA Lab).
- **E2E Suite (`e2e-suite.yml`):**
  - **Playwright (`npm run test:e2e`):** 5 specs ponta a ponta (`tests/e2e/slice1.spec.ts`–`slice5.spec.ts`) em Chromium headless contra `next start` + PostgreSQL 16.
- **Performance & Contention Suite (`performance-suite.yml`):**
  - **Smoke (`npm run test:k6:smoke`):** health check, bootstrap de workspace isolado e leitura do snapshot (`tests/k6/smoke.js`).
  - **Load (`npm run test:k6`):** 3 cenários concorrentes (Leitura / Escrita + Replay Idempotente / Rajada, pico de 20 VUs) com metas de `p95` e `p99` por endpoint (`tests/k6/load.js`).
  - **Contention (`npm run test:k6:contention`):** 5 VUs simultâneos disputando `POST /api/v1/schedules` (`SELECT ... FOR UPDATE`) com zero erros `5xx` (`tests/k6/contention.js`).

## Segurança e Controles de Borda em Produção

- **Cabeçalhos HTTP de Segurança (`next.config.ts`):** `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` e `Strict-Transport-Security` ativo em produção.
- **Proteção contra Abuso no Bootstrap (`src/platform/auth/bootstrap-guard.ts`):** Janela deslizante por IP (`20` bootstraps / 15 min) + disjuntor global no banco (`250` workspaces / 15 min) + limpeza oportunista por TTL de 7 dias para workspaces abandonados na Vercel.
- **Auditoria de Dependências (`npm audit`):** `0` vulnerabilidades críticas e `0` altas em runtime (`4` alertas moderados apenas de dependência transitiva de desenvolvimento no CLI do `drizzle-kit` / `esbuild`, sem impacto em produção).

## Pré-requisitos e Setup Local Reproduzível (Docker + Windows PowerShell)

1. **Pré-requisitos:** Node.js 20+ (LTS), npm e Docker Desktop (ou PostgreSQL 16+). *(Opcional: Grafana `k6` para os scripts de smoke, carga e contenção).*
2. **Configuração de ambiente:**
   Copie `.env.example` para `.env` e garanta que `SESSION_SECRET` tenha **pelo menos 32 caracteres**:
   ```powershell
   Copy-Item .env.example .env
   ```
3. **Subir os bancos PostgreSQL 16 (`hesperia_dev` na porta `55432` e `hesperia_test` na porta `55433`):**
   ```powershell
   docker compose up -d
   docker compose ps
   ```
4. **Instalar as dependências exatas:**
   ```powershell
   npm ci
   ```
5. **Aplicar as migrações Drizzle ORM (`0000`–`0004`, 53 tabelas) nos dois bancos:**
   ```powershell
   npm.cmd run db:migrate
   $env:DRIZZLE_USE_TEST_DB = "true"; npm.cmd run db:migrate; Remove-Item Env:DRIZZLE_USE_TEST_DB
   ```
   *(Linux/macOS bash: `npm run db:migrate && DRIZZLE_USE_TEST_DB=true npm run db:migrate`)*
6. **Seed de Baseline (`src/platform/seed/workspace-baseline.ts`):**
   Cada workspace de visitante recebe automaticamente o seed determinístico de 12 meses via `POST /api/v1/session/bootstrap` (ou automaticamente em 1 clique ao pressionar **Enter Workspace** na interface).

## Quality Gate Local e Verificações

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run test:e2e
```

Com o servidor de produção em execução (`npm.cmd run start`), execute as suítes `k6`:

```powershell
npm.cmd run test:k6:smoke
npm.cmd run test:k6
npm.cmd run test:k6:contention
```

## Índice de Documentação

- [`docs/ARCHITECTURE_DECISIONS.md`](docs/ARCHITECTURE_DECISIONS.md) — Registro formal de decisões de engenharia (`APPROVED` vs `IMPLEMENTED`) das Etapas 1–9 e hardening de produção.
- [`docs/PRODUCTION_RUNBOOK.md`](docs/PRODUCTION_RUNBOOK.md) — Operação em produção, janela de recuperação de 6h do Neon Free, proteção do bootstrap e procedimentos de rollback.
- [`README.md`](README.md) — English version of this documentation.
- [`LICENSE`](LICENSE) — Termos de uso do repositório (`All Rights Reserved`).