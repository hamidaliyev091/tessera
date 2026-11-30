# VPS Quickstart — Tessera Course Lab

Turnkey path from "rented a VPS" to "live gated HTTPS lab" in under 5 minutes, plus the exact VS Code Remote-SSH workflow for the Blue Team presenter.

The kit is designed for the self-owned classroom deployment only. Keep the Demo Access Gate on at all times.

---

## 0. Recommended VPS & DNS

| Item | Recommendation |
| :--- | :--- |
| Provider | Any (Hetzner, DigitalOcean, Contabo, Vultr, Oracle Free Tier works) |
| OS | **Ubuntu 24.04 LTS** (Debian 12 also supported) |
| Spec | **2 vCPU / 4 GB RAM / 40 GB SSD** (2 vCPU / 2 GB works for the lean stack; 4 GB gives headroom for the three Node dev servers) |
| Ports | `22/tcp`, `80/tcp`, `443/tcp` only |
| Domain | A cheap domain (or subdomain like `lab.yourdomain.com`) |

**DNS before bootstrap:** create an `A` record for the domain pointing at the VPS public IPv4 (and optional `AAAA` for IPv6). Let's Encrypt validation needs this, so do it first; Caddy retries if the record is not propagated yet.

```text
lab.example.edu.   A   203.0.113.10
```

---

## 1. One-command VPS setup

SSH into the fresh VPS as root:

```bash
ssh root@<YOUR-VPS-IP>
```

Install git, clone the private repo, run the bootstrap:

```bash
apt-get update -y && apt-get install -y git
git clone https://github.com/hamidaliyev091/tessera.git /opt/tessera
cd /opt/tessera
sudo bash deploy/vps-bootstrap.sh --domain lab.example.edu --email admin@example.edu
```

What the script does (idempotent — safe to re-run):

1. Installs Docker Engine + Compose plugin, git, curl, openssl, UFW if missing.
2. Enables UFW allowing only `22/80/443`.
3. Creates `.env` with cryptographically strong `DEMO_GATE_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD` (rotates the local dev placeholders; preserves already-strong values on re-runs).
4. Sets `APP_DOMAIN` and clears `CADDY_TLS_DIRECTIVE` → **automatic Let's Encrypt HTTPS**.
5. Builds and starts the hardened stack.
6. Prints the generated gate key, the unlock URL, and the exact Burp header.

