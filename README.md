# Tessera Course Lab

**Tessera Course Lab** is a realistic, dual-state e-commerce security teaching application built by **Hamid, Royala, Murad, and Rahim**. It demonstrates **zero-downtime Coraza WAF (OWASP CRS v4)** edge protection, **encrypted log shipping to Splunk Enterprise over an SSH reverse tunnel**, **real-time Telegram alerting**, live **SSE telemetry**, and **9 reversible code-level security modules** (`Baseline` vs. `Hardened`).

> [!NOTE]
> All accounts, orders, products, and internal metadata endpoints are simulated classroom data for local or gated instructional use.

---

## Architecture Overview

```
Red Team (Browser / Kali / Burp)
        │  HTTPS :443 + Demo Access Gate (X-Demo-Gate / tessera_gate)
        ▼
  [ caddy ]  (edge-net, Coraza WAF OWASP CRS v4 + caddy-ratelimit + TLS + CSP)
   ├── No Demo Gate?  ──► 404 Not Found (stealth perimeter)
   ├── WAF ON / PAUSE ──► /var/log/caddy/{access,coraza-audit}.log
   │                         ├──► backend live tail ──► /telemetry/ (EDGE SSE)
   │                         └──► Splunk UF ──► SSH Reverse Tunnel ──► Local Splunk VM ──► Telegram Bot
   ├── /telemetry/*   ──► [ telemetry-panel :5174 ]  (Dark-SOC React + SSE)
   ├── /capture/*     ──► [ backend  :4000 ]         (Attacker Capture Panel, XSS callback feed)
   ├── /api/*         ──► [ backend  :4000 ]         (Express + TypeScript, edge-net + internal-net)
   └── /*             ──► [ frontend :5173 ]         (Light-Industrial Storefront, React + Vite)

  internal-net (Docker internal: true — zero host port bindings)
   ├── [ postgres :5432 ]  (7 tables: users, products, reviews, invoices, coupons, webhook_configs, security_events)
   ├── [ redis    :6379 ]  (Rate-limit counters + tessera:telemetry pub/sub)
   ├── [ maildev  :1025 ]  (Local SMTP sink)
   └── [ internal-api :9000 ]  (Simulated internal metadata target for Module 05 SSRF demo)
```

### Container Topology

- **Core Infrastructure Services (5):** `caddy`, `postgres`, `redis`, `maildev`, `internal-api`
- **Hot-Reload Course App Services (2):** `backend` (API + SSE + Coraza log tailer), `frontend` (Storefront `:5173` + Telemetry Panel `:5174`)
- **Container Hygiene:** Non-root UIDs across every service, `cap_drop: ["ALL"]`, `no-new-privileges:true`, zero Docker socket mounts, and `caddy` as the sole service publishing host ports (`80`, `443`).

---

## Presentation & Stage Deck

- **Interactive HTML Deck (with PDF & `.pptx` export):** [`docs/presentation/tessera-presentation.html`](docs/presentation/tessera-presentation.html)
- **Editable PowerPoint / Canva Deck:** [`docs/presentation/tessera-presentation.pptx`](docs/presentation/tessera-presentation.pptx)
- **16:9 Slide PDF:** [`docs/presentation/tessera-presentation.pdf`](docs/presentation/tessera-presentation.pdf)
- **Stage Runbook & Checklist:** [`docs/presentation/PRESENTATION_PLAN.md`](docs/presentation/PRESENTATION_PLAN.md)

---

## Quick Start (Local Classroom Workstation)

### Prerequisites

- Docker Desktop (running)
- Node.js 22+ & `pnpm`
- Windows PowerShell 5.1 (`scripts/*.ps1`) or Bash (`scripts/*.sh`)

### 1. Configure Environment & Start Stack

```powershell
Copy-Item .env.example .env -ErrorAction SilentlyContinue
docker compose up -d --build
```

### 2. Unlock Demo Gate & Open Tabs

1. Visit `https://localhost/gate-unlock?key=tessera-local-dev` (accept the local self-signed TLS cert on first visit).
2. Storefront: `https://localhost/`
3. Live Telemetry Panel: `https://localhost/telemetry/`

### Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| Customer | `alice@tessera.edu` | `CourseLab!Alice2026` |
| Customer | `bob@tessera.edu` | `CourseLab!Bob2026` |
| Merchant | `merchant@tessera.edu` | `CourseLab!Merch2026` |
| Admin | `admin@tessera.edu` | `CourseLab!Admin2026` |

### Stage panels (open before class)

