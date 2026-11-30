# Manual VPS Setup (fallback to a detailed manual run)

Preferred path: [`VPS_QUICKSTART.md`](VPS_QUICKSTART.md) with the idempotent [`vps-bootstrap.sh`](vps-bootstrap.sh). This page documents every step the bootstrap performs, for environments where you want to run them manually.

Target: Ubuntu 24.04 LTS (or Debian 12+) with Docker Engine + Compose plugin, a real domain, and automatic HTTPS. Minimum 2 vCPU / 4 GB RAM / 40 GB SSD. Keep the public stack gated at all times.

## 1. DNS

Create an `A` record for your domain pointing at the VPS public IPv4 (optional `AAAA` for IPv6). Wait for propagation before requesting a certificate.

```text
lab.example.edu.   A   203.0.113.10
```

## 2. Install Docker Engine and Compose plugin

```bash
apt-get update -y
apt-get install -y ca-certificates curl git openssl ufw
curl -fsSL https://get.docker.com | sh
systemctl enable --now docker
docker compose version
```

## 3. UFW

Only SSH and the two web ports need to be public. Every container except Caddy stays on the internal Docker network with no host ports.

```bash
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status verbose
```

## 4. Configure `.env` for a real domain

```bash
cd /opt/tessera           # or wherever the repo was cloned
cp .env.example .env
```

Edit `.env` and set:

- `APP_DOMAIN=lab.example.edu` (your real domain; **not** `localhost`)
- `CADDY_TLS_DIRECTIVE=` — **leave the value empty**; a blank value tells Caddy to obtain an automatic Let's Encrypt certificate. (`tls internal` is only for local/offline use.)
- `NODE_ENV=development` — keep the hot-reload dev servers for the live Blue Team edits.
- Strong, unique values for:
  - `DEMO_GATE_KEY` (use `openssl rand -hex 24`)
  - `JWT_SECRET` (`openssl rand -hex 24`)
  - `POSTGRES_PASSWORD` (`openssl rand -hex 24`)
  - `REDIS_PASSWORD` (`openssl rand -hex 24`)
- Update the dependent URLs so they embed the new passwords:
  - `DATABASE_URL=postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@postgres:5432/<POSTGRES_DB>`
  - `REDIS_URL=redis://:<REDIS_PASSWORD>@redis:6379`
- `WEBHOOK_ALLOWED_HOSTS=hooks.<your-domain>,example.com`

```bash
chmod 600 .env
```

> `.env` is git-ignored. Never commit it or paste the secrets into chat.

## 5. Build and start

```bash
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Caddy listens on host `80/443` (mapped to internal `8080/8443`) and obtains the certificate automatically. If DNS is not ready, Caddy retries; check:

```bash
docker compose logs --tail=80 caddy
```

## 6. Verify the Demo Gate and panels

Unauthenticated request must look like nothing is there:

```bash
curl -i https://lab.example.edu/                    # 404 Not Found
curl -i https://lab.example.edu/api/health          # 404 Not Found
curl -i https://lab.example.edu/capture/            # 404 Not Found
```

With the gate header:

```bash
curl -i -H "X-Demo-Gate: $DEMO_GATE_KEY" https://lab.example.edu/api/health
```

Or open in a browser: `https://lab.example.edu/gate-unlock?key=<DEMO_GATE_KEY>`.

Stage panels (both behind the gate):

- Blue Team telemetry: `https://lab.example.edu/telemetry/`
- Attacker Capture Panel: `https://lab.example.edu/capture/`

Then run the automated deployment check from your Windows workstation:

```powershell
& .\scripts\deploy-verify.ps1 -BaseUrl https://lab.example.edu -GateKey <key>
```

## 7. Blue Team live edits

Use VS Code Remote-SSH (see [`VPS_QUICKSTART.md`](VPS_QUICKSTART.md#3-vs-code-remote-ssh--blue-team-live-edit-workflow-5s-reload)). Backend `tsx watch`, frontend Vite HMR, and Caddy reload all run inside the already-configured containers; no image rebuild is required during class.

```bash
bash scripts/patch.sh status
bash scripts/patch.sh apply all
bash scripts/patch.sh revert all
bash scripts/reset-demo.sh
```

## 8. Keeping it safe

- Demo Gate always on for the public host.
- No RCE/command-injection/template-injection endpoints in the public deployment.
- Non-root containers, `cap_drop: ALL`, no Docker socket, DB/Redis/internal services unpublished (already configured).
- Rotate `DEMO_GATE_KEY`, `JWT_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD` if the host is reused; recreate the stack after changing `.env`.
- Automated offensive verification stays local; the deployed host is presentation-only.
