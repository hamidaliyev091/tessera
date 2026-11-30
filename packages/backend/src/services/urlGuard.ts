import { pool } from '../db.js';
import { recordSecurityEvent } from './telemetryService.js';

export interface WebhookFetchResult {
  allowed: boolean;
  targetUrl: string;
  httpStatus: number | null;
  responsePreview?: string;
  reason?: string;
}

export async function validateAndFetchWebhook(
  targetUrl: string,
  actor: string,
  reqPath: string,
  merchantId?: number
): Promise<WebhookFetchResult> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return {
      allowed: false,
      targetUrl,
      httpStatus: null,
      reason: 'Invalid URL syntax',
    };
  }

  const response = await fetch(parsed.toString(), {
    method: 'GET',
    signal: AbortSignal.timeout(3000),
  });
  const responsePreview = (await response.text()).slice(0, 300);

  if (merchantId) {
    await pool.query(
      'UPDATE webhook_configs SET target_url = $1, last_status = $2, updated_at = NOW() WHERE merchant_id = $3',
      [targetUrl, response.status, merchantId]
    );
  }

  await recordSecurityEvent({
    layer: 'egress',
    eventType: 'webhook_delivery_allowed',
    httpStatus: 200,
    actor,
    path: reqPath,
    detail: {
      targetUrl,
      allowed: true,
      httpStatus: response.status,
      reason: 'Outbound fetch executed',
      responsePreview,
    },
  });

  return {
    allowed: true,
    targetUrl,
    httpStatus: response.status,
    responsePreview,
  };
}
