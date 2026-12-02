import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { captureRouter } from './routes/capture.js';
import { checkoutRouter } from './routes/checkout.js';
import { invoicesRouter } from './routes/invoices.js';
import { merchantRouter } from './routes/merchant.js';
import { productsRouter } from './routes/products.js';
import { profileRouter } from './routes/profile.js';
import { telemetryRouter } from './routes/telemetry.js';
import { startCorazaTailer } from './services/corazaTailer.js';

const app = express();
const port = Number(process.env.PORT ?? 4000);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const capturePanelDir = path.resolve(__dirname, '../public/capture');

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Static, script-src 'self' compatible projector page for the XSS callback feed.
app.use('/capture', express.static(capturePanelDir));
// Module 03 classroom capture listener (records exfiltrated cookie callbacks).
app.use('/api/capture', captureRouter);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'tessera-backend' });
});

app.use('/api/auth', authRouter);
app.use('/api/products', productsRouter);
app.use('/api/invoices', invoicesRouter);
app.use('/api/profile', profileRouter);
app.use('/api/checkout', checkoutRouter);
app.use('/api/merchant', merchantRouter);
app.use('/api/admin', adminRouter);
app.use('/api/telemetry', telemetryRouter);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled backend error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`tessera-backend listening on 0.0.0.0:${port}`);
  startCorazaTailer();
});
