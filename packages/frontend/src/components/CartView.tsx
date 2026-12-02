import { useState, type FormEvent } from 'react';
import type { Invoice, Product, UserPublic } from '@tessera/shared';
import { ApiError, formatCents, orderApi } from '../api/client';

export interface CartEntry {
  product: Product;
  quantity: number;
}

interface CartViewProps {
  user: UserPublic | null;
  cart: CartEntry[];
  onUpdateQty: (productId: number, quantity: number) => void;
  onRemove: (productId: number) => void;
  onClearCart: () => void;
  onCheckoutSuccess: (invoice: Invoice, walletCents: number) => void;
  onRequireLogin: () => void;
  onViewInvoices: () => void;
}

export function CartView({
  user,
  cart,
  onUpdateQty,
  onRemove,
  onClearCart,
  onCheckoutSuccess,
  onRequireLogin,
  onViewInvoices,
}: CartViewProps) {
  const [couponCode, setCouponCode] = useState('');
  const [qtyDrafts, setQtyDrafts] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdInvoice, setCreatedInvoice] = useState<Invoice | null>(null);

  const subtotalCents = cart.reduce((sum, item) => {
    const qty = Number.isFinite(item.quantity) ? item.quantity : 0;
    return sum + item.product.priceCents * qty;
  }, 0);

  function handleQtyInputChange(productId: number, raw: string) {
    setQtyDrafts((prev) => ({ ...prev, [productId]: raw }));
    const trimmed = raw.trim();
    if (trimmed === '') {
      onUpdateQty(productId, 0);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      onUpdateQty(productId, parsed);
    }
  }

  function handleQtyInputBlur(productId: number, currentQuantity: number) {
    const raw = qtyDrafts[productId];
    if (raw === undefined) return;
    const trimmed = raw.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(parsed)) {
      onUpdateQty(productId, 0);
    } else {
      onUpdateQty(productId, parsed);
    }
    setQtyDrafts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    void currentQuantity;
  }

  function stepQuantity(productId: number, currentQuantity: number, delta: number) {
    const safeCurrent = Number.isFinite(currentQuantity) ? currentQuantity : 1;
    const nextQty = delta < 0 ? Math.max(1, safeCurrent + delta) : safeCurrent + delta;
    setQtyDrafts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    onUpdateQty(productId, nextQty);
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    if (cart.length === 0) return;

    const invalidEntry = cart.find((entry) => {
      const draft = qtyDrafts[entry.product.id];
      if (draft !== undefined) {
        const trimmed = draft.trim();
        if (trimmed === '' || !Number.isFinite(Number(trimmed))) {
          return true;
        }
      }
      return !Number.isFinite(entry.quantity);
    });

    if (invalidEntry) {
      setError(`Enter a numeric quantity for "${invalidEntry.product.name}".`);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const payloadItems = cart.map((entry) => ({
        productId: entry.product.id,
        quantity: entry.quantity,
      }));
      const res = await orderApi.checkout(payloadItems, couponCode);
      setCreatedInvoice(res.invoice);
      setQtyDrafts({});
      onClearCart();
      onCheckoutSuccess(res.invoice, res.walletCents);
    } catch (err) {
      setError(
        err instanceof ApiError ? `${err.message} (HTTP ${err.status})` : 'Checkout failed'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="view-section">
      <div className="section-head">
        <div>
          <h2>Shopping Cart &amp; Checkout</h2>
          <p className="muted">Review order quantities, apply promotional codes, and settle via campus wallet</p>
        </div>
        {user && (
          <div className="wallet-chip">
            Wallet Balance: <strong className="mono">{formatCents(user.walletCents)}</strong>
          </div>
        )}
      </div>

      {createdInvoice && (
        <div className="alert alert-success alert-inline">
          <div>
            Order completed! Invoice <strong className="mono">#{createdInvoice.id}</strong> created
            for <strong className="mono">{formatCents(createdInvoice.orderTotalCents)}</strong>.
          </div>
          <div className="btn-row">
            <button type="button" className="btn-primary btn-sm" onClick={onViewInvoices}>
              View in Wallet &amp; Invoices
            </button>
            <a
              className="btn-secondary btn-sm"
              href={`/api/invoices/${createdInvoice.id}/receipt`}
              target="_blank"
              rel="noreferrer"
            >
              Download Receipt
            </a>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => setCreatedInvoice(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {cart.length === 0 ? (
        <div className="card muted">
          Your cart is empty. Add items from the Catalog tab to begin checkout.
        </div>
      ) : (
        <form onSubmit={handleCheckout} className="checkout-layout">
          <div className="card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Unit Price</th>
                  <th>Quantity</th>
                  <th>Line Total</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {cart.map(({ product, quantity }) => {
                  const safeQuantity = Number.isFinite(quantity) ? quantity : 0;
                  const inputVal =
                    qtyDrafts[product.id] !== undefined
                      ? qtyDrafts[product.id]
                      : String(safeQuantity);
                  return (
                    <tr key={product.id}>
                      <td>
                        <strong>{product.name}</strong>
                        <div className="sku">{product.sku}</div>
                      </td>
                      <td className="mono">{formatCents(product.priceCents)}</td>
                      <td>
                        <div className="qty-stepper">
                          <button
                            type="button"
                            className="btn-secondary btn-sm stepper-btn"
                            aria-label={`Decrease quantity for ${product.name}`}
                            onClick={() => stepQuantity(product.id, safeQuantity, -1)}
                          >
                            -
                          </button>
                          <input
                            type="number"
                            className="qty-input mono"
                            aria-label={`Quantity for ${product.name}`}
                            value={inputVal}
                            onChange={(e) => handleQtyInputChange(product.id, e.target.value)}
                            onBlur={() => handleQtyInputBlur(product.id, safeQuantity)}
                          />
                          <button
                            type="button"
                            className="btn-secondary btn-sm stepper-btn"
                            aria-label={`Increase quantity for ${product.name}`}
                            onClick={() => stepQuantity(product.id, safeQuantity, 1)}
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="mono">{formatCents(product.priceCents * safeQuantity)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={() => {
                            setQtyDrafts((prev) => {
                              const next = { ...prev };
                              delete next[product.id];
                              return next;
                            });
                            onRemove(product.id);
                          }}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <aside className="card stack-form">
            <h3>Order Summary</h3>
            <div className="summary-row">
              <span>Estimated Subtotal</span>
              <strong className="mono">{formatCents(subtotalCents)}</strong>
            </div>
            <label className="field">
              <span>Promo Coupon Code</span>
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                placeholder="WELCOME10 or SINGLEUSE50"
              />
            </label>
            <div className="coupon-hints">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setCouponCode('WELCOME10')}
              >
                Use WELCOME10
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setCouponCode('SINGLEUSE50')}
              >
                Use SINGLEUSE50
              </button>
            </div>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Processing Order...' : user ? 'Complete Checkout' : 'Sign In to Checkout'}
            </button>
          </aside>
        </form>
      )}
    </section>
  );
}
