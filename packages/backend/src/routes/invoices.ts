import { Router } from 'express';
import { getInvoiceById, listInvoices } from '../controllers/invoiceController.js';
import { downloadReceipt } from '../controllers/receiptController.js';
import { authenticate } from '../middleware/auth.js';

export const invoicesRouter = Router();

invoicesRouter.get('/', authenticate, listInvoices);
invoicesRouter.get('/:id', authenticate, getInvoiceById);
invoicesRouter.get('/:id/receipt', authenticate, downloadReceipt);
