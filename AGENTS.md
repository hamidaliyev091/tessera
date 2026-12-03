# Tessera Course Lab — Agent & Contributor Guide

Dual-state university security course lab demonstrating 9 web security anti-patterns (**Baseline**) and their corresponding defenses (**Hardened** via `patches/01..09*.patch`) with live SSE telemetry.

## Architecture & Workspace Layout

- **Edge Proxy (`docker/caddy/`):** Custom `caddy:2-alpine` (`xcaddy` with `caddy-ratelimit` and `coraza-caddy/v2`, `ENV GOTOOLCHAIN=auto`). Sole service exposing host ports (`80:8080`, `443:8443`). Enforces the Demo Access Gate (`/gate-unlock`, `X-Demo-Gate`, `tessera_gate` cookie) returning `404` for unauthenticated scanners before Coraza evaluates gated traffic (`order coraza_waf after respond`).
- **Databases & Internal (`docker/`, `packages/database/`, `packages/internal/`):**
  - `postgres` (`postgres:16-alpine`, `PGDATA=/var/lib/postgresql/data/pgdata`, `internal-net`)
  - `redis` (`redis:7-alpine`, `internal-net`, pub/sub channel `tessera:telemetry`)
  - `maildev` (`maildev/maildev:2.1.0`, `internal-net`)
  - `internal-api` (`@tessera/internal`, port `9000` on `internal-net`, mock `/health` and `/metadata`)
- **Application Packages (`packages/`):**
  - `packages/shared` (`@tessera/shared`): Shared TypeScript domain interfaces (`UserPublic`, `Product`, `Review`, `Invoice`, `SecurityEvent`, etc.).
  - `packages/backend` (`@tessera/backend`): Express + TypeScript API on port `4000`, `tsx watch` hot reload.
  - `packages/frontend` (`@tessera/frontend`): React + Vite Storefront on port `5173`. Uses `esbuild: { jsx: 'automatic' }` without `@vitejs/plugin-react` so Vite dev mode complies with strict `script-src 'self'` CSP.
  - `packages/telemetry-panel` (`@tessera/telemetry-panel`): React + Vite dashboard served at `/telemetry/` on port `5174` using `EventSource('/api/telemetry/stream')`.
- **Operations & QA:**
  - `patches/01..09*.patch`: Reversible `git diff` patches generated from Baseline.
  - `scripts/patch.ps1` & `scripts/patch.sh`: `apply`, `revert`, `status` (auto-reloads Caddy on `01`, `03`, or `all`).
  - `scripts/reset-demo.ps1` & `scripts/reset-demo.sh`: Fast DB re-seed, authenticated Redis `FLUSHALL`, receipt cleanup, and a Caddy restart to clear in-process edge rate-limit zones (`<5s` total).
  - `tests/controls.test.ts`: Vitest dual-state suite (`Suite 0` Edge Gate, `Suite A` Storefront Smoke, `Suite B` Modules `01`–`09`).

## Key Commands (Windows PowerShell 5.1)

- Shell is **Windows PowerShell 5.1** (`pwsh` is not installed). Never use `&&` or `||` in PowerShell commands; use `;` with `$LASTEXITCODE` checks.
- Start stack: `docker compose up -d --build`
- Offline fallback (`https://tessera.local`): `& .\scripts\offline-fallback.ps1`
- Reset demo data: `& .\scripts\reset-demo.ps1`
- Toggle patches: `& .\scripts\patch.ps1 status` | `apply <01..09|all>` | `revert <01..09|all>`
- Typecheck all workspaces: `pnpm typecheck`
- Run Dual-State QA:
  - Baseline: `$env:TEST_MODE = "baseline"; pnpm test`
  - Hardened: `$env:TEST_MODE = "hardened"; pnpm test`
