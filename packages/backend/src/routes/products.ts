import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import {
  createProductReview,
  getProductWithReviews,
  listProducts,
} from '../repositories/productRepo.js';

export const productsRouter = Router();

productsRouter.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const products = await listProducts(q, category);
    res.json({ products });
  } catch (err) {
    next(err);
  }
});

productsRouter.get('/:id', async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product id' });
      return;
    }
    const data = await getProductWithReviews(productId);
    if (!data) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.json(data);
  } catch (err) {
    next(err);
  }
});

productsRouter.post('/:id/reviews', authenticate, async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    const rating = Number(req.body?.rating);
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';

    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product id' });
      return;
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !body) {
      res.status(400).json({ error: 'Valid rating (1-5) and review body are required' });
      return;
    }

    const review = await createProductReview(productId, req.user!.id, rating, body);
    if (!review) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    res.status(201).json({ review });
  } catch (err) {
    next(err);
  }
});
