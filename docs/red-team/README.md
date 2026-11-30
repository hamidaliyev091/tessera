# Act 1 — Red Team Live Attack Pack

Classroom-only offensive material for the **self-owned Tessera Course Lab** (`https://localhost` or your own gated demo domain). Nothing here targets a third party. Use it only on infrastructure you own and are authorized to test.

| File | Purpose |
| :--- | :--- |
| [`BURP_SETUP.md`](BURP_SETUP.md) | Burp Suite project, scope, Demo Gate header/cookie, Intruder and Repeater workflow, session capture. |
| [`ACT1_STAGE_PLAYBOOK.md`](ACT1_STAGE_PLAYBOOK.md) | Minute-by-minute 15-minute Red Team → Blue Team stage script, exact requests, expected outputs, talk tracks, fallbacks. |
| `http/*.http` | Raw HTTP/1.1 requests. Paste straight into **Burp Repeater**. Each file contains exactly one request. |
| `../../scripts/pentest/verify_exploits.py` | Automated, local-Docker-only verification that prints the PASS/FAIL attack matrix for whichever state is running (baseline or hardened). |

## Quick start

```powershell
# 1. Stack + clean baseline
docker compose up -d
& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1

# 2. Verify every intended attack works right now
python scripts/pentest/verify_exploits.py --mode baseline

# 3. Start Burp, then follow BURP_SETUP.md and ACT1_STAGE_PLAYBOOK.md
```

After remediation is applied and verified, revert everything:

```powershell
& .\scripts\patch.ps1 revert all
& .\scripts\reset-demo.ps1
```

## Demo Gate in one sentence

Every request must carry `X-Demo-Gate: <DEMO_GATE_KEY>` (default `tessera-local-dev`) or the `tessera_gate` cookie, otherwise Caddy returns `404 Not Found` — that is what keeps internet scanners out of the intentionally vulnerable lab while your browser/Burp session passes through cleanly.

> [!WARNING]
> This is intentionally attack-oriented classroom material for an isolated lab. Do not expose the stack without the Demo Gate, and never point these requests at systems you do not own or have written authorization to test.