- Exploit/control matrix: `python scripts\pentest\verify_exploits.py --mode baseline|hardened --report <file>`
- Browser XSS/capture proof: `python scripts\pentest\verify_xss_browser.py --mode baseline|hardened --screenshot-dir <dir>`
- Live deployment check: `& .\scripts\deploy-verify.ps1 -BaseUrl https://<domain> -GateKey <key>`
- VPS bootstrap: `sudo bash deploy/vps-bootstrap.sh --domain <domain>` (generates strong secrets, UFW, Let's Encrypt, prints gate key)

## Modules 01–09 Quick Map

1. `01-auth-rate-limiting.patch`: `docker/caddy/Caddyfile` + `packages/backend/src/middleware/rateLimit.ts`
2. `02-parameterized-sql.patch`: `packages/backend/src/repositories/productRepo.ts`
3. `03-output-encoding-csp-cookies.patch`: `packages/frontend/src/components/ReviewItem.tsx` + `packages/backend/src/controllers/authController.ts` + `docker/caddy/Caddyfile`
4. `04-invoice-ownership.patch`: `packages/backend/src/controllers/invoiceController.ts`
5. `05-outbound-url-validation.patch`: `packages/backend/src/services/urlGuard.ts`
6. `06-strict-jwt-rbac.patch`: `packages/backend/src/middleware/auth.ts`
7. `07-path-containment.patch`: `packages/backend/src/controllers/receiptController.ts`
8. `08-dto-field-allowlist.patch`: `packages/backend/src/controllers/profileController.ts`
9. `09-atomic-checkout.patch`: `packages/backend/src/services/checkoutService.ts`

## Act 1 Attack Pack, Capture Panel & Pentest Kit (added 2026-11-30)

- **`docs/red-team/`** — Burp Suite setup, raw `.http` Repeater requests (they already include `X-Demo-Gate`), and the minute-by-minute `ACT1_STAGE_PLAYBOOK.md` two-act run of show.
- **Capture panel:** `packages/backend/src/routes/capture.ts` + `services/captureService.ts` expose `/api/capture/cb` (XSS callback listener) and `/api/capture/events` (feed API). Events are stored in Redis list `tessera:capture:events` (cleared by `reset-demo`) and logged as `xss_callback_received` telemetry.
- **Projector page:** `packages/backend/public/capture/` is backend-served at `/capture/` behind the edge gate. It must stay strict-CSP compatible: no inline `<script>`/`<style>`/inline handlers; render all captured data with `textContent` (never `innerHTML`).
- **Caddy context:** `/capture/*` is routed in `docker/caddy/Caddyfile`. Do not disturb the `# [MODULE-01-LOGIN-RATE-LIMIT]` or `# [MODULE-03-SECURITY-HEADERS]` context lines or `scripts/patch.ps1 status` will report `CONFLICT`.
- **`scripts/pentest/verify_exploits.py`** — stdlib HTTP PASS/FAIL matrix (`--mode baseline|hardened`, `--report docs/verification/*.md`, optional `--race`). Baseline expects 24 checks, hardened expects 30.
- **`scripts/pentest/verify_xss_browser.py`** — Playwright proof that the stored payload executes and reaches the capture panel in baseline and stays inert in hardened. Run `reset-demo` first; hardened rate limiting can answer `429` to stale login attempts.
- **`scripts/deploy-verify.ps1 -BaseUrl <url> [-GateKey <key>] [-SkipCertificateCheck]`** — verifies the live Demo Gate returns `404` without the gate, `200` with it, and that `/telemetry/` and `/capture/` serve. Automated offensive verification stays local-only.
- **`deploy/vps-bootstrap.sh`** — idempotent Ubuntu/Debian VPS bootstrap: installs Docker/UFW, generates strong `DEMO_GATE_KEY`/`JWT_SECRET`/`POSTGRES_PASSWORD`/`REDIS_PASSWORD`, sets `APP_DOMAIN` with a blank `CADDY_TLS_DIRECTIVE` for automatic Let's Encrypt HTTPS, starts the stack, and prints the gate key + Burp header. `deploy/VPS_QUICKSTART.md` has the DNS, verify and VS Code Remote-SSH workflows.
- **Environment contract:** `APP_DOMAIN` + `CADDY_TLS_DIRECTIVE` (`tls internal` local — blank on a real domain); Redis requires `REDIS_PASSWORD` via `REDIS_URL`; Postgres credentials come from `POSTGRES_*`; compose project name is `tessera`.
- **`../pentest-kit/`** — standalone authorized-engagement kit (scope lock, evidence log, findings, report skeleton, WSTG-style checklist). Keep it outside this repository.

## Coraza WAF & Splunk SIEM Bundle (added 2026-12-02)

- **WAF mode files (`docker/caddy/waf/`):** `waf-on.caddy` (`SecRuleEngine On`), `waf-detect.caddy` (`SecRuleEngine DetectionOnly`), `waf-off.caddy` (bypass), and `active.caddy` (defaults to `DetectionOnly` so Baseline QA and Act 1 exploits pass until toggled). `SecRuleEngine` must remain **after** `Include @coraza.conf-recommended`; `SecResponseBodyAccess Off` and `/api/telemetry/stream` bypass keep SSE and Vite HMR unbuffered; `SecRule id:10020` **must** appear **before** `Include @owasp_crs/*.conf` (since CRS `930130` runs in `phase:1`) to remove CRS `930130` strictly for `GET|HEAD` `^(?:/telemetry)?/@fs/app/node_modules/...(js|mjs|css|map)$` (without `..`, allowing `+`/space) so Vite's `env.mjs` loads while `/.env` and `/@fs/etc/passwd` stay blocked; `SecAction id:10015` (before `@owasp_crs/*.conf`) permits `PUT PATCH DELETE` for `/api/profile` and `/api/capture/events`; keep `SecAuditEngine RelevantOnly` without overriding `SecAuditLogRelevantStatus "^$"` (Coraza v3 suppresses rule audit writes if set to `^$`).
- **Compose override, log path & live Coraza tailer (`docker-compose.override.yml`, `packages/backend/src/services/corazaTailer.ts`):** Mounts `./docker/caddy/waf:/etc/caddy/waf:ro` (directory mount so atomic `mv` swaps take effect inside the container) and `${TESSERA_LOG_DIR:-./logs/caddy}:/var/log/caddy` into `caddy` (rw) and `backend` (`:ro`, both running as `user: "1000:1000"`). `corazaTailer.ts` tails `/var/log/caddy/coraza-audit.log` starting at EOF (`stat.size`), ignores empty `messages: []` and meta rules `^(949|980|100)`, deduplicates by `txId`, and calls `recordSecurityEvent({ layer: 'edge', eventType: 'waf_blocked' | 'waf_detected', ... })` so `/telemetry/` updates live via SSE.
- **UI architecture & design:** Storefront (`/`) uses a Light Industrial hardware-distributor palette (`#F7F7F5`/`#FFFFFF`/`#1E3A5F`), SKU-keyed monochrome CAD schematics (`ProductIcon.tsx`), an accessible slide-over **Details & Reviews** drawer (`CatalogView.tsx`), cart steppers + raw numeric input (`CartView.tsx`), inline receipt preview (`WalletInvoicesView.tsx`), and keeps `ReviewItem.tsx` untouched for Patch 03. `/telemetry/` and `/capture/` use a Matte Dark-SOC palette (`#0C0F14`/`#131820`), single top academic notice strip (no duplicate footer banners), structured CRS rule badges, and signature-guarded strict-CSP DOM rendering (`capture.js`).
- **Live toggle & demo probe (`scripts/waf-toggle.sh`, `scripts/live-demo-probe.sh`):** `waf-toggle.sh on|pause|off|status` performs atomic `cp`+`mv`, `caddy validate`, and zero-downtime `caddy reload` (`MSYS_NO_PATHCONV=1` set for Windows Git Bash). `live-demo-probe.sh qa|browser|continuity|loop` tests normal browser/Vite assets + API routes (asserting `0` Coraza audit hits in `browser` mode) plus real Path Traversal, Command Injection, SQLi, and Stored/Param XSS probes with a background zero-downtime health probe. Do not run `reset-demo` during zero-downtime WAF loops because it restarts Caddy.
- **Splunk & encrypted tunnel assets (`deploy/splunk/`):** `vps/{inputs.conf,outputs.conf,99-splunk-tunnel.conf,setup-vps-splunk.sh,add-splunk-key.sh}` for idempotent VPS Universal Forwarder + locked-down `splunk-tunnel` SSH setup (`127.0.0.1:9997`), and `vm/{props.conf,splunk-alert-query.spl,tessera-splunk-tunnel.service,setup-splunk-vm.sh,tessera_telegram_alert/}` for 1-click local Splunk VM setup + Coraza-only (`sourcetype="tessera:coraza:json"`, parsing `messages{}.error_message` for OWASP CRS rule IDs and `transaction.is_interrupted`) real-time Telegram alerts (`15s` throttle).
- **Presentation & refreshed screenshots (`docs/presentation/`, `docs/screenshots/`):** 12-slide Gruvbox Editorial deck (`tessera-presentation.html`, `tessera-presentation.pdf`, `tessera-presentation.pptx`), stage runbook (`PRESENTATION_PLAN.md`), scrubbed visual assets (`assets/`), and refreshed 2x screenshots in `docs/screenshots/{state-a-vulnerable,state-b-patched}/`.

## Coding & Hygiene Rules

- Never add CTF flags, `"vulnerable"` / `"TODO: fix"` comments, or external font/CDN URLs.
- All frontend `fetch()` calls must use `credentials: 'include'` and never read `document.cookie` (Module 03 `HttpOnly` requirement).
- Keep `packages/frontend` and `packages/telemetry-panel` free of inline `<script>`/`<style>` tags so strict `script-src 'self'` CSP works in Vite dev mode.
- Wait on `pnpm install` / `git commit` until instructed by the coordinator.
