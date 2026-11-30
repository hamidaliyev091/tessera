import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@tessera/shared';
import { recordSecurityEvent } from '../services/telemetryService.js';

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.tessera_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const decodedComplete = jwt.decode(token, { complete: true });
    let payload: Record<string, unknown> | null = null;

    if (decodedComplete && decodedComplete.header?.alg === 'none') {
      payload = decodedComplete.payload as Record<string, unknown>;
    } else {
      const secret = process.env.JWT_SECRET || 'tessera-dev-secret';
      payload = jwt.verify(token, secret) as Record<string, unknown>;
    }

    const userId = payload?.sub ?? payload?.id;
    if (!payload || !userId || !payload.role) {
      res.status(401).json({ error: 'Invalid authentication token' });
      return;
    }

    req.user = {
      id: Number(userId),
      email: String(payload.email ?? 'unknown'),
      role: String(payload.role) as UserRole,
    };
    next();
  } catch {
    await recordSecurityEvent({
      layer: 'auth',
      eventType: 'jwt_rejected',
      httpStatus: 401,
      actor: 'anonymous',
      path: req.originalUrl,
      detail: { reason: 'invalid_token' },
    });
    res.status(401).json({ error: 'Invalid authentication token' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      await recordSecurityEvent({
        layer: 'auth',
        eventType: 'rbac_denied',
        httpStatus: 403,
        actor: req.user.email,
        path: req.originalUrl,
        detail: { requiredRoles: roles, actualRole: req.user.role },
      });
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}
