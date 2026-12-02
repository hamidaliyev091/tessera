#!/usr/bin/env bash
# =============================================================================
# Tessera Course Lab — 1-click local Splunk VM setup (Tunnel + Index + Telegram)
#
# What this script does (safe to re-run):
#   1. Generates ~/.ssh/splunk_tunnel_key (if missing) & scans <VPS_IP> host key
#   2. Installs autossh and configures + starts tessera-splunk-tunnel.service
#      (encrypted reverse tunnel: VPS 127.0.0.1:9997 -> VM 127.0.0.1:9997)
#   3. Enables Splunk TCP receiving on port 9997, creates the `tessera_waf` index,
#      and appends JSON parsing stanzas from props.conf (no Splunk login prompt)
#   4. Installs the `tessera_telegram_alert` custom alert action app
#   5. Runs a live Telegram Bot API smoke test and restarts Splunk
#   6. Prints the teammate's 1-line SSH public key + 3-click Splunk Web alert guide
#
# Usage (run with sudo on the Splunk VM):
#   sudo bash deploy/splunk/vm/setup-splunk-vm.sh <VPS_IP> <BOT_TOKEN> <CHAT_ID>
#   sudo bash deploy/splunk/vm/setup-splunk-vm.sh \
#     --vps-ip 203.0.113.10 --bot-token "123456:ABC..." --chat-id "-1001234567890"
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

VPS_IP=""
BOT_TOKEN=""
CHAT_ID=""
SPLUNK_HOME="/opt/splunk"
VM_USER="${SUDO_USER:-$(id -un)}"
SKIP_TELEGRAM_TEST=0

usage() {
  sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
}

POSITIONAL=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --vps-ip)       VPS_IP="${2:-}"; shift 2 ;;
    --vps-ip=*)     VPS_IP="${1#*=}"; shift ;;
    --bot-token)    BOT_TOKEN="${2:-}"; shift 2 ;;
    --bot-token=*)  BOT_TOKEN="${1#*=}"; shift ;;
    --chat-id)      CHAT_ID="${2:-}"; shift 2 ;;
    --chat-id=*)    CHAT_ID="${1#*=}"; shift ;;
    --splunk-home)  SPLUNK_HOME="${2:-}"; shift 2 ;;
    --splunk-home=*) SPLUNK_HOME="${1#*=}"; shift ;;
    --vm-user)      VM_USER="${2:-}"; shift 2 ;;
    --vm-user=*)    VM_USER="${1#*=}"; shift ;;
    --skip-telegram-test) SKIP_TELEGRAM_TEST=1; shift ;;
    -h|--help)      usage; exit 0 ;;
    *)              POSITIONAL+=("$1"); shift ;;
  esac
done

if [[ -z "${VPS_IP}" && "${#POSITIONAL[@]}" -ge 1 ]]; then VPS_IP="${POSITIONAL[0]}"; fi
if [[ -z "${BOT_TOKEN}" && "${#POSITIONAL[@]}" -ge 2 ]]; then BOT_TOKEN="${POSITIONAL[1]}"; fi
if [[ -z "${CHAT_ID}" && "${#POSITIONAL[@]}" -ge 3 ]]; then CHAT_ID="${POSITIONAL[2]}"; fi

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: run with sudo (sudo bash $0 <VPS_IP> <BOT_TOKEN> <CHAT_ID>)." >&2
  exit 1
fi

if [[ -z "${VPS_IP}" || -z "${BOT_TOKEN}" || -z "${CHAT_ID}" ]]; then
  echo "ERROR: <VPS_IP>, <BOT_TOKEN>, and <CHAT_ID> are all required." >&2
  usage >&2
  exit 1
fi

if [[ ! -x "${SPLUNK_HOME}/bin/splunk" ]]; then
  echo "ERROR: Splunk binary not found at ${SPLUNK_HOME}/bin/splunk (pass --splunk-home if installed elsewhere)." >&2
  exit 1
fi

VM_HOME="$(getent passwd "${VM_USER}" | cut -d: -f6)"
if [[ -z "${VM_HOME}" || ! -d "${VM_HOME}" ]]; then
  echo "ERROR: Could not resolve home directory for user '${VM_USER}' (pass --vm-user <user>)." >&2
  exit 1
fi

SPLUNK_OWNER="$(stat -c '%U:%G' "${SPLUNK_HOME}")"
SPLUNK_USER="${SPLUNK_OWNER%%:*}"

log() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

# --- 1. SSH tunnel keypair + VPS known_hosts ---------------------------------
SSH_DIR="${VM_HOME}/.ssh"
KEY_PATH="${SSH_DIR}/splunk_tunnel_key"
KNOWN_HOSTS="${SSH_DIR}/known_hosts"

mkdir -p "${SSH_DIR}"
if [[ ! -f "${KEY_PATH}" ]]; then
  log "Generating SSH ed25519 tunnel key at ${KEY_PATH}..."
  ssh-keygen -t ed25519 -f "${KEY_PATH}" -N "" -C "splunk-vm-reverse-tunnel" >/dev/null
