import { Router } from 'express';
import { pool } from '../db.js';
import { toUserPublic, type UserRow } from '../mappers.js';
import { authenticate, requireRole } from '../middleware/auth.js';

export const adminRouter = Router();

adminRouter.get('/overview', authenticate, requireRole('admin'), async (_req, res, next) => {
  try {
    const [countsRes, usersRes] = await Promise.all([
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM users) AS user_count,
          (SELECT COUNT(*)::int FROM products) AS product_count,
          (SELECT COUNT(*)::int FROM invoices) AS invoice_count,
          (SELECT COALESCE(SUM(order_total_cents), 0)::int FROM invoices) AS total_revenue_cents
      `),
      pool.query<UserRow>('SELECT * FROM users ORDER BY id ASC'),
    ]);

    const c = countsRes.rows[0];
    res.json({
      metrics: {
        userCount: Number(c.user_count),
        productCount: Number(c.product_count),
        invoiceCount: Number(c.invoice_count),
        totalRevenueCents: Number(c.total_revenue_cents),
      },
      users: usersRes.rows.map(toUserPublic),
    });
  } catch (err) {
    next(err);
  }
});
