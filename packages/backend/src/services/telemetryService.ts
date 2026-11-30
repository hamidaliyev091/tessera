import type { SecurityEvent, WebhookDeliveryRecord } from '@tessera/shared';
import { pool, redis } from '../db.js';

export const TELEMETRY_CHANNEL = 'tessera:telemetry';

export interface RecordSecurityEventInput {
  layer: 'edge' | 'auth' | 'api' | 'db' | 'egress' | string;
  eventType: string;
  httpStatus: number;
  actor: string;
  path: string;
  detail?: Record<string, unknown>;
}

export async function recordSecurityEvent(input: RecordSecurityEventInput): Promise<SecurityEvent | null> {
  try {
    const detail = input.detail ?? {};
    const result = await pool.query(
      `INSERT INTO security_events (layer, event_type, http_status, actor, path, detail_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING id, ts, layer, event_type, http_status, actor, path, detail_json`,
      [input.layer, input.eventType, input.httpStatus, input.actor, input.path, JSON.stringify(detail)]
    );
    const row = result.rows[0];
    const event: SecurityEvent = {
      id: Number(row.id),
      ts: new Date(row.ts).toISOString(),
      layer: String(row.layer),
      eventType: String(row.event_type),
      httpStatus: Number(row.http_status),
      actor: String(row.actor),
      path: String(row.path),
      detail: (row.detail_json ?? {}) as Record<string, unknown>,
    };
    await redis.publish(TELEMETRY_CHANNEL, JSON.stringify(event)).catch(() => undefined);
    return event;
  } catch (err) {
    console.error('Failed to record security event:', err);
    return null;
  }
}

export async function listSecurityEvents(limit = 100): Promise<SecurityEvent[]> {
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const result = await pool.query(
    `SELECT id, ts, layer, event_type, http_status, actor, path, detail_json
     FROM security_events
     ORDER BY id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    ts: new Date(row.ts).toISOString(),
    layer: String(row.layer),
    eventType: String(row.event_type),
    httpStatus: Number(row.http_status),
    actor: String(row.actor),
    path: String(row.path),
    detail: (row.detail_json ?? {}) as Record<string, unknown>,
  }));
}

export async function listWebhookDeliveries(limit = 50): Promise<WebhookDeliveryRecord[]> {
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const result = await pool.query(
    `SELECT id, ts, event_type, http_status, actor, detail_json
     FROM security_events
     WHERE event_type IN ('webhook_delivery_allowed', 'webhook_delivery_blocked')
     ORDER BY id DESC
     LIMIT $1`,
    [safeLimit]
  );
  return result.rows.map((row) => {
    const detail = (row.detail_json ?? {}) as Record<string, unknown>;
    return {
      id: Number(row.id),
      ts: new Date(row.ts).toISOString(),
      actor: String(row.actor),
      targetUrl: String(detail.targetUrl ?? ''),
      allowed: row.event_type === 'webhook_delivery_allowed',
      httpStatus: detail.httpStatus === undefined || detail.httpStatus === null ? null : Number(detail.httpStatus),
      reason: String(detail.reason ?? ''),
      responsePreview: typeof detail.responsePreview === 'string' ? detail.responsePreview : undefined,
    };
  });
}
