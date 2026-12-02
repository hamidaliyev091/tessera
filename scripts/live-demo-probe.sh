#!/usr/bin/env bash
# =============================================================================
# Tessera Course Lab — Live Demo Probe & Zero-Downtime Continuity Verifier
#
# Tests normal traffic + 4 real Tessera attack classes against actual endpoints:
#   - Stealth Demo Gate (no header) : GET  /api/products?q=... (expect 404)
#   - Normal traffic                : GET  /api/health, /api/products?q=token,
#                                     GET  /api/invoices/1/receipt?file=receipt-1001.txt
#   1. Path Traversal (Module 07)   : GET  /api/invoices/1/receipt?file=../../../package.json
#   2. Shell Metachars / Cmd Inj    : GET  /api/invoices/1/receipt?file=receipt-1001.txt%3Bwhoami
#                                     GET  /api/products?q=token%3B%20uname%20-a
#   3. SQL Injection (Module 02)    : GET  /api/products?q=%27%20OR%20%271%27%3D%271
#   4. XSS (Module 03 + query tag)  : POST /api/products/1/reviews (JSON stored XSS)
#                                     GET  /api/products?q=%3Cscript%3Ealert(1)%3C/script%3E
#
# Usage:
#   bash scripts/live-demo-probe.sh qa [--url https://lab.example.edu] [--gate-key <KEY>] [--insecure]
#   bash scripts/live-demo-probe.sh continuity [--url ...] [--gate-key ...] [--interval 0.2]
#   bash scripts/live-demo-probe.sh loop [--url ...] [--gate-key ...] [--insecure]
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

env_value() {
  local key="$1" fallback="${2:-}"
  if [[ -f "${REPO_ROOT}/.env" ]]; then
    local val
    val="$(grep -E "^${key}=" "${REPO_ROOT}/.env" | tail -n 1 | cut -d= -f2- | tr -d '\r' || true)"
    if [[ -n "${val}" ]]; then
      printf '%s' "${val}"
      return
    fi
  fi
  printf '%s' "${fallback}"
}

MODE="${1:-qa}"
if [[ $# -gt 0 ]]; then shift; fi

DEFAULT_DOMAIN="$(env_value APP_DOMAIN localhost)"
BASE_URL="${BASE_URL:-https://${DEFAULT_DOMAIN}}"
GATE_KEY="${GATE_KEY:-$(env_value DEMO_GATE_KEY tessera-local-dev)}"
INTERVAL="0.2"
INSECURE=0

usage() {
  sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url)        BASE_URL="${2:-}"; shift 2 ;;
    --url=*)      BASE_URL="${1#*=}"; shift ;;
    --gate-key)   GATE_KEY="${2:-}"; shift 2 ;;
    --gate-key=*) GATE_KEY="${1#*=}"; shift ;;
    --interval)   INTERVAL="${2:-0.2}"; shift 2 ;;
    --interval=*) INTERVAL="${1#*=}"; shift ;;
    -k|--insecure) INSECURE=1; shift ;;
    -h|--help)    usage; exit 0 ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1 ;;
  esac
done