| Panel | URL | Purpose |
| :--- | :--- | :--- |
| **Attacker Capture Panel** | `https://localhost/capture/` | Live feed of XSS-exfiltrated session cookies (Module 03). Stays empty after remediation. |
| **Blue Team Telemetry View** | `https://localhost/telemetry/` | Live `429` / `403` / validation / blocked-egress stream |

![Attacker Capture Panel](docs/screenshots/state-a-vulnerable/attacker-capture-panel.png)

---

## Classroom Demo Workflow

Use the patch & reset scripts from the repository root:

```powershell
# Inspect current state (BASELINE vs APPLIED) for modules 01..09
& .\scripts\patch.ps1 status

# Apply one module live during lecture (auto-reloads Caddy when 01 or 03 changes)
& .\scripts\patch.ps1 apply 01

# Revert all patches and reset database + Redis + receipts in < 5 seconds
& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1
```

*(Linux/macOS equivalents: `./scripts/patch.sh` and `./scripts/reset-demo.sh`.)*

### Zero-Downtime Coraza WAF Toggle & Continuity Probes

Toggle Coraza between **Blocking (`403`)**, **Paused (`DetectionOnly`)**, and **Off** in-place with zero dropped connections:

```bash
bash scripts/waf-toggle.sh status
bash scripts/waf-toggle.sh on       # SecRuleEngine On -> blocks attacks with HTTP 403
bash scripts/waf-toggle.sh pause    # DetectionOnly    -> logs attacks, lets exploits reach backend
bash scripts/live-demo-probe.sh qa  # Normal browser traffic + SQLi/XSS/LFI/RCE probe matrix
```

See [`docs/blue-team/LIVE_REMEDIATION_GUIDE.md`](docs/blue-team/LIVE_REMEDIATION_GUIDE.md) and [`deploy/splunk/`](deploy/splunk/) for the full Blue Team & Splunk SIEM setup.

---

## Act 1 — Red Team Live Attack Pack

The offensive half of the classroom demo lives in [`docs/red-team/`](docs/red-team/):

- [`ACT1_STAGE_PLAYBOOK.md`](docs/red-team/ACT1_STAGE_PLAYBOOK.md) — minute-by-minute 15-minute Red/Blue run of show.
- [`BURP_SETUP.md`](docs/red-team/BURP_SETUP.md) — Burp project, Demo Gate header/cookie, Intruder/Repeater workflow, session cookie capture.
- [`http/*.http`](docs/red-team/http/) — raw HTTP requests ready to paste into **Burp Repeater** (brute force, SQLi, stored XSS, IDOR, SSRF, forged JWT, Tier 2 extras).

The stored-XSS beat uses the capture panel as projector proof: a planted review exfiltrates the admin session cookie, then the same review is inert after the Module 03 fix.

![Stored XSS review and capture panel](docs/screenshots/state-a-vulnerable/storefront-xss-review.png)

---

## The 9 Defensive Modules

| # | Module | Tier | Target Area | Control Summary |
| :--- | :--- | :--- | :--- | :--- |
| `01` | **Auth Rate Limiting** | Core | `Caddyfile`, `rateLimit.ts` | Caddy `rate_limit` + Redis counter returning `429` + telemetry |
| `02` | **Parameterized SQL** | Core | `productRepo.ts` | Replace string interpolation with `$1`/`$2` bound parameters |
| `03` | **Output Encoding, CSP & Cookies** | Core | `ReviewItem.tsx`, `authController.ts`, `Caddyfile` | JSX text escaping, `script-src 'self'` CSP, `HttpOnly; SameSite=Lax; Secure` |
| `04` | **Invoice Ownership** | Core | `invoiceController.ts` | Enforce `invoice.user_id === req.user.id` (or `admin`) with `403` + telemetry |
| `05` | **Outbound URL Validation** | Core | `urlGuard.ts` | HTTPS-only, host allowlist, DNS + IPv4/IPv6 private CIDR blocking |
| `06` | **Strict JWT & RBAC** | Core | `auth.ts` | Require `JWT_SECRET`, pin `HS256` (reject `alg: none`), re-read DB role |
| `07` | **Path Containment** | Extra | `receiptController.ts` | Filename allowlist + `path.resolve` containment inside `receipts/` |
| `08` | **DTO Field Allowlist** | Extra | `profileController.ts` | Strict Zod DTO permitting only `displayName` and `bio` (`400` otherwise) |
| `09` | **Atomic Checkout** | Extra | `checkoutService.ts` | Positive-int Zod validation + SQL `BEGIN`/`FOR UPDATE` transaction (`409`) |

