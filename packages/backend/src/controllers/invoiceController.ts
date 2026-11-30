import type { Request, Response } from 'express';
import { pool } from '../db.js';
import { toInvoice } from '../mappers.js';

export async function listInvoices(req: Request, res: Response): Promise<void> {
  const result = await pool.query(
    'SELECT * FROM invoices WHERE user_id = $1 ORDER BY id DESC',
    [req.user!.id]
  );
  res.json({ invoices: result.rows.map(toInvoice) });
}

export async function getInvoiceById(req: Request, res: Response): Promise<void> {
  const invoiceId = Number(req.params.id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    res.status(400).json({ error: 'Invalid invoice id' });
    return;
  }

  const result = await pool.query('SELECT * FROM invoices WHERE id = $1', [invoiceId]);
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  res.json({ invoice: toInvoice(result.rows[0]) });
}
