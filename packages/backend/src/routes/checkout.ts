import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { CheckoutError, processCheckout } from '../services/checkoutService.js';

export const checkoutRouter = Router();

checkoutRouter.post('/', authenticate, async (req, res, next) => {
  try {
    const result = await processCheckout(req.user!.id, req.body ?? {});
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof CheckoutError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    next(err);
  }
});
