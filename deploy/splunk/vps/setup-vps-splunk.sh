#!/usr/bin/env bash
# =============================================================================
# Tessera Course Lab — idempotent Ubuntu 24.04 VPS Splunk UF + Tunnel Setup
#
# What this script does (safe to re-run):
#   1. Creates /var/log/tessera (1000:1000, 0755) and sets TESSERA_LOG_DIR in .env
#   2. Recreates the caddy container if running so the log volume mount updates
#   3. Creates locked-down `splunk-tunnel` user (/usr/sbin/nologin) and installs
#      99-splunk-tunnel.conf into /etc/ssh/sshd_config.d/, validates & reloads SSH
#   4. Optionally registers the teammate's SSH public key (--pubkey "<KEY>")
#   5. Installs Splunk Universal Forwarder (linux-amd64 .deb), seeds a non-interactive
#      local admin password on first install, deploys inputs.conf & outputs.conf,
#      enables systemd boot-start, and starts/restarts the forwarder
#
# Usage (as root on the VPS):
#   sudo bash deploy/splunk/vps/setup-vps-splunk.sh
#   sudo bash deploy/splunk/vps/setup-vps-splunk.sh --pubkey "ssh-ed25519 AAAA... splunk-vm"
#   sudo bash deploy/splunk/vps/setup-vps-splunk.sh --uf-url "https://download.splunk.com/..."
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_REPO_DIR="$(cd "${SCRIPT_DIR}/../../.." && pwd)"

REPO_DIR="${DEFAULT_REPO_DIR}"
LOG_DIR="/var/log/tessera"
PUBKEY=""
# Verified HTTP 200 Linux amd64 .deb (UF 9.4.x forwards cleanly to both Splunk 9.x and 10.x indexers)
UF_URL="https://download.splunk.com/products/universalforwarder/releases/9.4.1/linux/splunkforwarder-9.4.1-e3bdab203ac8-linux-amd64.deb"
UF_DEB_LOCAL=""

usage() {
  sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pubkey)     PUBKEY="${2:-}"; shift 2 ;;
    --pubkey=*)   PUBKEY="${1#*=}"; shift ;;
    --repo-dir)   REPO_DIR="${2:-}"; shift 2 ;;
    --repo-dir=*) REPO_DIR="${1#*=}"; shift ;;
    --log-dir)    LOG_DIR="${2:-}"; shift 2 ;;
    --log-dir=*)  LOG_DIR="${1#*=}"; shift ;;
    --uf-url)     UF_URL="${2:-}"; shift 2 ;;
    --uf-url=*)   UF_URL="${1#*=}"; shift ;;
    --uf-deb)     UF_DEB_LOCAL="${2:-}"; shift 2 ;;
    --uf-deb=*)   UF_DEB_LOCAL="${1#*=}"; shift ;;
    -h|--help)    usage; exit 0 ;;
    ssh-ed25519*|ssh-rsa*|ecdsa-sha2-*)
      PUBKEY="$1"; shift ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1 ;;
  esac
done

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: run as root (sudo bash $0)." >&2
  exit 1
fi

log() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

