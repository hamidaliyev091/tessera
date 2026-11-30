import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Request, Response } from 'express';
import { pool } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const RECEIPTS_DIR = path.resolve(__dirname, '../../receipts');

export async function downloadReceipt(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    res.status(400).json({ error: 'Invalid invoice id' });
    return;
  }

  const result = await pool.query('SELECT * FROM invoices WHERE id = $1', [invoiceId]);
  const invoice = result.rows[0];
  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  if (Number(invoice.user_id) !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const file = typeof req.query.file === 'string' && req.query.file.length > 0
    ? req.query.file
    : String(invoice.receipt_filename);

  const targetPath = path.join(RECEIPTS_DIR, file);
  try {
    const content = await fs.readFile(targetPath, 'utf8');
    res.type('text/plain').send(content);
  } catch {
    res.status(404).json({ error: 'Receipt file not found' });
  }
}
