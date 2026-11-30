# Live Remediation Guide — Tessera Course Lab

Classroom instructor stage runbook for live defensive engineering demonstrations. Each core module (`01`–`06`) is structured for a **under-60-second** inspection, edit (or patch application), live verification, and Telemetry Panel readout.

---

## 1. Pre-Class Reset & Projector Setup

### A. Reset State to Clean Baseline (< 5s)

Run from the repository root in Windows PowerShell 5.1 (or bash via `./scripts/reset-demo.sh` / `./scripts/patch.sh`):

```powershell
& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1
```

Confirm all 9 modules show `BASELINE`:

```powershell
& .\scripts\patch.ps1 status
```

### B. Unlock the Demo Access Gate

1. Open your browser and visit:
   `https://localhost/gate-unlock?key=tessera-local-dev`
   *(Replace `localhost` with your VPS domain if teaching over a public HTTPS tunnel, or `tessera.local` for offline fallback.)*
2. Accept the self-signed local certificate warning if running on `localhost` / `tessera.local`.
3. The edge proxy sets the `tessera_gate` `HttpOnly` cookie and redirects to the Storefront (`/`).

### C. Projector Tab Layout

- **Tab 1 (Storefront):** `https://localhost/`
- **Tab 2 (Live Telemetry Panel):** `https://localhost/telemetry/`
- **Tab 3 (Attacker Capture Panel):** `https://localhost/capture/` — press **Clear feed** right before Act 1 so the first XSS callback is unmissable.
- **Terminal / Editor:** Repository root open in your IDE alongside a PowerShell 5.1 prompt.

> Act 1 (Red Team) counterpart: [`docs/red-team/ACT1_STAGE_PLAYBOOK.md`](../red-team/ACT1_STAGE_PLAYBOOK.md) and the raw Burp requests in [`docs/red-team/http/`](../red-team/http/). After each fix below, re-send the exact same untouched Repeater tab.

> [!NOTE]
> All live `curl.exe` or PowerShell API calls outside the browser must include `-H "X-Demo-Gate: tessera-local-dev"` so Caddy forwards them past the Demo Access Gate.

---

## 2. Core Classroom Modules (01–06) — Live < 60s Walkthroughs

### Module 01 — Edge & Route Rate Limiting on Login

- **Target Files:**
  - `docker/caddy/Caddyfile` (`# [MODULE-01-LOGIN-RATE-LIMIT]`)
  - `packages/backend/src/middleware/rateLimit.ts` (`loginRateLimiter`)
- **Anti-Pattern Inspection:**
  - `Caddyfile` forwards `/api/auth/login` with no request rate limit.
  - `loginRateLimiter` in `rateLimit.ts` is a pass-through (`next()`), allowing unlimited password-guessing attempts.
- **Defensive Edit / Patch:**
  - Add Caddy `rate_limit` (`5` requests / `1m` per client IP) inside `handle /api/auth/login` AND enforce a Redis-backed fixed-window counter in `loginRateLimiter` that logs `rate_limit_exceeded` and returns `429`.
  - Stage shortcut:
    ```powershell
    & .\scripts\patch.ps1 apply 01
    ```
    *(Automatically reloads Caddy via `docker compose exec -T caddy caddy reload`.)*
- **Live Verification (< 15s):**
  ```powershell
  1..6 | ForEach-Object {
    curl.exe -sk -o NUL -w "Attempt $_ -> %{http_code}`n" `
      -H "X-Demo-Gate: tessera-local-dev" `
      -H "Content-Type: application/json" `
      -d '{"email":"bob@tessera.edu","password":"wrong"}' `
      https://localhost/api/auth/login
  }
  ```
  Attempts `1`–`5` return `401`; attempt `6` returns `429`.
- **Telemetry Panel Observation:**
  - `/telemetry/` shows a `rate_limit_exceeded` (`429`) event on layer `auth`/`edge` for `/api/auth/login`.

---

### Module 02 — Parameterized SQL Queries

- **Target File:** `packages/backend/src/repositories/productRepo.ts` (`listProducts`)
- **Anti-Pattern Inspection:**
  - `listProducts(q, category)` builds SQL using template literal interpolation:
    `WHERE (name ILIKE '%${q}%' OR description ILIKE '%${q}%')`.
  - Searching `' OR '1'='1` breaks out of the string literal and dumps every catalog item.
- **Defensive Edit / Patch:**
  - Validate `{ q, category }` with a bounded Zod schema (`q` max 100 chars, `category` max 50 chars) and replace string interpolation with parameterized `$1` / `$2` placeholders passed to `pool.query(sql, params)`.
  - Stage shortcut:
    ```powershell
    & .\scripts\patch.ps1 apply 02
    ```
