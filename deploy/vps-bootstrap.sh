#!/usr/bin/env bash
# =============================================================================
# Tessera Course Lab - turnkey Ubuntu/Debian VPS bootstrap
#
# Idempotent: safe to re-run. On a fresh Ubuntu 24.04 VPS it:
#   1. Installs Docker Engine + Compose plugin, git, curl, openssl and UFW
#   2. Configures UFW (allow only 22/tcp, 80/tcp, 443/tcp)
#   3. Creates/repairs .env with strong random secrets
#      (DEMO_GATE_KEY, JWT_SECRET, POSTGRES_PASSWORD, REDIS_PASSWORD)
#   4. Sets APP_DOMAIN and clears the Caddy TLS directive so Caddy obtains
#      automatic Let's Encrypt HTTPS for the domain
#   5. Builds and starts the hardened stack
#   6. Prints the generated Demo Gate key and the exact Burp header
#
# Usage (as root):
#   sudo bash deploy/vps-bootstrap.sh --domain lab.example.edu
#   sudo bash deploy/vps-bootstrap.sh --domain lab.example.edu --email admin@example.edu
#   sudo bash deploy/vps-bootstrap.sh --domain lab.example.edu --mask-key
#   bash deploy/vps-bootstrap.sh --domain lab.example.edu --dry-run   # no root/changes to host
#
# DNS: create an A record for the domain pointing at this VPS BEFORE running so
# Let's Encrypt can validate. Caddy keeps retrying if DNS is not ready yet.
# =============================================================================
set -euo pipefail

DOMAIN=""
ACME_EMAIL=""
MASK_KEY=0
DRY_RUN=0

usage() {
  sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --domain=*) DOMAIN="${1#*=}"; shift ;;
    --email) ACME_EMAIL="${2:-}"; shift 2 ;;
    --email=*) ACME_EMAIL="${1#*=}"; shift ;;
    --mask-key) MASK_KEY=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 1 ;;
  esac
done

if [[ -z "$DOMAIN" ]]; then
  if [[ -t 0 ]]; then
    read -r -p "Domain for the lab (e.g. lab.example.edu): " DOMAIN
  else
    echo "ERROR: --domain <your-domain> is required in non-interactive mode." >&2
    exit 1
  fi
fi

