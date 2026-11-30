import fs from 'node:fs/promises';
import path from 'node:path';
import type { Invoice } from '@tessera/shared';
import { pool } from '../db.js';
import { toInvoice } from '../mappers.js';
import { RECEIPTS_DIR } from '../controllers/receiptController.js';

export interface CheckoutItemInput {
  productId: number;
  quantity: number;
}

export interface CheckoutInput {
  items: CheckoutItemInput[];
  couponCode?: string;
}

export class CheckoutError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
  }
}

export async function processCheckout(
  userId: number,
  input: CheckoutInput
): Promise<{ invoice: Invoice; walletCents: number }> {
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0) {
    throw new CheckoutError(400, 'Cart items are required');
  }

  let subtotalCents = 0;
  const resolvedLines: Array<{ id: number; name: string; sku: string; priceCents: number; quantity: number; stock: number }> = [];

  for (const item of items) {
    const productRes = await pool.query('SELECT * FROM products WHERE id = $1', [Number(item.productId)]);
    const product = productRes.rows[0];
    if (!product) {
      throw new CheckoutError(404, `Product ${item.productId} not found`);
    }
    const qty = Number(item.quantity);
    if (product.stock < qty) {
      throw new CheckoutError(409, `Insufficient stock for ${product.name}`);
    }
    subtotalCents += Number(product.price_cents) * qty;
    resolvedLines.push({
      id: Number(product.id),
      name: String(product.name),
      sku: String(product.sku),
      priceCents: Number(product.price_cents),
      quantity: qty,
      stock: Number(product.stock),
    });
  }

  let discountCents = 0;
  let couponCode: string | null = null;
  if (input.couponCode && input.couponCode.trim().length > 0) {
    couponCode = input.couponCode.trim().toUpperCase();
    const couponRes = await pool.query(
      'SELECT * FROM coupons WHERE code = $1 AND active = TRUE',
      [couponCode]
    );
    const coupon = couponRes.rows[0];
    if (!coupon) {
      throw new CheckoutError(400, 'Invalid coupon code');
    }
    if (Number(coupon.uses_count) >= Number(coupon.max_uses)) {
      throw new CheckoutError(409, 'Coupon usage limit reached');
    }
    discountCents = Math.min(Number(coupon.discount_cents), Math.max(0, subtotalCents));
  }

  const orderTotalCents = subtotalCents - discountCents;
  const userRes = await pool.query('SELECT email, display_name, wallet_cents FROM users WHERE id = $1', [userId]);
  const user = userRes.rows[0];
  if (!user) {
    throw new CheckoutError(404, 'User not found');
  }
  if (Number(user.wallet_cents) < orderTotalCents) {
    throw new CheckoutError(400, 'Insufficient wallet balance');
  }

  await new Promise((resolve) => setTimeout(resolve, 25));

  for (const line of resolvedLines) {
    await pool.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [line.quantity, line.id]);
  }
  if (couponCode) {
    await pool.query('UPDATE coupons SET uses_count = uses_count + 1 WHERE code = $1', [couponCode]);
  }
  const updatedUserRes = await pool.query(
    'UPDATE users SET wallet_cents = wallet_cents - $1 WHERE id = $2 RETURNING wallet_cents',
    [orderTotalCents, userId]
  );

  const receiptFilename = `receipt-${Date.now()}-${Math.floor(Math.random() * 10000)}.txt`;
  const receiptText = [
    'TESSERA COURSE LAB — ORDER RECEIPT',
    `Customer   : ${user.display_name} (${user.email})`,
    `Status     : PAID`,
    `Items      : ${resolvedLines.map((l) => `${l.quantity}x ${l.name} (${l.sku})`).join(', ')}`,
    `Total Paid : $${(orderTotalCents / 100).toFixed(2)}`,
  ].join('\n');

  await fs.mkdir(RECEIPTS_DIR, { recursive: true });
  await fs.writeFile(path.join(RECEIPTS_DIR, receiptFilename), `${receiptText}\n`, 'utf8');

  const invRes = await pool.query(
    `INSERT INTO invoices (user_id, order_total_cents, status, receipt_filename)
     VALUES ($1, $2, 'paid', $3)
     RETURNING *`,
    [userId, orderTotalCents, receiptFilename]
  );

  return {
    invoice: toInvoice(invRes.rows[0]),
    walletCents: Number(updatedUserRes.rows[0].wallet_cents),
  };
}