BASE_URL="${BASE_URL%/}"
if [[ "${BASE_URL}" == https://localhost* || "${BASE_URL}" == https://127.0.0.1* || "${BASE_URL}" == https://tessera.local* ]]; then
  INSECURE=1
fi

CURL_COMMON=(-s -g --path-as-is --max-time 6)
if [[ "${INSECURE}" -eq 1 ]]; then
  CURL_COMMON+=(-k)
fi

http_code() {
  local out
  out="$(curl "${CURL_COMMON[@]}" -o /dev/null -w "%{http_code}" "$@" 2>/dev/null || true)"
  if [[ "${out}" =~ ^[0-9]{3}$ ]]; then
    printf '%s' "${out}"
  else
    printf '000'
  fi
}

status_tag() {
  local code="$1" kind="$2"
  if [[ "${kind}" == "gate" ]]; then
    if [[ "${code}" == "404" ]]; then echo "[STEALTH GATE OK]"; else echo "[GATE UNEXPECTED]"; fi
  elif [[ "${kind}" == "normal" ]]; then
    if [[ "${code}" == "200" ]]; then echo "[OK]"; else echo "[FAIL]"; fi
  else
    if [[ "${code}" == "403" ]]; then echo "[BLOCKED BY WAF]"; else echo "[REACHED BACKEND]"; fi
  fi
}

run_qa() {
  local cookie_jar
  cookie_jar="$(mktemp)"

  echo "Target: ${BASE_URL}"
  local login_code
  login_code="$(http_code -c "${cookie_jar}" \
    -X POST \
    -H "X-Demo-Gate: ${GATE_KEY}" \
    -H "Content-Type: application/json" \
    -d '{"email":"alice@tessera.edu","password":"CourseLab!Alice2026"}' \
    "${BASE_URL}/api/auth/login")"
  if [[ "${login_code}" != "200" ]]; then
    echo "WARNING: Alice session login returned HTTP ${login_code} (authenticated probes may return 401)." >&2
  fi

  local code

  echo ""
  echo "=== Stealth Demo Gate (no X-Demo-Gate header) ==="
  code="$(http_code "${BASE_URL}/api/products?q=%27%20OR%20%271%27%3D%271")"
  printf "  %-46s -> HTTP %s  %s\n" "No-Gate SQLi probe" "${code}" "$(status_tag "${code}" gate)"

  echo ""
  echo "=== Normal Traffic (expect HTTP 200 in all WAF modes) ==="
  code="$(http_code -H "X-Demo-Gate: ${GATE_KEY}" "${BASE_URL}/api/health")"
  printf "  %-46s -> HTTP %s  %s\n" "GET  /api/health" "${code}" "$(status_tag "${code}" normal)"

  code="$(http_code -H "X-Demo-Gate: ${GATE_KEY}" "${BASE_URL}/api/products?q=token")"
  printf "  %-46s -> HTTP %s  %s\n" "GET  /api/products?q=token" "${code}" "$(status_tag "${code}" normal)"

  code="$(http_code -b "${cookie_jar}" -H "X-Demo-Gate: ${GATE_KEY}" \
    "${BASE_URL}/api/invoices/1/receipt?file=receipt-1001.txt")"
  printf "  %-46s -> HTTP %s  %s\n" "GET  /api/invoices/1/receipt (valid file)" "${code}" "$(status_tag "${code}" normal)"

  echo ""
  echo "=== 4 Attack Classes Against Real Tessera Endpoints ==="
  # 1. Path Traversal (Module 07 — receipt download)
  code="$(http_code -b "${cookie_jar}" -H "X-Demo-Gate: ${GATE_KEY}" \
    "${BASE_URL}/api/invoices/1/receipt?file=../../../package.json")"
  printf "  %-46s -> HTTP %s  %s\n" "1. Path Traversal (GET /invoices/1/receipt)" "${code}" "$(status_tag "${code}" attack)"

  # 2a. Shell Metacharacters / Command Injection (receipt param)
  code="$(http_code -b "${cookie_jar}" -H "X-Demo-Gate: ${GATE_KEY}" \
    "${BASE_URL}/api/invoices/1/receipt?file=receipt-1001.txt%3Bwhoami")"
  printf "  %-46s -> HTTP %s  %s\n" "2a. Cmd Injection (GET /invoices/1/receipt)" "${code}" "$(status_tag "${code}" attack)"

  # 2b. Shell Metacharacters / Command Injection (search param)
  code="$(http_code -H "X-Demo-Gate: ${GATE_KEY}" \
    "${BASE_URL}/api/products?q=token%3B%20uname%20-a")"
  printf "  %-46s -> HTTP %s  %s\n" "2b. Cmd Injection (GET /products?q=...)" "${code}" "$(status_tag "${code}" attack)"

  # 3. SQL Injection (Module 02 — catalog search)
  code="$(http_code -H "X-Demo-Gate: ${GATE_KEY}" \
    "${BASE_URL}/api/products?q=%27%20OR%20%271%27%3D%271")"
  printf "  %-46s -> HTTP %s  %s\n" "3. SQL Injection  (GET /products?q=...)" "${code}" "$(status_tag "${code}" attack)"

  # 4a. Stored XSS (Module 03 — JSON body to product reviews)
  code="$(http_code -b "${cookie_jar}" \
    -X POST \
    -H "X-Demo-Gate: ${GATE_KEY}" \
    -H "Content-Type: application/json" \
    -d '{"rating":5,"body":"<img src=x onerror=\"fetch('\''/api/capture/cb?t=xss'\'')\">"}' \
    "${BASE_URL}/api/products/1/reviews")"
  printf "  %-46s -> HTTP %s  %s\n" "4a. Stored XSS    (POST /products/1/reviews)" "${code}" "$(status_tag "${code}" attack)"

  # 4b. Reflected / Parameter XSS (catalog search — visible in Caddy access.log for Splunk)
  code="$(http_code -H "X-Demo-Gate: ${GATE_KEY}" \
    "${BASE_URL}/api/products?q=%3Cscript%3Ealert(1)%3C/script%3E")"
  printf "  %-46s -> HTTP %s  %s\n" "4b. Param XSS     (GET /products?q=<script>)" "${code}" "$(status_tag "${code}" attack)"

  rm -f "${cookie_jar}"
}

run_continuity() {
  local ok=0 fail=0 code=""
  local stop_flag=0
  trap 'stop_flag=1' INT TERM

  echo "Running zero-downtime continuity probe against ${BASE_URL}/api/health every ${INTERVAL}s (Ctrl+C to stop)..."
  while [[ "${stop_flag}" -eq 0 ]]; do
    code="$(http_code -H "X-Demo-Gate: ${GATE_KEY}" "${BASE_URL}/api/health")"
    if [[ "${code}" == "200" ]]; then
      ok=$((ok + 1))
    else
      fail=$((fail + 1))
    fi
    printf "\r[Continuity Probe] 200 OK: %d | Dropped/Errors: %d (last=%s)  " "${ok}" "${fail}" "${code}"
    sleep "${INTERVAL}"
  done
  printf "\n[Continuity Summary] Total OK: %d | Dropped/Errors: %d\n" "${ok}" "${fail}"
}

LOOP_STATS_FILE=""
LOOP_STOP_FILE=""
LOOP_PROBE_PID=""

cleanup_loop() {
  if [[ -n "${LOOP_STOP_FILE:-}" ]]; then
    : > "${LOOP_STOP_FILE}" 2>/dev/null || true
  fi
  if [[ -n "${LOOP_PROBE_PID:-}" ]] && kill -0 "${LOOP_PROBE_PID}" 2>/dev/null; then
    kill "${LOOP_PROBE_PID}" 2>/dev/null || true
    wait "${LOOP_PROBE_PID}" 2>/dev/null || true
  fi
  rm -f "${LOOP_STATS_FILE:-}" "${LOOP_STOP_FILE:-}"
}

run_loop() {
  LOOP_STATS_FILE="$(mktemp)"
  LOOP_STOP_FILE="$(mktemp)"
  rm -f "${LOOP_STOP_FILE}"
  trap cleanup_loop EXIT

  # Background zero-downtime health probe (stops cleanly via stop-file without killing in-flight curl)
  (
    ok=0; fail=0
    while [[ ! -f "${LOOP_STOP_FILE}" ]]; do
      c="$(http_code -H "X-Demo-Gate: ${GATE_KEY}" "${BASE_URL}/api/health")"
      if [[ "${c}" == "200" ]]; then
        ok=$((ok + 1))
      else
        fail=$((fail + 1))
        echo "[Continuity Probe WARN] non-200 response: HTTP ${c}" >&2
      fi
      printf '%d %d\n' "${ok}" "${fail}" > "${LOOP_STATS_FILE}"
      sleep "${INTERVAL}"
    done
  ) &
  LOOP_PROBE_PID=$!

  echo "============================================================"
  echo " PHASE 1: Enable WAF (Blocking Mode)"
  echo "============================================================"
  bash "${SCRIPT_DIR}/waf-toggle.sh" on
  run_qa

  echo ""
  echo "============================================================"
  echo " PHASE 2: Pause WAF (DetectionOnly — logged, reaches backend)"
  echo "============================================================"
  bash "${SCRIPT_DIR}/waf-toggle.sh" pause
  run_qa

  echo ""
  echo "============================================================"
  echo " PHASE 3: Re-Enable WAF (Blocking Mode)"
  echo "============================================================"
  bash "${SCRIPT_DIR}/waf-toggle.sh" on
  run_qa

  : > "${LOOP_STOP_FILE}"
  wait "${LOOP_PROBE_PID}" 2>/dev/null || true
  LOOP_PROBE_PID=""

  read -r final_ok final_fail < "${LOOP_STATS_FILE}" || { final_ok=0; final_fail=0; }
  echo ""
  echo "============================================================"
  echo " Zero-Downtime Continuity Probe: ${final_ok} OK | ${final_fail} Dropped/Errors"
  echo "============================================================"
  if [[ "${final_fail}" -ne 0 ]]; then
    echo "ERROR: Detected ${final_fail} dropped/non-200 health probes during reload loop!" >&2
    exit 1
  fi
}

case "${MODE}" in
  qa)         run_qa ;;
  continuity) run_continuity ;;
  loop)       run_loop ;;
  -h|--help)  usage ;;
  *)
    echo "Unknown mode: ${MODE}" >&2
    usage >&2
    exit 1 ;;
esac
