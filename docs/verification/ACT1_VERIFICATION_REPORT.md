# Act 1 Verification Report — Tessera Course Lab (post-rebrand run)

**Verification Date:** 2026-11-30

**Host:** Windows 11 PowerShell 5.1 + Docker Desktop (Compose v2)

**Target:** `https://localhost` (local Docker stack, Demo Gate `tessera-local-dev` from `.env`)

**Repository:** fresh `hamidaliyev091/tessera` history on `main` (no legacy commits); the original Zero-Decay repo is preserved separately at `2452d61`

---

## 1. Summary

| Verification | State | Result |
| :--- | :--- | :--- |
| `pnpm -r typecheck` (5 packages) | baseline | **0 errors** |
| `tests/controls.test.ts` (Vitest + Supertest) | baseline | **20 / 20 passed** |
| `scripts/pentest/verify_exploits.py --mode baseline` | baseline | **24 / 24 checks matched expectation** |
| `scripts/pentest/verify_exploits.py --mode hardened` | all patches applied | **30 / 30 checks matched expectation** |
| `tests/controls.test.ts` (Vitest + Supertest) | hardened | **20 / 20 passed** |
| `scripts/pentest/verify_xss_browser.py --mode baseline` | baseline | **PASS** — admin `tessera_token` JWT captured in Attacker Capture Panel |
| `scripts/pentest/verify_xss_browser.py --mode hardened` | Module 03 patched | **PASS** — poisoned review inert; capture feed stayed empty |
| `scripts/deploy-verify.ps1 -BaseUrl https://localhost -SkipCertificateCheck` | baseline | **9 / 9 passed** (gate 404s, unlock 302, panels 200) |
| `scripts/reset-demo.ps1` timing | both | **~2.9–3.1 s** (DB re-seed + Redis `FLUSHALL` + receipt cleanup ≈ 0.7 s, plus Caddy restart ≈ 2 s to clear in-process edge rate-limit zones) |
| `bash -n deploy/vps-bootstrap.sh scripts/reset-demo.sh scripts/patch.sh` (WSL Ubuntu) | n/a | all **exit 0** |
| `deploy/vps-bootstrap.sh --dry-run --domain lab.test.example` | n/a | generated strong 48-hex secrets, blank `CADDY_TLS_DIRECTIVE`, synced DB/Redis URLs, printed gate key + Burp header |
| Caddy Let's Encrypt mode (`APP_DOMAIN=lab.test.example`, empty `CADDY_TLS_DIRECTIVE`) | config test | **`Valid configuration`** |
| Redis AUTH | hardened/baseline | unauthenticated `redis-cli ping` → **`NOAUTH`**; backend and reset script authenticate via `REDIS_PASSWORD` |
| Case-insensitive pre-rebrand brand grep (text + filenames, excluding `.git`/`node_modules`) | rebuilt repo | **0 text hits, 0 filename hits** |
| Pentest kit CLI smoke test | n/a | `init` / `check` (in-scope, excluded, out-of-scope) / `log` / `finding` / `report` all worked |

At the end of verification the stack was returned to **BASELINE** (`patch.ps1 status` = all 9 `BASELINE`) and `reset-demo` was run, leaving the class demo ready to start.

---

## 2. Evidence artifacts

- [`docs/verification/attack-matrix-baseline.md`](attack-matrix-baseline.md) — 24-check baseline exploit matrix.
- [`docs/verification/attack-matrix-hardened.md`](attack-matrix-hardened.md) — 30-check hardened control matrix.
- [`docs/screenshots/state-a-vulnerable/attacker-capture-panel.png`](../screenshots/state-a-vulnerable/attacker-capture-panel.png) — projector capture feed with the exfiltrated admin `tessera_token` JWT.
- [`docs/screenshots/state-a-vulnerable/storefront-xss-review.png`](../screenshots/state-a-vulnerable/storefront-xss-review.png) — victim page rendering the planted review (payload executes).
- [`docs/screenshots/state-a-vulnerable/telemetry-panel.png`](../screenshots/state-a-vulnerable/telemetry-panel.png) — Blue Team telemetry stream in baseline.
- [`docs/screenshots/state-b-patched/attacker-capture-empty.png`](../screenshots/state-b-patched/attacker-capture-empty.png) — same panel after Module 03 remediation, empty.
- [`docs/screenshots/state-b-patched/storefront-xss-escaped.png`](../screenshots/state-b-patched/storefront-xss-escaped.png) — escaped review text in hardened state.
- [`docs/screenshots/state-b-patched/telemetry-panel.png`](../screenshots/state-b-patched/telemetry-panel.png) — Blue Team telemetry stream in hardened state.

> Screenshots contain only seeded classroom data and a locally minted lab JWT. No real user data or production secrets are present.