# Normalize the domain (accept accidental scheme/trailing slash input).
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN%%/*}"
DOMAIN="${DOMAIN%.}"
if [[ -z "$DOMAIN" || "$DOMAIN" == "localhost" || "$DOMAIN" == "tessera.local" ]]; then
  echo "ERROR: a real public domain is required (got '${DOMAIN:-empty}')." >&2
  echo "       For local/offline use, copy .env.example to .env instead." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

if [[ ! -f ".env.example" || ! -f "docker-compose.yml" ]]; then
  echo "ERROR: run this script from inside the Tessera repository (deploy/ folder missing context)." >&2
  exit 1
fi

log() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

# --- 1/2. Host provisioning -------------------------------------------------
if [[ "$DRY_RUN" -eq 0 ]]; then
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "ERROR: run as root (sudo bash deploy/vps-bootstrap.sh --domain $DOMAIN)." >&2
    exit 1
  fi

  log "Installing base packages (git, curl, openssl, ufw)..."
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y ca-certificates curl git openssl ufw >/dev/null

  if ! command -v docker >/dev/null 2>&1; then
    log "Installing Docker Engine via get.docker.com..."
    curl -fsSL https://get.docker.com | sh
  else
    log "Docker already installed; skipping engine install."
  fi
  systemctl enable --now docker

  if ! docker compose version >/dev/null 2>&1; then
    log "Installing Docker Compose plugin..."
    apt-get install -y docker-compose-plugin >/dev/null
  fi

  log "Configuring UFW (allow 22, 80, 443 only)..."
  ufw allow 22/tcp >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
else
  log "DRY RUN: skipping Docker/git/UFW installation and firewall changes."
fi

# --- 3. Generate / preserve .env secrets -----------------------------------
ENV_FILE="$REPO_ROOT/.env"
TEMPLATE="$REPO_ROOT/.env.example"
FIRST_RUN=0
if [[ ! -f "$ENV_FILE" ]]; then
  cp "$TEMPLATE" "$ENV_FILE"
  FIRST_RUN=1
fi

get_env() {
  grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- || true
}

set_env() {
  local key="$1" value="$2"
  if grep -qE "^${key}=" "$ENV_FILE"; then
    awk -v k="$key" -v v="$value" '
      BEGIN { FS = OFS = "=" }
      $1 == k { print k "=" v; next }
      { print }
    ' "$ENV_FILE" > "$ENV_FILE.tmp"
    mv "$ENV_FILE.tmp" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

random_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 24
  else
    head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

# Rotate known local placeholders; preserve already-strong values on re-runs.
generate_or_rotate() {
  local key="$1" placeholder="$2" current
  current="$(get_env "$key")"
  if [[ -z "$current" || "$current" == "$placeholder" ]]; then
    random_hex
  else
    printf '%s' "$current"
  fi
}

DEMO_GATE_KEY="$(generate_or_rotate DEMO_GATE_KEY "tessera-local-dev")"
JWT_SECRET="$(generate_or_rotate JWT_SECRET "tessera-local-dev-jwt-secret")"
POSTGRES_PASSWORD="$(generate_or_rotate POSTGRES_PASSWORD "tessera_lab_pw")"
REDIS_PASSWORD="$(generate_or_rotate REDIS_PASSWORD "tessera_lab_redis_pw")"
POSTGRES_USER="$(get_env POSTGRES_USER)"; [[ -n "$POSTGRES_USER" ]] || POSTGRES_USER="tessera"
POSTGRES_DB="$(get_env POSTGRES_DB)"; [[ -n "$POSTGRES_DB" ]] || POSTGRES_DB="tessera_lab"

set_env APP_NAME "Tessera Course Lab"
set_env NODE_ENV "development"
set_env APP_DOMAIN "$DOMAIN"
set_env CADDY_TLS_DIRECTIVE ""            # empty => automatic Let's Encrypt HTTPS
set_env DEMO_GATE_KEY "$DEMO_GATE_KEY"
set_env JWT_SECRET "$JWT_SECRET"
set_env POSTGRES_USER "$POSTGRES_USER"
set_env POSTGRES_DB "$POSTGRES_DB"
set_env POSTGRES_PASSWORD "$POSTGRES_PASSWORD"
set_env DATABASE_URL "postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}"
set_env REDIS_PASSWORD "$REDIS_PASSWORD"
set_env REDIS_URL "redis://:${REDIS_PASSWORD}@redis:6379"
set_env WEBHOOK_ALLOWED_HOSTS "hooks.${DOMAIN},example.com"
chmod 600 "$ENV_FILE"

KEY_DISPLAY="$DEMO_GATE_KEY"
if [[ "$MASK_KEY" -eq 1 ]]; then
  KEY_DISPLAY="${DEMO_GATE_KEY:0:6}********************************"
fi

# --- 4/5. Validate and start -------------------------------------------------
if [[ "$DRY_RUN" -eq 0 ]]; then
  log "Validating compose configuration..."
  docker compose config --quiet

  log "Building and starting the hardened stack (first build can take a few minutes)..."
  docker compose up -d --build

  log "Waiting for HTTPS / Demo Gate to answer (up to 90s; Caddy may still be requesting a certificate)..."
  HEALTHY=0
  for _ in $(seq 1 30); do
    if curl -fsSk --max-time 5 -H "X-Demo-Gate: ${DEMO_GATE_KEY}" "https://${DOMAIN}/api/health" >/dev/null 2>&1; then
      HEALTHY=1
      break
    fi
    sleep 3
  done

  docker compose ps || true
  if [[ "$HEALTHY" -eq 0 ]]; then
    echo ""
    echo "WARNING: the HTTPS health check did not succeed yet."
    echo "         Common causes: DNS A record not propagated, ports 80/443 blocked,"
    echo "         or Caddy is still requesting the certificate."
    echo "         Inspect with:  docker compose logs --tail=80 caddy"
  fi
else
  log "DRY RUN: .env generated/validated; stack was NOT started."
fi

# --- 6. Hand-off -------------------------------------------------------------
cat <<EOF

==========================================================================
 Tessera Course Lab - deployment complete
 -------------------------------------------------------------------------
 Domain              : https://${DOMAIN}
 Unlock URL          : https://${DOMAIN}/gate-unlock?key=${KEY_DISPLAY}
 Burp header value   : X-Demo-Gate: ${KEY_DISPLAY}
 Storefront          : https://${DOMAIN}/
 Blue Team telemetry : https://${DOMAIN}/telemetry/
 Attacker capture    : https://${DOMAIN}/capture/

 Secrets were written to ${ENV_FILE} (mode 600, git-ignored).
 The full key is in .env: DEMO_GATE_KEY=...
 Rotate everything before reusing this host for a different event.

 Verify from your Windows workstation:
   .\\scripts\\deploy-verify.ps1 -BaseUrl https://${DOMAIN} -GateKey <your-key>

 Blue Team live edits (VS Code Remote-SSH):
   backend    packages/backend/src/**  -> tsx watch reload (<3s)
   frontend   packages/frontend/src/** -> Vite HMR (<2s)
   Caddyfile  docker/caddy/Caddyfile   -> bash scripts/patch.sh apply 03 (auto reload)
   panic fix  bash scripts/patch.sh apply <01..09|all>
   revert     bash scripts/patch.sh revert all && bash scripts/reset-demo.sh
==========================================================================
EOF

if [[ "$MASK_KEY" -eq 1 ]]; then
  echo "A masked key was printed. Read the real value from ${ENV_FILE} when configuring Burp."
fi
