import { randomUUID } from 'node:crypto';
import { redis } from '../db.js';
import { recordSecurityEvent } from './telemetryService.js';

/**
 * Classroom-only XSS callback store.
 *
 * The vulnerable build (Module 03, baseline) renders review bodies as raw HTML
 * and the session cookie is not HttpOnly, so a deliberately planted review can
 * call back to this endpoint with `document.cookie`. The Attacker Capture Panel
 * reads the same Redis list to show the exfiltrated value on the projector.
 * After the Module 03 patch the payload no longer executes, so the feed stays
 * empty after `scripts/reset-demo.*`.
 */
export const CAPTURE_EVENTS_KEY = 'tessera:capture:events';
const MAX_EVENTS = 100;
const CAPTURE_TTL_SECONDS = 24 * 60 * 60;

export interface CaptureEvent {
  id: string;
  ts: string;
  kind: string;
  cookie: string;
  pageUrl: string;
  referer: string;
  userAgent: string;
  remoteIp: string;
  note: string;
}

export interface CaptureInput {
  kind?: unknown;
  cookie?: unknown;
  pageUrl?: unknown;
  referer?: unknown;
  userAgent?: unknown;
  remoteIp?: unknown;
  note?: unknown;
}

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

export async function recordCaptureEvent(input: CaptureInput): Promise<CaptureEvent> {
  const event: CaptureEvent = {
    id: randomUUID(),
    ts: new Date().toISOString(),
    kind: text(input.kind, 40) || 'xss',
    cookie: text(input.cookie, 4096),
    pageUrl: text(input.pageUrl, 2048),
    referer: text(input.referer, 2048),
    userAgent: text(input.userAgent, 512),
    remoteIp: text(input.remoteIp, 64),
    note: text(input.note, 500),
  };

  try {
    await redis.lpush(CAPTURE_EVENTS_KEY, JSON.stringify(event));
    await redis.ltrim(CAPTURE_EVENTS_KEY, 0, MAX_EVENTS - 1);
    await redis.expire(CAPTURE_EVENTS_KEY, CAPTURE_TTL_SECONDS);
  } catch (err) {
    console.error('Failed to persist capture event:', err);
  }

  await recordSecurityEvent({
    layer: 'api',
    eventType: 'xss_callback_received',
    httpStatus: 200,
    actor: event.remoteIp || 'victim-browser',
    path: '/api/capture/cb',
    detail: {
      kind: event.kind,
      pageUrl: event.pageUrl,
      cookiePreview: event.cookie ? `${event.cookie.slice(0, 120)}${event.cookie.length > 120 ? '…' : ''}` : '',
      userAgent: event.userAgent,
      note: event.note,
    },
  });

  return event;
}

export async function listCaptureEvents(limit = 50): Promise<CaptureEvent[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), MAX_EVENTS);
  try {
    const rows = await redis.lrange(CAPTURE_EVENTS_KEY, 0, safeLimit - 1);
    const events: CaptureEvent[] = [];
    for (const row of rows) {
      try {
        events.push(JSON.parse(row) as CaptureEvent);
      } catch {
        // Ignore malformed entries rather than breaking the projector feed.
      }
    }
    return events;
  } catch {
    return [];
  }
}

export async function clearCaptureEvents(): Promise<void> {
  try {
    await redis.del(CAPTURE_EVENTS_KEY);
  } catch (err) {
    console.error('Failed to clear capture events:', err);
  }
}