---

## 3. What was added in this verification pass

| Area | Files |
| :--- | :--- |
| **Attacker Capture Panel** | `packages/backend/src/services/captureService.ts`, `packages/backend/src/routes/capture.ts`, `packages/backend/src/index.ts` (routes + static), `packages/backend/public/capture/{index.html,capture.js,capture.css}`, `docker/caddy/Caddyfile` (`/capture/*` behind the gate), `docker-compose.yml` (hot-reload mount), telemetry panel link. |
| **Act 1 Red Team pack** | `docs/red-team/README.md`, `BURP_SETUP.md`, `ACT1_STAGE_PLAYBOOK.md`, 12 raw `http/*.http` Repeater requests (brute force, SQLi OR + UNION, stored XSS, stolen-token replay, IDOR, SSRF, forged `alg:none` JWT, traversal, mass assignment, negative checkout, gate check). |
| **Automated verification** | `scripts/pentest/verify_exploits.py` (stdlib PASS/FAIL matrix), `scripts/pentest/verify_xss_browser.py` (Playwright XSS → capture proof), `scripts/pentest/README.md`, `scripts/pentest/pyproject.toml`. |
| **Deployment readiness** | `scripts/deploy-verify.ps1`, `deploy/README.md`, updated `deploy/vps-setup.md` (stage-panel checks). |
| **Standalone kit** | `../pentest-kit/` — CLI (`init`, `check`, `log`, `finding`, `report`), constrained `scope.yaml`, bootstrap scripts (PowerShell/Bash), templates, WSTG-style methodology checklist. |
| **Docs update** | root `README.md`, `AGENTS.md`, Blue Team guide (capture-panel projector step + Act 1 cross-link). |

---

## 4. Reproduce

```powershell
# Baseline: every intended attack reproduces
& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1
python scripts\pentest\verify_exploits.py --mode baseline --report docs\verification\attack-matrix-baseline.md
python scripts\pentest\verify_xss_browser.py --mode baseline --screenshot-dir docs\screenshots\state-a-vulnerable

# Hardened: every control blocks, app still works
& .\scripts\patch.ps1 apply all
& .\scripts\reset-demo.ps1
python scripts\pentest\verify_exploits.py --mode hardened --report docs\verification\attack-matrix-hardened.md
python scripts\pentest\verify_xss_browser.py --mode hardened --screenshot-dir docs\screenshots\state-b-patched
$env:TEST_MODE = "hardened"; pnpm test

# Back to the class-ready baseline
& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1
```

---

## 5. Rebrand, repository split & deployment-kit verification

- **Fresh history:** `tessera` is a brand-new Git repository on `main` with no legacy commits and no historical `.pem`/`.key` files.
- **Old repository:** `Vulnerable Website Project` was restored to `backup/pre-rework` (`2452d61`) after the export was verified file-for-file (129/129 tracked files) — Zero-Decay Capital is preserved untouched and its remote was not modified.
- **Full rebrand:** all UI, telemetry/capture panels, DB seeds, emails, package names (`@tessera/*`), Redis channels/keys, cookies (`tessera_gate`, `tessera_token`), default dev gate key (`tessera-local-dev`), offline domain (`tessera.local`) and the 9 reversible patches were rebranded together. `patch.ps1 apply all` / `revert all` completed with zero hunk/context errors.
- **Project identity:** compose project is `tessera` (explicit `name: tessera`); container/image names are `tessera-*`.
- **Deployment kit:** `deploy/vps-bootstrap.sh` (idempotent Ubuntu/Debian setup, UFW, strong secrets, Let's Encrypt), `deploy/VPS_QUICKSTART.md` (spec/DNS/verify/VS Code Remote-SSH), and `deploy/README.md`; Caddy config validates in both modes (`tls internal` locally, empty directive for real-domain automatic HTTPS).
- **Redis hardening:** `REDIS_PASSWORD` is generated on the VPS and required by the Redis server; `REDIS_URL`/`reset-demo` stay in sync automatically.

## 6. Scope & safety notes

- All automated exploit verification ran **only against the local Docker stack** (`https://localhost`); no automated testing was performed against a public/deployed host.
- The capture listener is behind the edge Demo Gate and is intended for the classroom XSS demonstration; it stores only the browser-supplied callback payload (lab cookie) in Redis for the projector feed.
- The live-domain deployment posture remains: Demo Gate on, non-root containers with `cap_drop: ALL`, no RCE/command-injection/template-injection endpoints, DB/Redis/internal services unpublished. `deploy-verify.ps1` is the live check used before class.
- Real-domain deployment itself requires the operator's domain/hosting credentials and was not executed here; the turnkey deployment configuration and verification tooling are ready in `deploy/` and `scripts/deploy-verify.ps1`.
