import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';
import { toUserPublic, type UserRow } from '../mappers.js';
import { recordSecurityEvent } from '../services/telemetryService.js';

export async function login(req: Request, res: Response): Promise<void> {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const result = await pool.query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
  const user = result.rows[0];

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    await recordSecurityEvent({
      layer: 'auth',
      eventType: 'login_failed',
      httpStatus: 401,
      actor: email,
      path: req.originalUrl,
      detail: { reason: 'invalid_credentials' },
    });
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const secret = process.env.JWT_SECRET || 'tessera-dev-secret';
  const token = jwt.sign({ sub: user.id, email: user.email, role: user.role }, secret, {
    algorithm: 'HS256',
    expiresIn: '2h',
  });

  res.cookie('tessera_token', token, {
    path: '/',
  });

  await recordSecurityEvent({
    layer: 'auth',
    eventType: 'login_success',
    httpStatus: 200,
    actor: user.email,
    path: req.originalUrl,
    detail: { role: user.role },
  });

  res.json({ user: toUserPublic(user) });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie('tessera_token', { path: '/' });
  res.json({ ok: true });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const result = await pool.query<UserRow>('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (result.rows.length === 0) {
    res.status(401).json({ error: 'User not found' });
    return;
  }
  res.json({ user: toUserPublic(result.rows[0]) });
}
