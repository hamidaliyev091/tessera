import { Router } from 'express';
import { login, logout, me } from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { loginRateLimiter } from '../middleware/rateLimit.js';

export const authRouter = Router();

authRouter.post('/login', loginRateLimiter, login);
authRouter.post('/logout', logout);
authRouter.get('/me', authenticate, me);
