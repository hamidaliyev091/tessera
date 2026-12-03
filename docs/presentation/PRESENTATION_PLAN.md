# Tessera — Presentation & Live Stage Plan

**Date:** December 4, 2026  
**Team Tessera:** Hamid, Royala, Murad, Rahim  
**Repository:** `https://github.com/hamidaliyev091/tessera`  
**Built With:** Google Antigravity (Neon XHigh)

---

## Presentation Flow (12 Slides)

| Slide | Section | Focus & Key Visual |
| :---: | :--- | :--- |
| **1** | **Introduction** | Tease what's coming: real cloud storefront, live zero-downtime firewall switching, and instant SIEM + Telegram alerting |
| **2** | **Presentation Plan** | 4-part roadmap of slides + live stage demonstration |
| **3** | **Why Tessera?** | Realistic e-commerce target paired with edge WAF + real-time SOC visibility |
| **4** | **4-Stage Workflow** | Full diagram: Red Team → AWS EC2 (`tessera-lab.duckdns.org`) → SSH Reverse Tunnel → Local Splunk VM → Telegram Bot |
| **5** | **Cloud Edge & Stealth Gate** | `404` stealth gate, `WAF ON (403)` vs `WAF PAUSED (200 + Logged)`, and zero-downtime `waf-toggle.sh` loop |
| **6** | **Live Proof: Path Traversal** | Same request against `tessera-lab.duckdns.org` (`WAF PAUSED` `/etc/passwd` vs `WAF ON` `HTTP 403`) |
| **7** | **Live Proof: Stored XSS** | Storefront review drawer + Attacker Capture Panel (`/capture/`) showing stolen Admin cookie vs blocked/escaped state |
| **8** | **9 Security Modules** | Compact map of Modules `01`–`09` comparing edge WAF catches against code-level logic & authorization fixes |
| **9** | **Real-Time SOC Triad** | Live evidence across Splunk Enterprise `9.4.1` (`127.0.0.1:8000`), `/telemetry/`, and `@tessera_lab_bot` |
| **10** | **Results & Antigravity** | Verified `24/24` baseline, `30/30` hardened, `0s` toggle downtime, and engineering credit for Antigravity (Neon XHigh) |
| **11** | **Sources & Repo** | Project GitHub repository (`hamidaliyev091/tessera`) + scannable QR + stack references |
| **12** | **Closing** | *"Bella Ciao, Exploits — Thanks for Listening!"* + Q&A prompts |

---

## Live Stage Demonstration Checklist

### Pre-Stage Tabs (Open Before Presenting)
- **Storefront:** `https://tessera-lab.duckdns.org/` (unlocked via Demo Gate)
- **Live Telemetry Panel:** `https://tessera-lab.duckdns.org/telemetry/`
- **Attacker Capture Panel:** `https://tessera-lab.duckdns.org/capture/` (click **Clear feed**)
- **Splunk Enterprise UI (Local VM):** `http://127.0.0.1:8000` (`index=tessera_waf`)
- **Telegram:** `@tessera_lab_bot` visible on phone/desktop
- **Terminals / Tools:** Burp Suite Repeater + SSH session to `tessera-vps` (`scripts/waf-toggle.sh`, `scripts/live-demo-probe.sh`)

### What We Will Do Live (~15 Minutes)
1. **Introduction & Workflow (~3 min):** Introduce **Hamid, Royala, Murad, Rahim**, preview the goal, and walk through the 4-stage cloud-to-local-SIEM pipeline.
2. **Stealth Gate & Normal Storefront (~1.5 min):** Show an unauthenticated hit returning **`404 Not Found`**, unlock via Demo Gate, and browse products normally (**`200 OK`**, zero false positives).
3. **WAF ON (`SecRuleEngine On`) + Real-Time Alerting (~3 min):**
   - Confirm `waf-toggle.sh status` is **ON**.
   - Fire SQLi, Path Traversal, Command Injection, and XSS requests — all stopped at the edge with **`403 Forbidden`**.
   - Point out live reactions across **`/telemetry/`**, **Splunk (`127.0.0.1:8000`)**, and **Telegram (`🛡️ BLOCKED BY WAF · HTTP 403`)**.
4. **Zero-Downtime Pause (`DetectionOnly`) & Live Exploitation (~3.5 min):**
   - Start continuity monitor (`live-demo-probe.sh continuity`) and run `waf-toggle.sh pause` live — confirm **zero dropped connections**.
   - Re-send the same attacks: Path Traversal & SQLi succeed, and Stored XSS exfiltrates the Admin cookie onto **`/capture/`**.
   - Show Splunk + Telegram firing **`🚨 DETECTED — WAF PAUSED (HTTP 200)`** — visibility never goes dark.
5. **Re-Enable WAF + Blue-Team Code Defense (~2.5 min):**
   - Flip `waf-toggle.sh on` live (instant **`403`** again with zero downtime).
   - Contrast edge rules with code fixes (`01`–`09`) using one live logic/authz module (e.g., IDOR `04` or JWT `06`) + clean XSS escaping (`03`).
6. **Verified Scorecard, Sources & Q&A (~1.5 min):** Share `github.com/hamidaliyev091/tessera` and wrap up with Q&A.
