# Deployment — Tessera Course Lab

Three supported postures. All automated exploit verification stays **local** (against `https://localhost` / local Docker); a deployed domain is for presenting only.

| Posture | Best for | Live Blue Team edit speed | Persistence |
| :--- | :--- | :--- | :--- |
| **VPS + custom domain** (recommended) | Grading stays available after class | 1–3 s (VS Code Remote-SSH + volume hot-reload) | Yes |
| **Cloudflare Tunnel** (`--protocol http2`) | No inbound ports / laptop demo | 1–3 s (local edit, tunnel serves) | While laptop + tunnel run |
| **Offline `tessera.local`** | Dead lecture-hall Wi-Fi | Instant | Local machine |

## Fast path (VPS)

See **[VPS_QUICKSTART.md](VPS_QUICKSTART.md)** for the full walkthrough. Short version:

```bash
# on a fresh Ubuntu 24.04 VPS, after the DNS A record points at it
sudo bash deploy/vps-bootstrap.sh --domain lab.example.edu --email admin@example.edu
```

The script installs Docker/UFW, generates strong secrets, sets `APP_DOMAIN` with automatic Let's Encrypt HTTPS, starts the hardened stack, and prints the generated `DEMO_GATE_KEY` plus the Burp `X-Demo-Gate` header.

Verify from Windows:

```powershell
& .\scripts\deploy-verify.ps1 -BaseUrl https://lab.example.edu -GateKey <your-key>
```

## Environment contract (`.env`)

| Variable | Meaning |
| :--- | :--- |
| `APP_DOMAIN` | `localhost` locally; the real domain on the VPS. |
| `CADDY_TLS_DIRECTIVE` | `tls internal` for local/offline; **empty** for automatic Let's Encrypt on a real domain. |
| `DEMO_GATE_KEY` | Edge gate secret. Local default is `tessera-local-dev`; VPS bootstrap generates a strong random value. |
| `JWT_SECRET` | JWT signing secret (Module 06 verification). |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | PostgreSQL credentials. |
| `REDIS_PASSWORD` | Redis AUTH password (the Redis port stays internal-only). |
| `DATABASE_URL` / `REDIS_URL` | Must embed the generated passwords; the bootstrap keeps them in sync. |

Never commit `.env`. The local default secrets are intentionally weak throwaways.

## Demo Access Gate (all postures)

The intentionally vulnerable app must never be openly bannable by internet scanners. Caddy returns `404 Not Found` unless the request carries:

- `X-Demo-Gate: <DEMO_GATE_KEY>` header, or
- the `tessera_gate` cookie set by `https://<domain>/gate-unlock?key=<DEMO_GATE_KEY>`

Classroom flow: presenters open the unlock URL in the browser; the shipped Burp requests (`docs/red-team/http/`) already include the header. Do not use IP allowlists — university NAT rotates.

## Alternative: Cloudflare Tunnel

Use when you cannot expose inbound ports (or want a laptop-hosted demo):

1. Keep `APP_DOMAIN=localhost` / `CADDY_TLS_DIRECTIVE=tls internal` in `.env` (the tunnel terminates public TLS).
2. Edit [`cloudflare-tunnel.yml`](cloudflare-tunnel.yml) (`tunnel`, `credentials-file`, hostname).
3. Run over HTTP/2 — university networks often block QUIC/UDP:

   ```bash
   cloudflared tunnel --config deploy/cloudflare-tunnel.yml --protocol http2 run
   ```

4. Unlock at `https://<tunnel-domain>/gate-unlock?key=<DEMO_GATE_KEY>`.

## Verify a deployment

`scripts/deploy-verify.ps1` checks:

- unauthenticated `/`, `/api/health`, `/capture/` return `404` (gate active);
- `/gate-unlock?key=…` returns a redirect;
- with the gate header, storefront / health / telemetry / capture return `200`;
- the capture panel serves its projector page;
- CSP/HSTS headers are reported (informational — CSP appears only in the hardened stage state).

## Coraza WAF + Encrypted Splunk SIEM Tunnel (`deploy/splunk/`)

For the live cloud-to-VM SIEM & Telegram alerting pipeline:

- **Zero-Downtime WAF Toggle (`scripts/waf-toggle.sh`):** Swaps `docker/caddy/waf/active.caddy` (`on` / `pause` / `off`) and runs `caddy validate` + graceful `caddy reload` with zero dropped connections (`docker-compose.override.yml`).
- **VPS Universal Forwarder + SSH Reverse Tunnel (`deploy/splunk/vps/`):** `setup-vps-splunk.sh` installs the Splunk Universal Forwarder reading `/var/log/tessera/{access,coraza-audit}.log` and locks down user `splunk-tunnel` via `99-splunk-tunnel.conf` (`127.0.0.1:9997`, `ClientAliveInterval 15`).
- **Local Splunk VM + Telegram Alert (`deploy/splunk/vm/`):** `setup-splunk-vm.sh` enables `autossh` (`tessera-splunk-tunnel.service`), Splunk TCP `:9997`, index `tessera_waf`, Coraza JSON parsing (`props.conf`, `splunk-alert-query.spl`), and real-time Telegram alerts (`tessera_telegram_alert/`, 15s throttle).

---

## Safe deployment rules

- Never commit `.env`; secrets stay on the host or in your credential manager.
- The public app is an intentional training target: keep the Demo Gate on at all times, never add RCE/command-injection/template-injection endpoints to the public deployment, and run all containers non-root with `cap_drop: ALL`.
- Do not run `scripts/pentest/verify_exploits.py` or `docs/red-team/` requests against any host you do not own; automated verification is local-only.
- After class: revert all patches, run `reset-demo`, and rotate the gate/JWT/DB/Redis secrets if the domain stays online for grading.

## Offline fallback

```powershell
& .\scripts\offline-fallback.ps1
# hosts file: 127.0.0.1 tessera.local
# unlock:    https://tessera.local/gate-unlock?key=<DEMO_GATE_KEY>
```

See the root [`README.md`](../README.md), [`VPS_QUICKSTART.md`](VPS_QUICKSTART.md), and the manual [`vps-setup.md`](vps-setup.md) fallback for details.
