# Hesperis Grid — Production Operations & Rollback Runbook

Operational procedures, database recovery constraints, and rollback criteria for **Hesperis Grid** in production.

---

## 1. Environment & Database Protection

- **Production Host:** Vercel (`https://hesperis-grid.vercel.app`)
- **Database:** Neon PostgreSQL 16 (`hesperis_prod`, AWS `sa-east-1`)
- **Required Env Vars (Vercel Production):**
  - `DATABASE_URL`: Direct Neon connection string for `hesperis_prod`
  - `SESSION_SECRET`: 64-character hex secret (never committed to Git)
  - `QA_AUTOMATION_TOKEN_ENABLED`: `false`
- **Bootstrap Abuse Protection:**
  - `POST /api/v1/session/bootstrap` enforces an in-memory per-IP sliding window (`20` requests / 15 min) and a global PostgreSQL burst circuit breaker (`250` workspaces / 15 min) in Vercel production.
  - Opportunistic TTL cleanup purges abandoned workspaces older than 7 days with no active session (`max 20` per batch, throttled to once every 10 minutes).

---

## 2. Backup & Point-in-Time Recovery (Neon Free Plan)

- **Active Plan Window:** Neon Free tier retains **6 hours** of WAL history (up to 1 GB history limit) for instant branch/point-in-time recovery.
- **Logical Backup Requirement:** Because the Free tier retention window is 6 hours, run a manual `pg_dump` snapshot locally (never committed to Git) before performing schema migrations or destructive maintenance on `hesperis_prod`.
- Before applying schema changes to `hesperis_prod`:
  1. Export a logical `pg_dump` backup and/or create a Neon recovery branch.
  2. Test Drizzle migrations against `hesperis_test` and `hesperis_dev` first.
  3. Verify `GET /api/health` returns `200 OK` (`database: "connected"`) after deployment.

---

## 3. Release Abort / Rollback Criteria

Trigger an immediate rollback if any of the following occurs after release:
- `GET /api/health` returns `503` or fails availability checks.
- `POST /api/v1/session/bootstrap` returns `5xx` for valid requests.
- Core flows (Operations, Trading, Finance, Enterprise) fail server-side validation or exhibit data corruption.

---

## 4. Rollback Procedure

1. **Application Rollback (Vercel):**
   - Open Vercel Dashboard → **Deployments** → select the last known healthy deployment (e.g., `v1.0.1`) → **Promote to Production**.
2. **Code Rollback (Git):**
   - Revert the offending merge commit on `main` (`git revert -m 1 <merge-sha>`) and push to trigger CI verification.
3. **Database Schema Rollback (if a migration was applied):**
   - Prefer forward-fix migrations when compatible.
   - If breaking schema changes occurred, restore `hesperis_prod` via Neon Point-in-Time Restore (branch restore to the timestamp immediately prior to the migration) and update `DATABASE_URL` if a restored branch endpoint is promoted.