---

## Automated Dual-State QA

```powershell
# Verify baseline anti-patterns + storefront smoke tests
$env:TEST_MODE = "baseline"; pnpm test

# Apply all patches, then verify all 9 controls + storefront smoke tests
& .\scripts\patch.ps1 apply all
$env:TEST_MODE = "hardened"; pnpm test
```

### Exploit / control evidence matrix

```powershell
& .\scripts\reset-demo.ps1
python scripts\pentest\verify_exploits.py --mode baseline --report docs\verification\attack-matrix-baseline.md

& .\scripts\patch.ps1 apply all
& .\scripts\reset-demo.ps1
python scripts\pentest\verify_exploits.py --mode hardened --report docs\verification\attack-matrix-hardened.md

& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1
```

Reference-host result: **24/24** baseline attack checks reproduce, **30/30** hardened control checks pass, and 100% of functional storefront smoke tests stay green. Headless-browser proof of the XSS → capture-panel flow:

```powershell
python scripts\pentest\verify_xss_browser.py --mode baseline --screenshot-dir docs\screenshots\state-a-vulnerable
python scripts\pentest\verify_xss_browser.py --mode hardened --screenshot-dir docs\screenshots\state-b-patched
```

Full evidence: [`docs/verification/ACT1_VERIFICATION_REPORT.md`](docs/verification/ACT1_VERIFICATION_REPORT.md).

---

## Real-Domain VPS + Cloudflare Tunnel Deployment

**Turnkey VPS path (recommended):** rent an Ubuntu 24.04 VPS (2 vCPU / 4 GB RAM), point a DNS `A` record at it, clone this repo, then run:

```bash
sudo bash deploy/vps-bootstrap.sh --domain lab.example.edu --email admin@example.edu
```

The idempotent bootstrap installs Docker + UFW (22/80/443 only), generates strong `DEMO_GATE_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD` and `REDIS_PASSWORD`, configures automatic Let's Encrypt HTTPS (`APP_DOMAIN` set, `CADDY_TLS_DIRECTIVE` blank), starts the hardened stack, and prints the gate key plus the exact Burp `X-Demo-Gate` header. Full spec, DNS setup and the **VS Code Remote-SSH live-edit workflow** are in [`deploy/VPS_QUICKSTART.md`](deploy/VPS_QUICKSTART.md).

**No inbound ports?** Configure [`deploy/cloudflare-tunnel.yml`](deploy/cloudflare-tunnel.yml) and run the tunnel over HTTP/2:

```bash
cloudflared tunnel --config deploy/cloudflare-tunnel.yml --protocol http2 run
```

Distribute the Demo Access Gate URL (`https://<your-domain>/gate-unlock?key=<DEMO_GATE_KEY>`) only to enrolled students during class, and verify the live deployment before class:

```powershell
& .\scripts\deploy-verify.ps1 -BaseUrl https://lab.example.edu -GateKey <your-key>
```

Deployment options, env contract and safety rules: [`deploy/README.md`](deploy/README.md). Manual equivalent: [`deploy/vps-setup.md`](deploy/vps-setup.md).

---

## Offline Classroom Fallback (`https://tessera.local`)

If classroom Wi-Fi or external DNS is unavailable:

```powershell
& .\scripts\offline-fallback.ps1
```

Ensure `127.0.0.1 tessera.local` is present in `C:\Windows\System32\drivers\etc\hosts`, then unlock at `https://tessera.local/gate-unlock?key=tessera-local-dev`. All fonts, icons, and product SVG assets are bundled locally with zero external network dependencies.

---

## Standalone Reusable Pentest Kit (`../pentest-kit/`)

The class repository stays clean; the reusable authorized-engagement workflow kit lives in the sibling directory `../pentest-kit/` (outside this repo):

- `pentest-kit init` — new engagement workspace with `scope.yaml`, notes, evidence, findings, and reports.
- `pentest-kit check` — target-vs-scope lock (domains, wildcards, CIDRs, exclusions, HTTP methods) with fail-closed semantics.
- `pentest-kit log` / `pentest-kit finding` — structured evidence log and findings tracking.
- `pentest-kit report` — working report skeleton with severity counts.
- `methodology/WEB_APP_CHECKLIST.md` — OWASP WSTG-style methodology checklist.

Quick start: `cd ..\pentest-kit; .\scripts\bootstrap.ps1`. This kit contains no exploit payloads and is for authorized engagements only.
