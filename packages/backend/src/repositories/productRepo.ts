import type { Product, Review } from '@tessera/shared';
import { pool } from '../db.js';
import { toProduct, toReview } from '../mappers.js';

export async function listProducts(q?: string, category?: string): Promise<Product[]> {
  const clauses: string[] = [];
  if (q && q.trim().length > 0) {
    const term = q.trim();
    clauses.push(`(name ILIKE '%${term}%' OR description ILIKE '%${term}%')`);
  }
  if (category && category.trim().length > 0 && category !== 'All') {
    clauses.push(`category = '${category.trim()}'`);
  }
  const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const sql = `SELECT * FROM products ${whereClause} ORDER BY id ASC`;
  const result = await pool.query(sql);
  return result.rows.map(toProduct);
}

export async function getProductWithReviews(
  productId: number
): Promise<{ product: Product; reviews: Review[] } | null> {
  const productRes = await pool.query('SELECT * FROM products WHERE id = $1', [productId]);
  if (productRes.rows.length === 0) {
    return null;
  }
  const reviewsRes = await pool.query(
    `SELECT r.*, u.display_name AS author_name
     FROM reviews r
     JOIN users u ON u.id = r.user_id
     WHERE r.product_id = $1
     ORDER BY r.id DESC`,
    [productId]
  );
  return {
    product: toProduct(productRes.rows[0]),
    reviews: reviewsRes.rows.map(toReview),
  };
}

export async function createProductReview(
  productId: number,
  userId: number,
  rating: number,
  body: string
): Promise<Review | null> {
  const productCheck = await pool.query('SELECT id FROM products WHERE id = $1', [productId]);
  if (productCheck.rows.length === 0) {
    return null;
  }
  const insertRes = await pool.query(
    `INSERT INTO reviews (product_id, user_id, rating, body)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [productId, userId, rating, body]
  );
  const userRes = await pool.query('SELECT display_name FROM users WHERE id = $1', [userId]);
  return toReview({
    ...insertRes.rows[0],
    author_name: userRes.rows[0]?.display_name ?? 'Customer',
  });
}