`.env` contract on the VPS: `APP_DOMAIN` (your real domain), `CADDY_TLS_DIRECTIVE=` (empty = Let's Encrypt), `DEMO_GATE_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD` (all strong random values), plus the matching `DATABASE_URL` / `REDIS_URL` written by the script.

> Cloning a private repo on the VPS: use `gh auth login` + `gh repo clone hamidaliyev091/tessera /opt/tessera`, or a read-only deploy key, or an HTTPS PAT (`git clone https://<token>@github.com/...`). Never commit the token.

Typical output ends with:

```text
Domain              : https://lab.example.edu
Unlock URL          : https://lab.example.edu/gate-unlock?key=<generated>
Burp header value   : X-Demo-Gate: <generated>
```

Save the key (it is also in `/opt/tessera/.env`). Record it in your credential manager; do not commit `.env`.

---

## 2. Verify live HTTPS from Windows

From your Windows checkout of the repo:

```powershell
& .\scripts\deploy-verify.ps1 -BaseUrl https://lab.example.edu -GateKey <your-key>
```

Expected: gate `404` without the header, unlock redirect `302`, storefront/health/telemetry/capture `200`, capture panel content found.

Manual spot checks:

1. Open `https://lab.example.edu/gate-unlock?key=<key>` in a normal browser → valid TLS certificate, redirect to the storefront.
2. Open `https://lab.example.edu/telemetry/` and `https://lab.example.edu/capture/` in projector tabs.
3. In Burp: add the `X-Demo-Gate: <key>` header (Match & Replace or the pre-baked `docs/red-team/http/*.http` requests) and confirm `/api/health` returns `200`.
4. Without the header (or cookie), a fresh browser/curl must get `404 Not Found`.

If HTTPS is not ready: `docker compose logs --tail=80 caddy` (DNS or port 80/443 issue).

---

## 3. VS Code Remote-SSH — Blue Team live edit workflow (<5s reload)

This is the workflow for the presenter on class day. Everything runs from your own laptop while editing files on the VPS.

1. Install the **Remote - SSH** extension in VS Code.
2. `Ctrl+Shift+P` → **Remote-SSH: Connect to Host** → `root@<YOUR-VPS-IP>`.
3. **File → Open Folder** → `/opt/tessera`.
4. Keep these tabs open:
   - `packages/backend/src/middleware/rateLimit.ts` (Module 01)
   - `packages/backend/src/repositories/productRepo.ts` (Module 02)
   - `packages/frontend/src/components/ReviewItem.tsx` (Module 03)
   - `packages/backend/src/controllers/authController.ts` (Module 03 cookies)
   - `packages/backend/src/controllers/invoiceController.ts` (Module 04)
   - `packages/backend/src/services/urlGuard.ts` (Module 05)
   - `packages/backend/src/middleware/auth.ts` (Module 06)
   - `docker/caddy/Caddyfile` (Modules 01 & 03 proxy layer)

**Why saving a file reloads the live domain in under 5 seconds:**

| File you save | Reload mechanism | Speed |
| :--- | :--- | :--- |
| `packages/backend/src/**` | Docker volume → `tsx watch` restart | ~1–2 s |
| `packages/frontend/src/**` | Docker volume → Vite HMR | ~1–2 s |
| `packages/telemetry-panel/src/**` | Docker volume → Vite HMR | ~1–2 s |
| `docker/caddy/Caddyfile` | Caddy must reload: `docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile` (or the panel/patch script does it) | ~1 s |

No `docker compose build` is needed for any stage edit. Volume mounts are already configured in `docker-compose.yml`; the containers run development servers on purpose (`tsx watch` + Vite) so classroom edits are instant.

### Change one module live (typing it yourself)

Save the file → the reload is automatic for backend/frontend. For the Caddyfile run:

```bash
cd /opt/tessera
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
```

### Panic fallback (pre-tested patches)

If live typing slips, apply or revert an atomic patch instead:

```bash
cd /opt/tessera
bash scripts/patch.sh status
bash scripts/patch.sh apply 03          # Module 03, Caddy auto-reloads
bash scripts/patch.sh apply all         # all 9 controls
bash scripts/patch.sh revert all        # back to baseline
bash scripts/reset-demo.sh              # clean DB/Redis/receipts in ~1s
```

`patch.sh` auto-reloads Caddy for Modules `01`, `03`, or `all`.

### Before class (run on the VPS)

```bash
cd /opt/tessera
bash scripts/patch.sh status        # all 09 BASELINE
bash scripts/reset-demo.sh
docker compose ps                   # everything healthy
```

Then open the unlock URL, `/telemetry/` and `/capture/` on the projector, clear the capture feed, and hand off to Act 1 (`docs/red-team/ACT1_STAGE_PLAYBOOK.md`).

---

## 4. Safe operation rules

- Keep the Demo Access Gate enabled; never expose the lab without it.
- Automated exploit verification (`scripts/pentest/verify_exploits.py`) stays **local only**. Do not run attack scripts against the public domain.
- Do not add RCE/command-injection/template-injection endpoints to the public deployment; the stack intentionally excludes them.
- Postgres/Redis/MailDev/internal-api stay on the internal Docker network with zero host ports (already configured; UFW adds a second layer).
- Rotate `DEMO_GATE_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD` before reusing the host for another event (`sudo bash deploy/vps-bootstrap.sh --domain <same-domain>` after deleting the four lines, or edit `.env` and recreate the stack).
- If the domain stays online for grading, keep it gated and monitor `docker compose logs`.
