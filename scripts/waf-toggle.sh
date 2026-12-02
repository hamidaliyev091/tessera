#!/usr/bin/env bash
set -euo pipefail

# Prevent Git Bash / MSYS2 on Windows from rewriting container paths like /etc/caddy/Caddyfile.
export MSYS_NO_PATHCONV=1

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WAF_DIR="${REPO_ROOT}/docker/caddy/waf"
ACTIVE="${WAF_DIR}/active.caddy"
MODE="${1:-status}"

cd "${REPO_ROOT}"

show_status() {
  if grep -q "SecRuleEngine On" "${ACTIVE}" 2>/dev/null; then
    echo "WAF MODE: ON (Blocking — 403 Forbidden)"
  elif grep -q "SecRuleEngine DetectionOnly" "${ACTIVE}" 2>/dev/null; then
    echo "WAF MODE: PAUSED (DetectionOnly — logging only, traffic reaches backend)"
  else
    echo "WAF MODE: OFF (Bypassed — Caddy access logs still active)"
  fi
}

apply_mode() {
  local src="$1"
  local label="$2"
  local tmp="${WAF_DIR}/.active.caddy.tmp"

  cp "${src}" "${tmp}"
  mv -f "${tmp}" "${ACTIVE}"

  # Fail-safe config check before graceful reload (</dev/null avoids draining stdin in piped ssh runs)
  docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile </dev/null >/dev/null
  # Zero-downtime in-process reload
  docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile </dev/null >/dev/null

  echo "[OK] Graceful reload complete -> ${label}"
  show_status
}

case "${MODE}" in
  on|block)       apply_mode "${WAF_DIR}/waf-on.caddy"     "Blocking (SecRuleEngine On)" ;;
  pause|detect)   apply_mode "${WAF_DIR}/waf-detect.caddy" "DetectionOnly (logging, non-blocking)" ;;
  off|bypass)     apply_mode "${WAF_DIR}/waf-off.caddy"    "Bypass (WAF disabled)" ;;
  status)         show_status ;;
  *)
    echo "Usage: $0 {on|pause|off|status}" >&2
    exit 1
    ;;
esac
