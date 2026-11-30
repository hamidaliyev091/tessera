import { Router } from 'express';
import { pool } from '../db.js';
import { toWebhookConfig } from '../mappers.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateAndFetchWebhook } from '../services/urlGuard.js';

export const merchantRouter = Router();

merchantRouter.get('/webhooks', authenticate, requireRole('merchant', 'admin'), async (req, res, next) => {
  try {
    const ownRes = await pool.query(
      'SELECT * FROM webhook_configs WHERE merchant_id = $1 ORDER BY id DESC LIMIT 1',
      [req.user!.id]
    );
    const row =
      ownRes.rows[0] ??
      (await pool.query('SELECT * FROM webhook_configs ORDER BY id ASC LIMIT 1')).rows[0];
    res.json({ webhook: row ? toWebhookConfig(row) : null });
  } catch (err) {
    next(err);
  }
});

merchantRouter.post(
  '/webhooks/test',
  authenticate,
  requireRole('merchant', 'admin'),
  async (req, res, next) => {
    try {
      const targetUrl = typeof req.body?.targetUrl === 'string' ? req.body.targetUrl.trim() : '';
      if (!targetUrl) {
        res.status(400).json({ error: 'targetUrl is required' });
        return;
      }

      const result = await validateAndFetchWebhook(
        targetUrl,
        req.user!.email,
        req.originalUrl,
        req.user!.id
      );

      if (!result.allowed) {
        res.status(403).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);
