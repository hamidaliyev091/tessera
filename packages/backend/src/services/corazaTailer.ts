import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { recordSecurityEvent } from './telemetryService.js';

const DEFAULT_AUDIT_LOG_PATH = '/var/log/caddy/coraza-audit.log';
const POLL_INTERVAL_MS = 1000;
const MAX_SEEN_TX_IDS = 2000;

interface CorazaAuditMessage {
  error_message?: unknown;
}

interface CorazaAuditEntry {
  transaction?: {
    id?: unknown;
    client_ip?: unknown;
    is_interrupted?: unknown;
    request?: {
      method?: unknown;
      uri?: unknown;
    };
    response?: {
      status?: unknown;
    };
    producer?: {
      rule_engine?: unknown;
    };
  };
  messages?: unknown;
}

const RULE_ID_RE = /\[id "(\d+)"\]/g;
const IGNORED_RULE_ID_RE = /^(949|980|100)/;

function extractAttackRuleIds(messages: CorazaAuditMessage[]): { ruleIds: string[]; rawMsgs: string } {
  const seen = new Set<string>();
  const parts: string[] = [];

  for (const msg of messages) {
    if (!msg || typeof msg.error_message !== 'string') continue;
    const text = msg.error_message;
    parts.push(text);
    RULE_ID_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = RULE_ID_RE.exec(text)) !== null) {
      const ruleId = match[1];
      if (ruleId && !IGNORED_RULE_ID_RE.test(ruleId)) {
        seen.add(ruleId);
      }
    }
  }

  return {
    ruleIds: Array.from(seen),
    rawMsgs: parts.join(' || '),
  };
}

function classifyWafCategory(rawMsgs: string, ruleIds: string[]): string {
  if (rawMsgs.includes('attack-xss') || ruleIds.some((id) => id.startsWith('941'))) {
    return 'Cross-Site Scripting (XSS)';
  }
  if (rawMsgs.includes('attack-sqli') || ruleIds.some((id) => id.startsWith('942'))) {
    return 'SQL Injection (SQLi)';
  }
  if (rawMsgs.includes('attack-lfi') || ruleIds.some((id) => id.startsWith('930'))) {
    return 'Path Traversal / LFI';
  }
  if (rawMsgs.includes('attack-rce') || ruleIds.some((id) => id.startsWith('932'))) {
    return 'Command Injection / RCE';
  }
  if (rawMsgs.includes('attack-protocol') || ruleIds.some((id) => id.startsWith('920'))) {
    return 'HTTP Protocol Violation';
  }
  return 'OWASP CRS WAF Alert';
}

function trackTxId(seenTxIds: Set<string>, txId: string): boolean {
  if (!txId) return true;
  if (seenTxIds.has(txId)) return false;
  if (seenTxIds.size >= MAX_SEEN_TX_IDS) {
    const oldest = seenTxIds.values().next().value;
    if (oldest !== undefined) {
      seenTxIds.delete(oldest);
    }
  }
  seenTxIds.add(txId);
  return true;
}

function getInitialOffset(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

/**
 * Tails Coraza's NDJSON audit log and forwards OWASP CRS attack detections
 * to `recordSecurityEvent`, populating Postgres telemetry and live SSE.
 */
export function startCorazaTailer(): () => void {
  const logPath = process.env.CORAZA_AUDIT_LOG_PATH || DEFAULT_AUDIT_LOG_PATH;
  let offset = getInitialOffset(logPath);
  let remainder = '';
  let polling = false;
  const seenTxIds = new Set<string>();

  const processLine = async (rawLine: string): Promise<void> => {
    const line = rawLine.trim();
    if (!line) return;

    let ev: CorazaAuditEntry;
    try {
      ev = JSON.parse(line) as CorazaAuditEntry;
    } catch {
      return;
    }

    if (!ev || !Array.isArray(ev.messages) || ev.messages.length === 0) {
      return;
    }

    const { ruleIds, rawMsgs } = extractAttackRuleIds(ev.messages as CorazaAuditMessage[]);
    if (ruleIds.length === 0) {
      return;
    }

    const tx = ev.transaction;
    const txId = String(tx?.id || '');
    if (!trackTxId(seenTxIds, txId)) {
      return;
    }

    const category = classifyWafCategory(rawMsgs, ruleIds);
    const interrupted = tx?.is_interrupted === true;
    const eventType = interrupted ? 'waf_blocked' : 'waf_detected';
    const httpStatus = interrupted ? 403 : Number(tx?.response?.status) || 200;

    await recordSecurityEvent({
      layer: 'edge',
      eventType,
      httpStatus,
      actor: String(tx?.client_ip || 'unknown'),
      path: String(tx?.request?.uri || '/'),
      detail: {
        category,
        ruleIds,
        ruleEngine: String(tx?.producer?.rule_engine || 'Unknown'),
        method: String(tx?.request?.method || 'GET'),
        txId,
      },
    });
  };

  const pollOnce = async (): Promise<void> => {
    if (polling) return;
    polling = true;
    try {
      let stat: fs.Stats;
      try {
        stat = await fsp.stat(logPath);
      } catch {
        return;
      }

      if (stat.size < offset) {
        offset = 0;
        remainder = '';
      }

      if (stat.size === offset) {
        return;
      }

      const length = stat.size - offset;
      const fh = await fsp.open(logPath, 'r');
      let chunk = '';
      try {
        const buffer = Buffer.allocUnsafe(length);
        const { bytesRead } = await fh.read(buffer, 0, length, offset);
        offset += bytesRead;
        chunk = buffer.subarray(0, bytesRead).toString('utf8');
      } finally {
        await fh.close();
      }

      const combined = remainder + chunk;
      const lines = combined.split(/\r?\n/);
      remainder = lines.pop() ?? '';

      for (const line of lines) {
        await processLine(line);
      }
    } catch (err) {
      console.error('Coraza audit tailer error:', err);
    } finally {
      polling = false;
    }
  };

  const timer = setInterval(() => {
    void pollOnce();
  }, POLL_INTERVAL_MS);

  return () => clearInterval(timer);
}