else
  log "Tunnel key already exists at ${KEY_PATH}; preserving."
fi

touch "${KNOWN_HOSTS}"
log "Scanning SSH host key for ${VPS_IP}..."
if SCANNED="$(ssh-keyscan -H -T 8 "${VPS_IP}" 2>/dev/null)" && [[ -n "${SCANNED}" ]]; then
  while IFS= read -r line; do
    [[ -z "${line}" || "${line}" == \#* ]] && continue
    if ! grep -qxF "${line}" "${KNOWN_HOSTS}"; then
      printf '%s\n' "${line}" >> "${KNOWN_HOSTS}"
    fi
  done <<< "${SCANNED}"
else
  echo "WARNING: ssh-keyscan could not reach ${VPS_IP}:22 right now. Run manually before starting the tunnel:" >&2
  echo "  ssh-keyscan -H ${VPS_IP} >> ${KNOWN_HOSTS}" >&2
fi

chown -R "${VM_USER}:${VM_USER}" "${SSH_DIR}"
chmod 700 "${SSH_DIR}"
chmod 600 "${KEY_PATH}" "${KNOWN_HOSTS}"
chmod 644 "${KEY_PATH}.pub"

# --- 2. Install autossh & configure systemd reverse tunnel -------------------
if ! command -v autossh >/dev/null 2>&1; then
  log "Installing autossh..."
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y >/dev/null
    apt-get install -y autossh >/dev/null
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y autossh >/dev/null
  elif command -v yum >/dev/null 2>&1; then
    yum install -y autossh >/dev/null
  else
    echo "ERROR: please install autossh manually and re-run." >&2
    exit 1
  fi
fi

SERVICE_DST="/etc/systemd/system/tessera-splunk-tunnel.service"
log "Installing ${SERVICE_DST} (User=${VM_USER}, VPS=${VPS_IP})..."
sed \
  -e "s|<VM_USER>|${VM_USER}|g" \
  -e "s|/home/${VM_USER}|${VM_HOME}|g" \
  -e "s|<VPS_IP>|${VPS_IP}|g" \
  "${SCRIPT_DIR}/tessera-splunk-tunnel.service" > "${SERVICE_DST}"
chmod 0644 "${SERVICE_DST}"

systemctl daemon-reload
systemctl enable --now tessera-splunk-tunnel.service

# --- 3. Configure Splunk receiving (9997), tessera_waf index & props.conf ----
LOCAL_DIR="${SPLUNK_HOME}/etc/system/local"
mkdir -p "${LOCAL_DIR}"

INPUTS_CONF="${LOCAL_DIR}/inputs.conf"
touch "${INPUTS_CONF}"
if ! grep -qE '^\[splunktcp://9997\]' "${INPUTS_CONF}"; then
  log "Enabling Splunk TCP receiving on port 9997 in ${INPUTS_CONF}..."
  cat >> "${INPUTS_CONF}" <<'EOF'

[splunktcp://9997]
disabled = 0
EOF
else
  log "Splunk TCP receiving on port 9997 already configured."
fi

INDEXES_CONF="${LOCAL_DIR}/indexes.conf"
touch "${INDEXES_CONF}"
if ! grep -qE '^\[tessera_waf\]' "${INDEXES_CONF}"; then
  log "Creating tessera_waf index stanza in ${INDEXES_CONF}..."
  cat >> "${INDEXES_CONF}" <<'EOF'

[tessera_waf]
homePath   = $SPLUNK_DB/tessera_waf/db
coldPath   = $SPLUNK_DB/tessera_waf/colddb
thawedPath = $SPLUNK_DB/tessera_waf/thaweddb
EOF
else
  log "Index tessera_waf already configured."
fi

PROPS_CONF="${LOCAL_DIR}/props.conf"
touch "${PROPS_CONF}"
if ! grep -qE '^\[tessera:caddy:json\]' "${PROPS_CONF}"; then
  log "Appending Tessera JSON sourcetype stanzas to ${PROPS_CONF}..."
  printf '\n' >> "${PROPS_CONF}"
  cat "${SCRIPT_DIR}/props.conf" >> "${PROPS_CONF}"
else
  log "Tessera JSON stanzas already present in ${PROPS_CONF}."
fi

chown "${SPLUNK_OWNER}" "${INPUTS_CONF}" "${INDEXES_CONF}" "${PROPS_CONF}"

# --- 4. Install tessera_telegram_alert custom alert action app ---------------
APP_DST="${SPLUNK_HOME}/etc/apps/tessera_telegram_alert"
log "Installing custom alert app to ${APP_DST}..."
mkdir -p "${APP_DST}"
cp -R "${SCRIPT_DIR}/tessera_telegram_alert/." "${APP_DST}/"
chmod 755 "${APP_DST}/bin/telegram_alert.py"
chown -R "${SPLUNK_OWNER}" "${APP_DST}"

# --- 4b. Programmatically configure real-time Coraza-only Telegram alert -----
SEARCH_LOCAL="${SPLUNK_HOME}/etc/apps/search/local"
mkdir -p "${SEARCH_LOCAL}"
SPL_QUERY="$(tr '\n' ' ' < "${SCRIPT_DIR}/splunk-alert-query.spl" | sed 's/  */ /g; s/^ //; s/ $//')"
log "Writing real-time Coraza WAF alert to ${SEARCH_LOCAL}/savedsearches.conf..."
cat > "${SEARCH_LOCAL}/savedsearches.conf" <<EOF
[Tessera Web Attack Detected]
action.telegram_alert = 1
action.telegram_alert.param.bot_token = ${BOT_TOKEN}
action.telegram_alert.param.chat_id = ${CHAT_ID}
action.telegram_alert.param.title = Tessera WAF Alert
actions = telegram_alert
alert.digest_mode = 0
alert.suppress = 1
alert.suppress.fields = src_ip,attack_type,status
alert.suppress.period = 15s
alert.track = 1
alert_type = always
cron_schedule = * * * * *
description = Real-time Coraza OWASP CRS attack alert (blocks and DetectionOnly catches only)
dispatch.earliest_time = rt
dispatch.latest_time = rt
enableSched = 1
is_scheduled = 1
realtime_schedule = 1
search = ${SPL_QUERY}
EOF
chown "${SPLUNK_OWNER}" "${SEARCH_LOCAL}/savedsearches.conf"
chmod 600 "${SEARCH_LOCAL}/savedsearches.conf"

# --- 5. Run live Telegram Bot API smoke test ---------------------------------
if [[ "${SKIP_TELEGRAM_TEST}" -eq 0 ]]; then
  log "Running Telegram Bot API smoke test (token passed via env/stdin, not logged)..."
  TESSERA_TG_TOKEN="${BOT_TOKEN}" TESSERA_TG_CHAT="${CHAT_ID}" \
    "${SPLUNK_HOME}/bin/splunk" cmd python3 -c '
import json, os, sys
payload = {
    "configuration": {
        "bot_token": os.environ["TESSERA_TG_TOKEN"],
        "chat_id": os.environ["TESSERA_TG_CHAT"],
        "title": "Tessera Splunk VM Setup Verified",
    },
    "result": {
        "attack_type": "SQL Injection (SQLi)",
        "rule_ids": "942100",
        "waf_state": "BLOCKED_BY_WAF",
        "status": "403",
        "src_ip": "127.0.0.1",
        "method": "GET",
        "decoded_uri": "/api/products?q=\x27 OR \x271\x27=\x271",
    },
}
sys.stdout.write(json.dumps(payload))
' | "${SPLUNK_HOME}/bin/splunk" cmd python3 "${APP_DST}/bin/telegram_alert.py" --execute
  echo "[OK] Test Telegram message delivered!"
fi

# --- 6. Restart Splunk so port 9997, index, props & custom action load -------
log "Restarting Splunk Enterprise (${SPLUNK_HOME})..."
if systemctl list-unit-files Splunkd.service >/dev/null 2>&1 && systemctl is-enabled Splunkd.service >/dev/null 2>&1; then
  systemctl restart Splunkd.service
elif [[ "${SPLUNK_USER}" != "root" ]] && id "${SPLUNK_USER}" >/dev/null 2>&1; then
  su - "${SPLUNK_USER}" -s /bin/bash -c "\"${SPLUNK_HOME}/bin/splunk\" restart"
else
  "${SPLUNK_HOME}/bin/splunk" restart
fi

PUBKEY_LINE="$(cat "${KEY_PATH}.pub")"

cat <<EOF

==========================================================================
 Tessera Splunk VM Setup Complete!
==========================================================================

1) SEND THIS 1-LINE PUBLIC KEY TO YOUR VPS OPERATOR:
--------------------------------------------------------------------------
${PUBKEY_LINE}
--------------------------------------------------------------------------

   VPS operator runs:
     sudo bash /opt/tessera/deploy/splunk/vps/add-splunk-key.sh "${PUBKEY_LINE}"

   (Your autossh service is already running and will connect automatically
    within ~5 seconds after the key is added on the VPS.)

2) 3 CLICKS IN SPLUNK WEB TO ACTIVATE REAL-TIME TELEGRAM ALERTS:
   Click 1: Open Splunk Web -> Search & Reporting -> paste the SPL from:
              ${SCRIPT_DIR}/splunk-alert-query.spl
   Click 2: Click "Save As" -> "Alert":
              - Title:        Tessera Web Attack Detected
              - Alert type:   Real-time
              - Trigger when: Per-Result
              - Throttle:     10 seconds on fields: src_ip, attack_type, status
   Click 3: Under "Trigger Actions" -> "Add Actions" -> "Telegram Bot Alert":
              - Paste your Bot Token and Chat ID -> Click "Save"

3) VERIFY LIVE LOGS ARRIVING AFTER VPS KEY IS ADDED:
   Search in Splunk Web:   index=tessera_waf | head 20
==========================================================================
EOF
