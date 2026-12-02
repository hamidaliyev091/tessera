#!/usr/bin/env bash
# =============================================================================
# Tessera Course Lab — register a teammate's SSH public key for splunk-tunnel
#
# Usage (as root on the VPS):
#   sudo bash deploy/splunk/vps/add-splunk-key.sh "ssh-ed25519 AAAA... splunk-vm-reverse-tunnel"
# =============================================================================
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: run as root (sudo bash $0 \"<SSH_PUBKEY>\")." >&2
  exit 1
fi

PUBKEY="${1:-}"
if [[ -z "${PUBKEY}" ]]; then
  echo "Usage: sudo bash $0 \"<SSH_PUBLIC_KEY>\"" >&2
  exit 1
fi

# Strip surrounding CR/LF if pasted from Windows
PUBKEY="$(printf '%s' "${PUBKEY}" | tr -d '\r\n')"

if ! printf '%s\n' "${PUBKEY}" | grep -qE '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)) [A-Za-z0-9+/=]+'; then
  echo "ERROR: argument does not look like a valid OpenSSH public key." >&2
  exit 1
fi

TUNNEL_USER="splunk-tunnel"
if ! id "${TUNNEL_USER}" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" --shell /usr/sbin/nologin "${TUNNEL_USER}" >/dev/null
fi

SSH_DIR="/home/${TUNNEL_USER}/.ssh"
AUTH_KEYS="${SSH_DIR}/authorized_keys"

mkdir -p "${SSH_DIR}"
touch "${AUTH_KEYS}"

if grep -qxF "${PUBKEY}" "${AUTH_KEYS}"; then
  echo "[SKIP] Key already registered in ${AUTH_KEYS}."
else
  printf '%s\n' "${PUBKEY}" >> "${AUTH_KEYS}"
  echo "[OK] Registered SSH public key in ${AUTH_KEYS}."
fi

chown -R "${TUNNEL_USER}:${TUNNEL_USER}" "${SSH_DIR}"
chmod 700 "${SSH_DIR}"
chmod 600 "${AUTH_KEYS}"

echo "Once the teammate's autossh service connects, verify on this VPS with:"
echo "  ss -tln | grep 9997"
