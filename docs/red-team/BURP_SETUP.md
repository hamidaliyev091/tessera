# Burp Suite Setup — Tessera Course Lab

Setup for the **Act 1 live attack** on the self-owned local classroom stack. Target: `https://localhost` (Caddy, self-signed local CA). On the deployed demo domain, replace `localhost` with your domain everywhere (including the `Host:` header) — the app behaves identically.

---

## 0. Prerequisites

```powershell
docker compose up -d
& .\scripts\patch.ps1 revert all     # all 9 modules BASELINE
& .\scripts\reset-demo.ps1           # clean accounts, reviews, invoices, telemetry
```

- Gate key: value of `DEMO_GATE_KEY` in `.env` (default `tessera-local-dev`).
- Burp Suite Community or Professional (Professional only needed if you want Scanner; the demo only needs Repeater/Intruder).

### Seeded classroom accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| Customer (victim A) | `alice@tessera.edu` | `CourseLab!Alice2026` |
| Customer (victim B / attacker) | `bob@tessera.edu` | `CourseLab!Bob2026` |
| Merchant | `merchant@tessera.edu` | `CourseLab!Merch2026` |
| Admin (XSS victim) | `admin@tessera.edu` | `CourseLab!Admin2026` |

---

## 1. Project, scope, and browser

1. **New project** → `tessera-act1.burp` (permanent).
2. **Target → Scope** → add `https://localhost` (or your demo domain). Uncheck "Use advanced scope control".
3. **Proxy → Intercept** → off. The demo is driven from **Repeater** and **Intruder**; the browser is only used for the victim view and gate cookie.
4. Open Burp's browser (or your own browser with the Burp CA trusted) and visit:
   `https://localhost/gate-unlock?key=tessera-local-dev`

   This sets the `tessera_gate` HttpOnly cookie. After that, the browser passes the Demo Gate without any header — useful for the victim tabs. Accept the local certificate warning once.

> The gate key must match `.env`. On the deployed domain use `https://<your-domain>/gate-unlock?key=<key>`.

---

## 2. Demo Gate for Repeater requests (already pre-baked)

Every request in `docs/red-team/http/*.http` already contains:

```http
X-Demo-Gate: tessera-local-dev
```

So you do **not** need a Match & Replace rule for the demo. If you build requests by hand and want the header added automatically:

**Settings → Proxy → Match and replace → Add** (type **Request header**, regex on):

```text
Match:   ^Host: .*$
Replace: $0\r\nX-Demo-Gate: tessera-local-dev
```

If your Burp build does not expand `$0`, use this variant (User-Agent is always present):

```text
Match:   ^User-Agent: .*$
Replace: $0\r\nX-Demo-Gate: tessera-local-dev
```

If Match & Replace gives you trouble on stage, fall back to the pre-baked header in the `.http` files and to the `tessera_gate` browser cookie for the browser tabs. That is sufficient for the whole demo.

---

## 3. Getting session cookies for authenticated requests

Two options.

**Option A — browser login + Proxy history (recommended):**

1. In the Burp browser, sign in as the account you need (`Sign In` button on the storefront).
2. Find the `POST /api/auth/login` request in **Proxy → HTTP history**.
3. Right-click → **Send to Repeater**. The `Cookie: tessera_token=…` header is already on the follow-up requests; for the first Repeater request, copy the token from the login **response** `Set-Cookie`.

**Option B — one curl command per account:**

```powershell
$gate = "tessera-local-dev"
curl.exe -sk -D - -o NUL `
  -H "X-Demo-Gate: $gate" `
  -H "Content-Type: application/json" `
  -d '{"email":"alice@tessera.edu","password":"CourseLab!Alice2026"}' `
  https://localhost/api/auth/login
```

Copy `tessera_token=<value>` out of the `Set-Cookie` line, then replace the placeholder in the relevant `.http` file:

- `03-stored-xss-review.http` → **Bob** cookie (attacker posting the payload)
- `04-idor-invoice.http`, `07-path-traversal.http`, `08-mass-assignment.http`, `09-checkout-negative.http` → **Alice** cookie
- `05-ssrf-webhook.http` → **Merchant** cookie

> The JWT is a bearer token in a cookie, so it works for at least 2 hours. If a request starts returning `401`, sign in again and refresh the cookie.

---

