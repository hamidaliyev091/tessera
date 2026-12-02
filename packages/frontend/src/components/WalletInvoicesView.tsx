import { useEffect, useState, type FormEvent } from 'react';
import type { Invoice, UserPublic } from '@tessera/shared';
import { ApiError, formatCents, orderApi } from '../api/client';

interface WalletInvoicesViewProps {
  user: UserPublic | null;
  onRequireLogin: () => void;
}

interface ReceiptPreviewState {
  invoiceId: number;
  loading: boolean;
  text: string | null;
  error: string | null;
}

export function WalletInvoicesView({ user, onRequireLogin }: WalletInvoicesViewProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [lookupId, setLookupId] = useState('1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<ReceiptPreviewState | null>(null);

  async function loadInvoices() {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await orderApi.listInvoices();
      setInvoices(res.invoices);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load invoices');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user) {
      void loadInvoices();
    } else {
      setInvoices([]);
      setSelectedInvoice(null);
      setReceiptPreview(null);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!receiptPreview) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setReceiptPreview(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [receiptPreview]);

  async function inspectInvoice(id: number) {
    setError(null);
    try {
      const res = await orderApi.getInvoice(id);
      setSelectedInvoice(res.invoice);
    } catch (err) {
      setSelectedInvoice(null);
      setError(
        err instanceof ApiError ? `${err.message} (HTTP ${err.status})` : 'Unable to inspect invoice'
      );
    }
  }

  async function openReceiptPreview(invoiceId: number) {
    setReceiptPreview({ invoiceId, loading: true, text: null, error: null });
    try {
      const text = await orderApi.getReceiptText(invoiceId);
      setReceiptPreview({ invoiceId, loading: false, text, error: null });
    } catch (err) {
      setReceiptPreview({
        invoiceId,
        loading: false,
        text: null,
        error:
          err instanceof ApiError
            ? `${err.message} (HTTP ${err.status})`
            : 'Unable to load receipt',
      });
    }
  }

  function handleLookup(e: FormEvent) {
    e.preventDefault();
    const trimmed = lookupId.trim();
    if (!trimmed) {
      setError('Enter a numeric Invoice ID to inspect.');
      return;
    }
    const id = Number(trimmed);
    if (!Number.isInteger(id) || id <= 0) {
      setError('Invalid Invoice ID. Enter a positive whole number (e.g. 1).');
      return;
    }
    void inspectInvoice(id);
  }

  if (!user) {
    return (
      <section className="view-section card">
        <h2>Wallet &amp; Invoices</h2>
        <p className="muted">Sign in to view your campus wallet balance and order invoices.</p>
        <div className="btn-row">
          <button type="button" className="btn-primary" onClick={onRequireLogin}>
            Sign In
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="view-section">
      <div className="section-head">
        <div>
          <h2>Wallet &amp; Order Invoices</h2>
          <p className="muted">Inspect settled invoices, preview official receipts, or download text records</p>
        </div>
        <div className="wallet-chip">
          Available Balance: <strong className="mono">{formatCents(user.walletCents)}</strong>
        </div>
      </div>

      <form onSubmit={handleLookup} noValidate className="card inline-lookup">
        <label className="field inline-field">
          <span>Inspect Invoice by ID</span>
          <input
            type="number"
            min={1}
            value={lookupId}
            onChange={(e) => {
              setLookupId(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. 1"
          />
        </label>
        <button type="submit" className="btn-secondary">
          Fetch Invoice
        </button>
        <button type="button" className="btn-ghost" onClick={() => void loadInvoices()}>
          Refresh List
        </button>
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      {selectedInvoice && (
        <div className="card detail-panel">
          <div className="detail-header">
            <div>
              <span className="section-label">Selected Invoice</span>
              <h3 className="mono">Invoice #{selectedInvoice.id}</h3>
            </div>
            <div className="detail-actions">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => void openReceiptPreview(selectedInvoice.id)}
              >
                View Receipt
              </button>
              <a
                className="btn-primary btn-sm"
                href={`/api/invoices/${selectedInvoice.id}/receipt`}
                target="_blank"
                rel="noreferrer"
              >
                Download Receipt ({selectedInvoice.receiptFilename})
              </a>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setSelectedInvoice(null)}
                aria-label="Close selected invoice"
              >
                Close
              </button>
            </div>
          </div>
          <dl className="kv-grid">
            <div>
              <dt>Account User ID</dt>
              <dd className="mono">{selectedInvoice.userId}</dd>
            </div>
            <div>
              <dt>Order Total</dt>
              <dd className="mono">{formatCents(selectedInvoice.orderTotalCents)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span className="pill">{selectedInvoice.status}</span>
              </dd>
            </div>
            <div>
              <dt>Issued At</dt>
              <dd className="mono">{new Date(selectedInvoice.createdAt).toLocaleString()}</dd>
            </div>
          </dl>
        </div>
      )}

      <div className="card">
        <h3>Your Invoices</h3>
        {loading ? (
          <p className="muted">Loading invoices...</p>
        ) : invoices.length === 0 ? (
          <p className="muted">No invoices recorded for your account yet.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Invoice ID</th>
                <th>Total</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="mono">#{inv.id}</td>
                  <td className="mono">{formatCents(inv.orderTotalCents)}</td>
                  <td>
                    <span className="pill">{inv.status}</span>
                  </td>
                  <td className="mono">{new Date(inv.createdAt).toLocaleString()}</td>
                  <td className="btn-row">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void inspectInvoice(inv.id)}
                    >
                      Inspect
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void openReceiptPreview(inv.id)}
                    >
                      View Receipt
                    </button>
                    <a
                      className="btn-ghost btn-sm"
                      href={`/api/invoices/${inv.id}/receipt`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Download
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {receiptPreview && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setReceiptPreview(null);
            }
          }}
        >
          <div className="modal-panel modal-panel-wide">
            <div className="modal-header">
              <div>
                <span className="section-label">Official Payment Record</span>
                <h2 id="receipt-modal-title" className="mono">
                  Receipt — Invoice #{receiptPreview.invoiceId}
                </h2>
              </div>
              <div className="btn-row">
                <a
                  className="btn-secondary btn-sm"
                  href={`/api/invoices/${receiptPreview.invoiceId}/receipt`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Download Receipt
                </a>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setReceiptPreview(null)}
                  aria-label="Close receipt preview"
                >
                  Close
                </button>
              </div>
            </div>

            {receiptPreview.loading && <p className="muted">Loading receipt text...</p>}
            {receiptPreview.error && <div className="alert alert-error">{receiptPreview.error}</div>}
            {receiptPreview.text !== null && (
              <div className="preview-box preview-box-flush">
                <pre>{receiptPreview.text}</pre>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