# --- 1. Shared Caddy/Splunk log directory + .env TESSERA_LOG_DIR -------------
log "Preparing ${LOG_DIR} (owner 1000:1000, mode 0755)..."
mkdir -p "${LOG_DIR}"
chown 1000:1000 "${LOG_DIR}"
chmod 0755 "${LOG_DIR}"
chmod 0644 "${LOG_DIR}"/*.log 2>/dev/null || true

ENV_FILE="${REPO_DIR}/.env"
if [[ ! -f "${ENV_FILE}" && -f "${REPO_DIR}/.env.example" ]]; then
  cp "${REPO_DIR}/.env.example" "${ENV_FILE}"
fi

if [[ -f "${ENV_FILE}" ]]; then
  if grep -qE '^TESSERA_LOG_DIR=' "${ENV_FILE}"; then
    awk -v v="${LOG_DIR}" '
      BEGIN { FS = OFS = "=" }
      $1 == "TESSERA_LOG_DIR" { print "TESSERA_LOG_DIR=" v; next }
      { print }
    ' "${ENV_FILE}" > "${ENV_FILE}.tmp"
    mv "${ENV_FILE}.tmp" "${ENV_FILE}"
  else
    printf '\nTESSERA_LOG_DIR=%s\n' "${LOG_DIR}" >> "${ENV_FILE}"
  fi
  chmod 600 "${ENV_FILE}"
  log "Set TESSERA_LOG_DIR=${LOG_DIR} in ${ENV_FILE}."
else
  log "WARNING: ${ENV_FILE} not found; run deploy/vps-bootstrap.sh first or create .env manually."
fi

if command -v docker >/dev/null 2>&1 && [[ -f "${REPO_DIR}/docker-compose.yml" ]]; then
  if [[ -n "$(cd "${REPO_DIR}" && docker compose ps -q caddy 2>/dev/null || true)" ]]; then
    log "Recreating caddy container to apply TESSERA_LOG_DIR=${LOG_DIR}..."
    (cd "${REPO_DIR}" && docker compose up -d caddy)
  fi
fi

# --- 2. Locked-down splunk-tunnel user & sshd hardening ----------------------
TUNNEL_USER="splunk-tunnel"
if ! id "${TUNNEL_USER}" >/dev/null 2>&1; then
  log "Creating restricted user ${TUNNEL_USER} (/usr/sbin/nologin)..."
  adduser --disabled-password --gecos "" --shell /usr/sbin/nologin "${TUNNEL_USER}" >/dev/null
else
  log "User ${TUNNEL_USER} already exists; ensuring /usr/sbin/nologin shell."
  usermod -s /usr/sbin/nologin "${TUNNEL_USER}"
fi

mkdir -p "/home/${TUNNEL_USER}/.ssh"
touch "/home/${TUNNEL_USER}/.ssh/authorized_keys"
chown -R "${TUNNEL_USER}:${TUNNEL_USER}" "/home/${TUNNEL_USER}/.ssh"
chmod 700 "/home/${TUNNEL_USER}/.ssh"
chmod 600 "/home/${TUNNEL_USER}/.ssh/authorized_keys"

log "Installing /etc/ssh/sshd_config.d/99-splunk-tunnel.conf..."
mkdir -p /etc/ssh/sshd_config.d
install -m 0644 "${SCRIPT_DIR}/99-splunk-tunnel.conf" /etc/ssh/sshd_config.d/99-splunk-tunnel.conf
sshd -t
systemctl reload ssh 2>/dev/null || systemctl reload sshd

if [[ -n "${PUBKEY}" ]]; then
  bash "${SCRIPT_DIR}/add-splunk-key.sh" "${PUBKEY}"
else
  log "No teammate SSH public key passed yet (skipping authorized_keys registration)."
fi

# --- 3. Install Splunk Universal Forwarder (linux-amd64 .deb) ----------------
SPLUNK_UF_HOME="/opt/splunkforwarder"
if [[ ! -x "${SPLUNK_UF_HOME}/bin/splunk" ]]; then
  DEB_PATH="${UF_DEB_LOCAL}"
  CLEANUP_DEB=0
  if [[ -z "${DEB_PATH}" ]]; then
    DEB_PATH="/tmp/splunkforwarder-linux-amd64.deb"
    CLEANUP_DEB=1
    log "Downloading Splunk Universal Forwarder (.deb)..."
    curl -fsSL -o "${DEB_PATH}" "${UF_URL}"
  fi
  log "Installing ${DEB_PATH}..."
  dpkg -i "${DEB_PATH}"
  if [[ "${CLEANUP_DEB}" -eq 1 ]]; then
    rm -f "${DEB_PATH}"
  fi
else
  log "Splunk Universal Forwarder already installed at ${SPLUNK_UF_HOME}; updating configs."
fi

# Seed an internal random admin password on first install so startup is non-interactive.
if [[ ! -f "${SPLUNK_UF_HOME}/etc/passwd" && ! -f "${SPLUNK_UF_HOME}/etc/system/local/user-seed.conf" ]]; then
  UF_PASS="$(openssl rand -hex 16)"
  mkdir -p "${SPLUNK_UF_HOME}/etc/system/local"
  cat > "${SPLUNK_UF_HOME}/etc/system/local/user-seed.conf" <<EOF
[user_info]
USERNAME = admin
PASSWORD = ${UF_PASS}
EOF
  chmod 600 "${SPLUNK_UF_HOME}/etc/system/local/user-seed.conf"
fi

# --- 4. Deploy inputs.conf & outputs.conf ------------------------------------
log "Deploying inputs.conf and outputs.conf to ${SPLUNK_UF_HOME}/etc/system/local/..."
mkdir -p "${SPLUNK_UF_HOME}/etc/system/local"
install -m 0644 "${SCRIPT_DIR}/inputs.conf"  "${SPLUNK_UF_HOME}/etc/system/local/inputs.conf"
install -m 0644 "${SCRIPT_DIR}/outputs.conf" "${SPLUNK_UF_HOME}/etc/system/local/outputs.conf"

if [[ "${LOG_DIR}" != "/var/log/tessera" ]]; then
  sed -i "s|/var/log/tessera|${LOG_DIR}|g" "${SPLUNK_UF_HOME}/etc/system/local/inputs.conf"
fi

UF_USER="root"
if id splunkfwd >/dev/null 2>&1; then
  UF_USER="splunkfwd"
  chown -R splunkfwd:splunkfwd "${SPLUNK_UF_HOME}"
fi

# --- 5. Accept license, enable systemd boot-start, and start/restart ---------
log "Configuring Splunk Universal Forwarder systemd service (user: ${UF_USER})..."
"${SPLUNK_UF_HOME}/bin/splunk" stop >/dev/null 2>&1 || true

if [[ ! -f /etc/systemd/system/SplunkForwarder.service ]]; then
  if [[ "${UF_USER}" == "splunkfwd" ]]; then
    "${SPLUNK_UF_HOME}/bin/splunk" enable boot-start \
      -systemd-managed 1 -user splunkfwd --accept-license --answer-yes --no-prompt >/dev/null
  else
    "${SPLUNK_UF_HOME}/bin/splunk" enable boot-start \
      -systemd-managed 1 --accept-license --answer-yes --no-prompt >/dev/null
  fi
fi

systemctl daemon-reload
systemctl enable --now SplunkForwarder.service || "${SPLUNK_UF_HOME}/bin/splunk" start --accept-license --answer-yes --no-prompt
systemctl restart SplunkForwarder.service 2>/dev/null || "${SPLUNK_UF_HOME}/bin/splunk" restart

cat <<EOF

==========================================================================
 Tessera VPS Splunk Forwarder & Tunnel Setup Complete
 -------------------------------------------------------------------------
 Log directory   : ${LOG_DIR} (owner 1000:1000, mode 0755)
 Forwarder target: 127.0.0.1:9997 (over encrypted SSH reverse tunnel)
 Tunnel user     : ${TUNNEL_USER} (/usr/sbin/nologin, PermitListen 127.0.0.1:9997)

 Next steps:
   1. If you did not pass --pubkey yet, once your teammate runs
      deploy/splunk/vm/setup-splunk-vm.sh and sends her pubkey, run:
        sudo bash ${SCRIPT_DIR}/add-splunk-key.sh "<TEAMMATE_PUBKEY>"

   2. Verify the encrypted tunnel and log files on this VPS:
        ss -tln | grep 9997
        ls -la ${LOG_DIR}
        systemctl status SplunkForwarder.service --no-pager
==========================================================================
EOF
