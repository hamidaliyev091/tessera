import { useEffect, useState, type FormEvent } from 'react';
import type { Invoice, UserPublic } from '@tessera/shared';
import { ApiError, formatCents, orderApi } from '../api/client';

interface WalletInvoicesViewProps {
  user: UserPublic | null;
  onRequireLogin: () => void;
}

export function WalletInvoicesView({ user, onRequireLogin }: WalletInvoicesViewProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [lookupId, setLookupId] = useState('1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    }
  }, [user?.id]);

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

  function handleLookup(e: FormEvent) {
    e.preventDefault();
    const id = Number(lookupId);
    if (!Number.isFinite(id) || id <= 0) return;
    void inspectInvoice(id);
  }

  if (!user) {
    return (
      <section className="view-section card">
        <h2>Wallet &amp; Invoices</h2>
        <p className="muted">Sign in to view your campus wallet balance and order invoices.</p>
        <button type="button" className="btn-primary" onClick={onRequireLogin}>
          Sign In
        </button>
      </section>
    );
  }

  return (
    <section className="view-section">
      <div className="section-head">
        <div>
          <h2>Wallet &amp; Order Invoices</h2>
          <p className="muted">Inspect settled invoices and download official payment receipts</p>
        </div>
        <div className="wallet-chip">
          Available Balance: <strong>{formatCents(user.walletCents)}</strong>
        </div>
      </div>

      <form onSubmit={handleLookup} className="card inline-lookup">
        <label className="field inline-field">
          <span>Inspect Invoice by ID</span>
          <input
            type="number"
            min={1}
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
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
            <h3>Invoice #{selectedInvoice.id}</h3>
            <a
              className="btn-primary btn-sm"
              href={`/api/invoices/${selectedInvoice.id}/receipt`}
              target="_blank"
              rel="noreferrer"
            >
              Download Receipt ({selectedInvoice.receiptFilename})
            </a>
          </div>
          <dl className="kv-grid">
            <div>
              <dt>Account User ID</dt>
              <dd>{selectedInvoice.userId}</dd>
            </div>
            <div>
              <dt>Order Total</dt>
              <dd>{formatCents(selectedInvoice.orderTotalCents)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{selectedInvoice.status}</dd>
            </div>
            <div>
              <dt>Issued At</dt>
              <dd>{new Date(selectedInvoice.createdAt).toLocaleString()}</dd>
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
                  <td>#{inv.id}</td>
                  <td>{formatCents(inv.orderTotalCents)}</td>
                  <td>
                    <span className="pill">{inv.status}</span>
                  </td>
                  <td>{new Date(inv.createdAt).toLocaleString()}</td>
                  <td className="btn-row">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void inspectInvoice(inv.id)}
                    >
                      Inspect
                    </button>
                    <a
                      className="btn-ghost btn-sm"
                      href={`/api/invoices/${inv.id}/receipt`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Receipt
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
