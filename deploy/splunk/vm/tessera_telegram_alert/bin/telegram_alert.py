#!/usr/bin/env python3
"""Splunk custom alert action that forwards Coraza WAF catches to Telegram Bot API."""

import html
import json
import sys
import urllib.error
import urllib.parse
import urllib.request


def send_telegram(bot_token: str, chat_id: str, text: str) -> None:
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    data = urllib.parse.urlencode(
        {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": "true",
        }
    ).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    with urllib.request.urlopen(req, timeout=10) as resp:
        if resp.status != 200:
            raise RuntimeError(f"Telegram API returned HTTP {resp.status}")


def format_message(title: str, result: dict) -> str:
    attack_type = html.escape(str(result.get("attack_type", "OWASP CRS WAF Alert")))
    rule_ids = html.escape(str(result.get("rule_ids", "N/A")))
    waf_state = str(result.get("waf_state", "UNKNOWN"))
    status = html.escape(str(result.get("status", "N/A")))
    src_ip = html.escape(str(result.get("src_ip", "unknown")))
    method = html.escape(str(result.get("method", "")))
    uri = html.escape(str(result.get("decoded_uri", result.get("transaction.request.uri", "")))[:400])

    if waf_state == "BLOCKED_BY_WAF":
        outcome = f"BLOCKED BY WAF (HTTP <code>{status}</code>)"
    else:
        outcome = f"DETECTED — WAF PAUSED (HTTP <code>{status}</code>)"

    return (
        f"<b>{html.escape(title)}</b>\n"
        f"<b>Outcome:</b> {outcome}\n"
        f"<b>Category:</b> <code>{attack_type}</code>\n"
        f"<b>OWASP CRS Rule(s):</b> <code>{rule_ids}</code>\n"
        f"<b>Source IP:</b> <code>{src_ip}</code>\n"
        f"<b>Request:</b> <code>{method} {uri}</code>"
    )


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] != "--execute":
        sys.stderr.write("ERROR: Must be invoked with --execute\n")
        return 1

    try:
        payload = json.loads(sys.stdin.read())
    except Exception as exc:
        sys.stderr.write(f"ERROR: Failed to parse Splunk alert JSON payload: {exc}\n")
        return 3

    cfg = payload.get("configuration", {})
    result = payload.get("result", {})

    bot_token = (cfg.get("bot_token") or "").strip()
    chat_id = (cfg.get("chat_id") or "").strip()
    title = (cfg.get("title") or payload.get("search_name") or "Tessera WAF Alert").strip()

    if not bot_token or not chat_id:
        sys.stderr.write("ERROR: bot_token and chat_id are required\n")
        return 2

    msg = format_message(title, result)
    try:
        send_telegram(bot_token, chat_id, msg)
        return 0
    except (urllib.error.URLError, RuntimeError) as exc:
        sys.stderr.write(f"ERROR: Telegram delivery failed: {exc}\n")
        return 1


if __name__ == "__main__":
    sys.exit(main())
