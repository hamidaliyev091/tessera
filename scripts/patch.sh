#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

ORDERED_KEYS=(01 02 03 04 05 06 07 08 09)

patch_filename() {
  case "$1" in
    01) echo "01-auth-rate-limiting.patch" ;;
    02) echo "02-parameterized-sql.patch" ;;
    03) echo "03-output-encoding-csp-cookies.patch" ;;
    04) echo "04-invoice-ownership.patch" ;;
    05) echo "05-outbound-url-validation.patch" ;;
    06) echo "06-strict-jwt-rbac.patch" ;;
    07) echo "07-path-containment.patch" ;;
    08) echo "08-dto-field-allowlist.patch" ;;
    09) echo "09-atomic-checkout.patch" ;;
    *) return 1 ;;
  esac
}

usage() {
  echo "Usage:"
  echo "  ./scripts/patch.sh apply <01..09|all>"
  echo "  ./scripts/patch.sh revert <01..09|all>"
  echo "  ./scripts/patch.sh status"
}

get_patch_state() {
  local patch_path="$1"
  if [[ ! -f "${patch_path}" ]]; then
    echo "MISSING"
    return 0
  fi
  if git apply --reverse --check "${patch_path}" >/dev/null 2>&1; then
    echo "APPLIED"
    return 0
  fi
  if git apply --check "${patch_path}" >/dev/null 2>&1; then
    echo "BASELINE"
    return 0
  fi
  echo "CONFLICT"
}

touches_caddy() {
  local key="$1"
  local patch_path="$2"
  if [[ "${key}" == "01" || "${key}" == "03" ]]; then
    return 0
  fi
  if [[ -f "${patch_path}" ]] && grep -qF "docker/caddy/Caddyfile" "${patch_path}"; then
    return 0
  fi
  return 1
}

reload_caddy_if_running() {
  local caddy_id=""
  caddy_id="$(docker compose ps -q caddy 2>/dev/null || true)"
  if [[ -n "${caddy_id}" ]]; then
    echo "[CADDY] Reloading Caddyfile in running caddy container..."
    docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
    echo "[CADDY] Reload complete."
  else
    echo "[CADDY] Container not running; skipping live Caddy reload."
  fi
}

ACTION="${1:-}"
TARGET="${2:-}"

case "${ACTION}" in
  status)
    for key in "${ORDERED_KEYS[@]}"; do
      file_name="$(patch_filename "${key}")"
      patch_path="patches/${file_name}"
      state="$(get_patch_state "${patch_path}")"
      printf "%s  %-8s  %s\n" "${key}" "${state}" "${file_name}"
    done
    ;;
  apply)
    if [[ -z "${TARGET}" ]]; then
      usage
      exit 1
    fi
    if [[ "${TARGET}" == "all" ]]; then
      KEYS=("${ORDERED_KEYS[@]}")
    elif patch_filename "${TARGET}" >/dev/null 2>&1; then
      KEYS=("${TARGET}")
    else
      usage
      exit 1
    fi

    caddy_touched=0
    for key in "${KEYS[@]}"; do
      file_name="$(patch_filename "${key}")"
      patch_path="patches/${file_name}"
      if [[ ! -f "${patch_path}" ]]; then
        echo "[ERROR] Missing patch file: ${patch_path}" >&2
        exit 1
      fi
      if git apply --reverse --check "${patch_path}" >/dev/null 2>&1; then
        echo "[SKIP] ${key} (${file_name}) already applied"
        continue
      fi
      git apply --whitespace=nowarn "${patch_path}"
      echo "[APPLIED] ${key} (${file_name})"
      if touches_caddy "${key}" "${patch_path}"; then
        caddy_touched=1
      fi
    done

    if [[ "${caddy_touched}" -eq 1 ]]; then
      reload_caddy_if_running
    fi
    ;;
  revert)
    if [[ -z "${TARGET}" ]]; then
      usage
      exit 1
    fi
    if [[ "${TARGET}" == "all" ]]; then
      KEYS=(09 08 07 06 05 04 03 02 01)
    elif patch_filename "${TARGET}" >/dev/null 2>&1; then
      KEYS=("${TARGET}")
    else
      usage
      exit 1
    fi

    caddy_touched=0
    for key in "${KEYS[@]}"; do
      file_name="$(patch_filename "${key}")"
      patch_path="patches/${file_name}"
      if [[ ! -f "${patch_path}" ]]; then
        echo "[ERROR] Missing patch file: ${patch_path}" >&2
        exit 1
      fi
      if git apply --check "${patch_path}" >/dev/null 2>&1; then
        echo "[SKIP] ${key} (${file_name}) already reverted"
        continue
      fi
      git apply -R --whitespace=nowarn "${patch_path}"
      echo "[REVERTED] ${key} (${file_name})"
      if touches_caddy "${key}" "${patch_path}"; then
        caddy_touched=1
      fi
    done

    if [[ "${caddy_touched}" -eq 1 ]]; then
      reload_caddy_if_running
    fi
    ;;
  *)
    usage
    exit 1
    ;;
esac
