# Pre-Stage Verification Report — Tessera Course Lab

**Date:** 2026-11-30 (Asia/Baku)
**Target:** `https://localhost` Docker stack (baseline/hardened dual-state) and `https://tessera.local` offline mode
**Scope:** hands-off pre-presentation pass: raw Burp replay, sequential Act 1→Act 2 stage simulation, offline fallback audit, and documentation ground-truth audit. Temporary verification runners were deleted after the run.

---

## 1. Results summary

| Test | Scope | Result |
| :--- | :--- | :--- |
| **1 — Raw Burp `.http` replay** | 12 request files, 30 checks (headers, Content-Length, statuses, payload outcomes) | **PASS — 30/30** |
| **2 — Sequential Act 2 simulation** | Modules `01`→`06` live on one stack, baseline attack → single patch → blocked → telemetry → smoke | **PASS — 33/33** |
| **3 — Offline `tessera.local` audit** | overlay validation, AST, hosts safety, `tls internal` routing, live `--resolve` test | **PASS** |
| **4 — Playbook/runbook ground truth** | 4 stage docs: paths, functions, credentials, gate keys, URLs, commands, status codes | **PASS — 24/24** |

Final state: **BASELINE**, all 9 patches `BASELINE`, stack healthy, `deploy-verify.ps1 -BaseUrl https://localhost` → **9/9**, typecheck **0 errors**.

---

## 2. Hot-reload latency (Modules 01–06)

Measured wall-clock from applying only that single patch (`patch.ps1 apply 0X`) until the defense was live over `https://localhost` on the already-running stack. No container rebuild/restart.

| Module | Defense observed | Hot-reload |
| :--- | :--- | :--- |
| `01` Auth rate limiting | `429 Too Many Requests` live | **2.46 s** |
| `02` Parameterized SQL | SQLi returns `0` rows | **1.27 s** |
| `03` XSS/CSP/cookies | `script-src 'self'` + escaped render live (cookie flags verified immediately after) | **1.09 s** |
| `04` Invoice ownership | `403` on cross-user invoice | **1.31 s** |
| `05` SSRF URL guard | `403` private/loopback egress | **1.37 s** |
| `06` Strict JWT/RBAC | forged `alg:none` JWT `401` | **1.11 s** |

All well under the 10 s gate; no rebuild was required.

### Test 2 defensive evidence

- `01`: baseline 6× `401`; patched `429`; telemetry `rate_limit_exceeded`; Alice can still log in.
- `02`: baseline 6 rows; patched 0 rows; normal `Token` search still works. *(No SQLi event is emitted by design; the defense is a clean parameterized `200/0-row` response. Telemetry API verified healthy.)*
- `03`: baseline review stored raw + browser captured admin cookie; patched CSP + escaped render + `HttpOnly; SameSite=Lax; Secure`; same review stored but inert; `/capture/` stayed empty; no new `xss_callback_received`; clean review still `201`.
- `04`: baseline `200` (Bob's invoice as Alice); patched `403`; telemetry `ownership_violation`; own invoice still `200`.
- `05`: baseline `200 allowed=true` (internal metadata); patched `403`; telemetry `webhook_delivery_blocked`; merchant webhook config still `200`.
- `06`: baseline forged JWT `200`; patched `401`; telemetry `jwt_verification_failed`; real admin `200`, customer `403`.

---

## 3. Offline fallback evidence

- `docker compose -f docker-compose.offline.yml config` → exit `0`, **zero warnings** (overlay is now self-validating).
- Merged `docker compose -f docker-compose.yml -f docker-compose.offline.yml config` → exit `0`.
- `scripts/offline-fallback.ps1` PowerShell AST parse → **0 errors**; no executable hosts-file writes.
- Caddy offline mode (`APP_DOMAIN=tessera.local`, `CADDY_TLS_DIRECTIVE=tls internal`) → **Valid configuration**.
- Live test: `offline-fallback.ps1` exit `0`; `https://tessera.local/api/health` and `/` → `200` (tested with `curl --resolve`, hosts file untouched); localhost stack restored and healthy afterwards; Caddy env back to `APP_DOMAIN=localhost`.

---

## 4. Documentation ground truth evidence

- 21 referenced repo paths exist; 12 function/line symbols resolve against the committed baseline or patch files.
- 12/12 `docs/red-team/http/*.http` files referenced; XSS payload matches the playbook; the forged `alg:none` token decodes to `alice@tessera.edu` / `admin`.
- 4 documented accounts + passwords validate against `seed.sql` and live logins.
- Gate key matches `.env` (`tessera-local-dev`); zero stale pre-rebrand markers (`demo.local`, `CADDY_DOMAIN`, `CADDY_TLS_MODE`, old gate keys).
- Live endpoint claims verified: storefront `/`, `/api/health` (with/without gate), `/telemetry/`, `/capture/`, `/gate-unlock` redirect.
- VPS quickstart paths/commands/env names present; `vps-bootstrap.sh` supports `--domain/--email/--dry-run/--mask-key`; `deploy-verify.ps1` supports `-BaseUrl/-GateKey`.

---

## 5. Fixes applied during this pass

1. `docs/red-team/http/01-login-bruteforce.http`: `Content-Length` corrected `56 → 55` (Tessera email is one byte shorter).
2. `docs/red-team/http/06-jwt-alg-none.http`, `docs/red-team/ACT1_STAGE_PLAYBOOK.md`, `docs/red-team/BURP_SETUP.md`: regenerated the forged `alg:none` token so its base64 payload uses `alice@tessera.edu` (previously a stale pre-rebrand email was hidden inside the base64 payload).
3. `docker-compose.offline.yml`: added project name and image tags so the standalone overlay file validates (`config` exit `0`, zero warnings).
4. `scripts/offline-fallback.ps1`: proper handling of Docker Compose's native stderr under `$ErrorActionPreference='Stop'` (previously a successful `up -d` could terminate the script).
5. `scripts/deploy-verify.ps1`: auto-accept the local Caddy self-signed CA for `localhost`/`tessera.local`, so the documented `-BaseUrl https://localhost` command passes 9/9 without an extra flag.
6. `deploy/VPS_QUICKSTART.md`: explicit `.env` contract including `CADDY_TLS_DIRECTIVE` semantics.

---

## 6. Closeout state

- `scripts/patch.ps1 revert all` → all 9 `BASELINE`.
- `scripts/reset-demo.ps1` → clean seeded DB/Redis/telemetry (~3 s including Caddy restart to clear edge zones).
- `scripts/deploy-verify.ps1 -BaseUrl https://localhost` → **9/9 passed**.
- `pnpm -r typecheck` → **0 errors**.
- Docker Compose project `tessera` healthy; stack left running in BASELINE for rehearsal.
