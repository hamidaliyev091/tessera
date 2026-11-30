import type { NextFunction, Request, Response } from 'express';

export async function loginRateLimiter(
  _req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  next();
}