- **Live Verification (< 15s):**
  ```powershell
  curl.exe -sk -H "X-Demo-Gate: tessera-local-dev" "https://localhost/api/products?q=%27%20OR%20%271%27%3D%271"
  ```
  - **Baseline:** returns all 6 products.
  - **Hardened:** returns `{"products":[]}` (`200` OK, zero unintended rows); normal search `?q=Token` still returns matching hardware.
- **Telemetry Panel Observation:**
  - Normal queries succeed cleanly; no raw SQL errors leak to the browser.

---

### Module 03 — Output Encoding, Strict CSP, and HttpOnly Cookies

- **Target Files:**
  - `packages/frontend/src/components/ReviewItem.tsx`
  - `packages/backend/src/controllers/authController.ts`
  - `docker/caddy/Caddyfile` (`# [MODULE-03-SECURITY-HEADERS]`)
- **Anti-Pattern Inspection:**
  - `ReviewItem.tsx` renders user reviews with `dangerouslySetInnerHTML={{ __html: review.body }}`.
  - `authController.ts` sets `res.cookie('tessera_token', token, { path: '/' })` without `httpOnly`, `sameSite`, or `secure`.
  - `Caddyfile` emits only `X-Content-Type-Options "nosniff"` (no `Content-Security-Policy`).
- **Defensive Edit / Patch:**
  - Render `<p className="review-body">{review.body}</p>` in `ReviewItem.tsx`.
  - Set `{ httpOnly: true, sameSite: 'lax', secure: true, path: '/' }` in `authController.ts`.
  - Add `Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"` and `Referrer-Policy` / `X-Frame-Options` in `Caddyfile`.
  - Stage shortcut:
    ```powershell
    & .\scripts\patch.ps1 apply 03
    ```
- **Live Verification (< 15s):**
  ```powershell
  curl.exe -skI -H "X-Demo-Gate: tessera-local-dev" https://localhost/ | findstr /I "Content-Security-Policy"
  curl.exe -skD - -o NUL -H "X-Demo-Gate: tessera-local-dev" -H "Content-Type: application/json" `
    -d '{"email":"alice@tessera.edu","password":"CourseLab!Alice2026"}' https://localhost/api/auth/login | findstr /I "Set-Cookie"
  ```
  Confirm `script-src 'self'` is present on `/` and `HttpOnly; SameSite=Lax; Secure` is present on `tessera_token`.
- **Attacker Capture Panel check:**
  - Clear the capture feed, re-post/reload the poisoned review from Act 1, and open product 1 as the victim. The payload now renders as inert text and the panel must stay empty — the projector proof that both the raw-HTML sink and the cookie exposure are gone.
- **Telemetry Panel Observation:**
  - Storefront session continues working normally (credentials are hydrated via `/api/auth/me` rather than `document.cookie`).

---

### Module 04 — Object-Level Authorization (Invoice Ownership)

- **Target File:** `packages/backend/src/controllers/invoiceController.ts` (`getInvoiceById`)
- **Anti-Pattern Inspection:**
  - `getInvoiceById` queries `SELECT ... FROM invoices WHERE id = $1` without verifying `invoice.user_id === req.user.id` (or `admin` role).
  - Logged in as Alice (`id=1`), requesting `/api/invoices/2` returns Bob's (`id=2`) invoice.
- **Defensive Edit / Patch:**
  - Check `invoice.user_id !== req.user.id && req.user.role !== 'admin'`, record an `ownership_violation` telemetry event, and return `403`.
  - Stage shortcut:
    ```powershell
    & .\scripts\patch.ps1 apply 04
    ```
- **Live Verification (< 15s):**
  - Log in as Alice in Tab 1 (or via `curl.exe -c cookies.txt`), then request `GET /api/invoices/2`:
  - **Baseline:** `200 OK` (Bob's invoice).
  - **Hardened:** `403 Forbidden`; Alice's own `/api/invoices/1` still returns `200 OK`.
- **Telemetry Panel Observation:**
  - `/telemetry/` highlights `ownership_violation` (`403`) on layer `api` with actor `alice@tessera.edu` and path `/api/invoices/2`.

---

### Module 05 — Outbound URL Validation (SSRF & Egress Guard)

- **Target File:** `packages/backend/src/services/urlGuard.ts` (`validateAndFetchWebhook`)
- **Anti-Pattern Inspection:**
  - `validateAndFetchWebhook(targetUrl)` passes merchant-supplied URLs straight to `fetch(targetUrl)`.
  - Entering `http://internal-api:9000/metadata` in Merchant Webhooks reaches the isolated `internal-net` metadata service.
