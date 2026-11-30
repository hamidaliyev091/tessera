import { Router } from 'express';
import { createRedisSubscriber } from '../db.js';
import {
  listSecurityEvents,
  listWebhookDeliveries,
  TELEMETRY_CHANNEL,
} from '../services/telemetryService.js';

export const telemetryRouter = Router();

telemetryRouter.get('/events', async (req, res, next) => {
  try {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
    const events = await listSecurityEvents(Number.isFinite(limit) ? limit : 100);
    res.json({ events });
  } catch (err) {
    next(err);
  }
});

telemetryRouter.get('/webhooks', async (req, res, next) => {
  try {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
    const deliveries = await listWebhookDeliveries(Number.isFinite(limit) ? limit : 50);
    res.json({ deliveries });
  } catch (err) {
    next(err);
  }
});

telemetryRouter.get('/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  res.write(': connected\n\n');

  const subscriber = createRedisSubscriber();
  const onMessage = (channel: string, message: string) => {
    if (channel === TELEMETRY_CHANNEL) {
      res.write(`data: ${message}\n\n`);
    }
  };

  subscriber.on('message', onMessage);
  await subscriber.subscribe(TELEMETRY_CHANNEL).catch(() => undefined);

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    subscriber.off('message', onMessage);
    void subscriber.unsubscribe(TELEMETRY_CHANNEL).catch(() => undefined);
    void subscriber.quit().catch(() => undefined);
  });
});