## 4. Repeater workflow

1. Open the `.http` file, select **all** of it, paste it into a **Burp Repeater** request tab (Ctrl+Shift+V in Burp's Repeater tab does replace-all; selecting the whole request and pasting also works).
2. Set the Repeater target (`Esc`-adjacent target field): `https://localhost` port `443` (or your domain, port `443`).
3. Keep **Repeater → settings → “Update Content-Length”** enabled; if you edit a JSON body, Burp recalculates it. (The pre-baked values are correct as shipped.)
4. `Send`. Compare the response with the expected results in `ACT1_STAGE_PLAYBOOK.md`.
5. Rename each tab to the module number (`01-BruteForce`, `02-SQLi`, …) **before** class. The Blue Team demo relies on hitting `Send` again on the exact same untouched tab after each fix.

| Burp tab from file | Module |
| :--- | :--- |
| `01-login-bruteforce.http` | 01 — Auth rate limiting |
| `02-sqli-search.http` | 02 — SQL injection (row dump) |
| `02b-sqli-union.http` | 02 — SQL injection (credential dump) |
| `03-stored-xss-review.http` | 03 — Stored XSS payload post |
| `03b-stolen-admin-token.http` | 03 — Replay stolen admin JWT |
| `04-idor-invoice.http` | 04 — IDOR / broken access control |
| `05-ssrf-webhook.http` | 05 — SSRF to `internal-api` |
| `06-jwt-alg-none.http` | 06 — Broken JWT verification / RBAC |
| `07-path-traversal.http` | 07 — Path traversal (Tier 2) |
| `08-mass-assignment.http` | 08 — Mass assignment (Tier 2) |
| `09-checkout-negative.http` | 09 — Checkout business logic (Tier 2) |
| `00-gate-check.http` | Demo Gate sanity check |

---

## 5. Intruder for Module 01 (brute force)

1. Send `01-login-bruteforce.http` to **Intruder**.
2. `Positions` → **Clear §** → highlight the password value (`WrongPassword1`) → **Add §**.
3. `Payloads` → Simple list → `WrongPassword1`, `WrongPassword2`, … `WrongPassword10` (or any 6–10 wrong guesses).
4. `Settings` → request rate: start at ~5 req/s so the edge is readable on the projector.
5. Start attack.
6. **Baseline:** every row `401`; no lockout, no `429`. The account can be guessed indefinitely.
7. **Hardened (Module 01 applied):** `429 Too Many Requests` rows appear (edge ~20/min/IP, backend 5/min/account+IP) and the Telemetry Panel lights up with `rate_limit_exceeded`.

To prove the attack *works* rather than just "not blocked", append one final payload with the correct password (`CourseLab!Bob2026`) in the baseline state — it returns `200` even after the wrong guesses, which is the classroom money shot for “no rate limiting”.

---

## 6. Module 06 forged token (no JWT extension needed)

`06-jwt-alg-none.http` contains a pre-built `alg: none` token for `alice@tessera.edu` with `role: admin` and an empty signature:

```text
eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJpZCI6MSwiZW1haWwiOiJhbGljZUBtZXJpZGlhbi5lZHUiLCJyb2xlIjoiYWRtaW4ifQ.
```

Baseline `authenticate()` accepts `alg: none` and trusts the decoded `role`, so `/api/admin/overview` returns `200` and dumps all users. Hardened it returns `401`, and a real customer token returns `403`.

`03b-stolen-admin-token.http` is for the second half of the XSS story: paste the admin JWT captured in the Attacker Capture Panel and call `/api/admin/overview` from the attacker side.

---

## 7. Projector tabs

| Tab | URL |
| :--- | :--- |
| Victim storefront (Admin signed in) | `https://localhost/` |
| Attacker Burp | Burp Repeater tabs |
| **Attacker Capture Panel** | `https://localhost/capture/` |
| **Blue Team Live Telemetry** | `https://localhost/telemetry/` |

Open the capture panel and telemetry panel **before** Act 1 starts, and press **Clear feed** on the capture panel so the first callback is visually obvious.

---

## 8. Reset between rehearsals

```powershell
& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1
& .\scripts\patch.ps1 status
```

`reset-demo` re-seeds PostgreSQL, flushes Redis (which also clears the capture feed), and deletes generated receipt files — about 1 second.