- **Defensive Edit / Patch:**
  - Enforce `https:` scheme only, hostname allowlist (`WEBHOOK_ALLOWED_HOSTS`), `dns.lookup({ all: true })` private/loopback/link-local/RFC1918/ULA CIDR rejection (IPv4 & IPv6), `redirect: 'manual'`, and timeout abort; record `webhook_delivery_blocked` on rejection.
  - Stage shortcut:
    ```powershell
    & .\scripts\patch.ps1 apply 05
    ```
- **Live Verification (< 15s):**
  - Log in as `merchant@tessera.edu` (`CourseLab!Merch2026`) in Storefront -> **Merchant Webhooks** and test `http://internal-api:9000/metadata` or `https://169.254.169.254`.
  - **Baseline:** `200 OK` (`allowed: true`) returning internal metadata JSON.
  - **Hardened:** `403 Forbidden` explaining scheme/host/CIDR policy rejection.
- **Telemetry Panel Observation:**
  - **Recent Outbound Webhook Deliveries** table shows `BLOCKED` badge alongside `http://internal-api:9000/metadata` and `https://169.254.169.254`.

---

### Module 06 — Strict JWT Algorithm Verification & Server-Side RBAC

- **Target File:** `packages/backend/src/middleware/auth.ts` (`authenticate`, `requireRole`)
- **Anti-Pattern Inspection:**
  - `authenticate` uses `jwt.decode` to accept `alg: "none"`, falls back to a hardcoded `'tessera-dev-secret'`, and trusts `decoded.role` directly without querying `users`.
- **Defensive Edit / Patch:**
  - Require configured `JWT_SECRET` (fail closed if missing), call `jwt.verify(token, secret, { algorithms: ['HS256'] })`, re-fetch `{ id, email, role }` from PostgreSQL `users`, and reject invalid/forged tokens with `401` (`jwt_verification_failed`) and unauthorized roles with `403` (`rbac_denied`).
  - Stage shortcut:
    ```powershell
    & .\scripts\patch.ps1 apply 06
    ```
- **Live Verification (< 15s):**
  - Send an `alg: none` admin JWT in `Authorization: Bearer <forged>` to `GET /api/admin/overview`:
  - **Baseline:** `200 OK` exposing all user records.
  - **Hardened:** `401 Unauthorized`; Alice's valid customer cookie returns `403 Forbidden`; `admin@tessera.edu` returns `200 OK`.
- **Telemetry Panel Observation:**
  - `/telemetry/` logs `jwt_verification_failed` (`401`) and `rbac_denied` (`403`) on layer `auth`.

---

## 3. Extra Modules (07–09) — Summary Reference

| Module | File Path | Anti-Pattern (Baseline) | Defensive Control (Hardened) | Quick Verification & Telemetry |
| :--- | :--- | :--- | :--- | :--- |
| **07 — Path Containment** | `packages/backend/src/controllers/receiptController.ts` | `path.join(RECEIPTS_DIR, file)` allows `../` traversal via `?file=` | Basename/regex check + `path.resolve` prefix containment inside `RECEIPTS_DIR` (`400`) | `GET /api/invoices/1/receipt?file=../../../package.json` returns `400`; `path_traversal_blocked` event |
| **08 — DTO Field Allowlist** | `packages/backend/src/controllers/profileController.ts` | `PATCH /api/profile` accepts `role` and `wallet_cents` from body | Zod `.strict()` schema allowing only `displayName` and `bio` (`400` on extra keys) | `PATCH /api/profile` with `{"wallet_cents":99999}` returns `400`; `mass_assignment_blocked` event |
| **09 — Atomic Checkout** | `packages/backend/src/services/checkoutService.ts` | Accepts negative quantities (`-2`) and runs non-transactional read-delay-write | Positive integer Zod validation (`400`) + `BEGIN`/`COMMIT` with `FOR UPDATE` row locks (`409`) | Negative quantity returns `400`; 5 concurrent `SINGLEUSE50` checkouts produce 1x `201` and 4x `409` |

---

## 4. Resetting After Class or Switching States

- **Apply all 9 defensive patches at once:**
  ```powershell
  & .\scripts\patch.ps1 apply all
  ```
- **Revert back to baseline & re-seed database:**
  ```powershell
  & .\scripts\patch.ps1 revert all
  & .\scripts\reset-demo.ps1
  ```
- **Run automated dual-state QA verification:**
  ```powershell
  $env:TEST_MODE = "baseline"; pnpm test
  $env:TEST_MODE = "hardened"; pnpm test
  ```
