# Dual-State Verification Report — Tessera Course Lab

**Original verification date:** 2026-11-28 (evidence ported from the pre-split build)

**Repository:** fresh `hamidaliyev091/tessera` history on `main` (no legacy Zero-Decay commits)

**Rebrand + re-verification:** 2026-11-30 — see [`ACT1_VERIFICATION_REPORT.md`](ACT1_VERIFICATION_REPORT.md)

---

## 1. Dual-State Automated QA Summary (`tests/controls.test.ts`)

| Verification Phase | Patch State (`patch.ps1 status`) | `reset-demo.ps1` Timing | Vitest Result | Duration (Test Exec) | TypeScript Check (`pnpm -r typecheck`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Baseline QA (Initial)** | `01..09` `BASELINE` | `738 ms` | `20 / 20` passed (`0` failed, `0` skipped) | `2.56s` (`1.25s`) | Passed (`0` errors) |
| **Hardened QA (`apply all`)** | `01..09` `APPLIED` + Caddy reloaded | `720 ms` | `20 / 20` passed (`0` failed, `0` skipped) | `2.38s` (`961ms`) | Passed (`0` errors) |
| **Post-Revert Baseline QA (`revert all`)** | `01..09` `BASELINE` + Caddy reloaded | `737 ms` | `20 / 20` passed (`0` failed, `0` skipped) | `2.74s` (`1.25s`) | Passed (`0` errors across all 5 packages) |

### Coverage Breakdown (20 Tests Total per Run)
- **Suite 0 — Edge Gate & Container Hygiene (2 tests):** Unauthenticated `/` and `/api/health` without `X-Demo-Gate` or `tessera_gate` cookie return `404`.
- **Suite A — Functional Storefront Smoke Tests (9 tests, identical in both states):** Storefront `/` and `/telemetry/` HTML (`200`), `/api/health` (`200`), `/api/products?q=Token`, Alice login + `/api/auth/me`, review creation (`201`), `PATCH /api/profile` (`200`), `POST /api/checkout` with `WELCOME10` (`201`), `/api/invoices/1` & text receipt (`200`), `/api/telemetry/events` & `/api/telemetry/webhooks` (`200`).
- **Suite B — Modules `01`–`09` State Assertions (9 tests):**
  - **Module 01:** 6 failed logins pass without `429` in Baseline; returns `429` + `rate_limit_exceeded` telemetry in Hardened.
  - **Module 02:** `' OR '1'='1` returns all `>= 6` products in Baseline; parameterized `$1` query safely returns `0` rows (`200`) in Hardened.
  - **Module 03:** `ReviewItem.tsx` uses `dangerouslySetInnerHTML`, cookie lacks `HttpOnly`, and CSP lacks `script-src 'self'` in Baseline; JSX text escaping, `HttpOnly; SameSite=Lax; Secure` cookie flags, and `script-src 'self'` CSP verified in Hardened.
  - **Module 04:** Alice (`id=1`) reads Bob's `/api/invoices/2` (`200`) in Baseline; returns `403` + `ownership_violation` telemetry in Hardened.
  - **Module 05:** `http://internal-api:9000/metadata` succeeds (`200`, `allowed: true`) in Baseline; `http://internal-api:9000/metadata`, `https://127.0.0.1`, `https://169.254.169.254`, `https://10.0.0.1`, and `https://[::1]` all return `403` + `webhook_delivery_blocked` telemetry in Hardened.
  - **Module 06:** Forged `alg: none` admin JWT reaches `/api/admin/overview` (`200`) in Baseline; `alg: none`, wrong-secret HS256, and customer cookie return `401`/`403` while `admin@tessera.edu` returns `200` in Hardened.
  - **Module 07:** `?file=../../../package.json` reads outside `receipts/` (`200`) in Baseline; rejected with `400` in Hardened.
  - **Module 08:** `PATCH /api/profile` with `{ wallet_cents: 99999 }` mutates wallet (`200`) in Baseline; `{ role: 'admin' }` and `{ wallet_cents: 99999 }` return `400` + `mass_assignment_blocked` telemetry in Hardened.
  - **Module 09:** Negative checkout quantity (`-2`) succeeds (`201`) and 5 concurrent `SINGLEUSE50` checkouts allow multiple `201`s in Baseline; negative quantity returns `400` and 5 concurrent `SINGLEUSE50` checkouts yield **exactly 1x `201` and 4x `409`** in Hardened.

---

## 2. Container Hardening & Port Isolation Audit

Observed via `docker compose ps` and `docker-compose.yml`:
- **Edge Network (`edge-net`) & Internal Network (`internal-net`, `internal: true`):** `postgres`, `redis`, `maildev`, and `internal-api` are attached exclusively to `internal-net`.
- **Host Port Exposure:** Only `caddy` publishes host ports (`0.0.0.0:80->8080/tcp`, `[::]:80->8080/tcp`, `0.0.0.0:443->8443/tcp`, `[::]:443->8443/tcp`). Zero host ports are published by `postgres` (`5432/tcp`), `redis` (`6379/tcp`), `maildev` (`1025/tcp, 1080/tcp`), `internal-api` (`9000/tcp`), `backend` (`4000/tcp`), or `frontend` (`5173-5174/tcp`).
- **Process Hardening:** Every service in `docker-compose.yml` runs under an explicit non-root `user:` (`1000:1000` for `caddy`/`maildev`/`internal-api`/`backend`/`frontend`, `70:70` for `postgres`, `999:999` for `redis`), enforces `cap_drop: ["ALL"]` and `security_opt: ["no-new-privileges:true"]`, and contains zero Docker socket mounts.

---

## 3. Browser UI Verification (current evidence)

Re-captured after the Tessera rebrand by `scripts/pentest/verify_xss_browser.py`:

- [`docs/screenshots/state-a-vulnerable/storefront-xss-review.png`](../screenshots/state-a-vulnerable/storefront-xss-review.png) — baseline storefront rendering the attacker review (payload executes).
- [`docs/screenshots/state-a-vulnerable/attacker-capture-panel.png`](../screenshots/state-a-vulnerable/attacker-capture-panel.png) — capture panel showing the exfiltrated admin session JWT.
- [`docs/screenshots/state-a-vulnerable/telemetry-panel.png`](../screenshots/state-a-vulnerable/telemetry-panel.png) — Blue Team telemetry stream in baseline.
- [`docs/screenshots/state-b-patched/storefront-xss-escaped.png`](../screenshots/state-b-patched/storefront-xss-escaped.png) — hardened storefront rendering the same review as inert text.
- [`docs/screenshots/state-b-patched/attacker-capture-empty.png`](../screenshots/state-b-patched/attacker-capture-empty.png) — capture panel stays empty after the Module 03 fix.
- [`docs/screenshots/state-b-patched/telemetry-panel.png`](../screenshots/state-b-patched/telemetry-panel.png) — Blue Team telemetry stream in hardened state.

Full current run: [`ACT1_VERIFICATION_REPORT.md`](ACT1_VERIFICATION_REPORT.md).
