import type { Request, Response } from 'express';
import { pool } from '../db.js';
import { toUserPublic, type UserRow } from '../mappers.js';

export async function updateProfile(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const updates: string[] = [];
  const values: unknown[] = [];

  if (typeof body.displayName === 'string') {
    values.push(body.displayName.trim());
    updates.push(`display_name = $${values.length}`);
  }
  if (typeof body.bio === 'string') {
    values.push(body.bio);
    updates.push(`bio = $${values.length}`);
  }
  if (typeof body.role === 'string') {
    values.push(body.role);
    updates.push(`role = $${values.length}`);
  }
  if (body.wallet_cents !== undefined) {
    values.push(Number(body.wallet_cents));
    updates.push(`wallet_cents = $${values.length}`);
  } else if (body.walletCents !== undefined) {
    values.push(Number(body.walletCents));
    updates.push(`wallet_cents = $${values.length}`);
  }

  if (updates.length === 0) {
    res.status(400).json({ error: 'No updatable fields provided' });
    return;
  }

  values.push(req.user!.id);
  const sql = `UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length} RETURNING *`;
  const result = await pool.query<UserRow>(sql, values);
  res.json({ user: toUserPublic(result.rows[0]) });
}
