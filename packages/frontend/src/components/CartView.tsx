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
}

export function CartView({
  user,
  cart,
  onUpdateQty,
  onRemove,
  onClearCart,
  onCheckoutSuccess,
  onRequireLogin,
}: CartViewProps) {
  const [couponCode, setCouponCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdInvoice, setCreatedInvoice] = useState<Invoice | null>(null);

  const subtotalCents = cart.reduce(
    (sum, item) => sum + item.product.priceCents * item.quantity,
    0
  );

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireLogin();
      return;
    }
    if (cart.length === 0) return;
    setError(null);
    setSubmitting(true);
    try {
      const payloadItems = cart.map((entry) => ({
        productId: entry.product.id,
        quantity: entry.quantity,
      }));
      const res = await orderApi.checkout(payloadItems, couponCode);
      setCreatedInvoice(res.invoice);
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
            Wallet Balance: <strong>{formatCents(user.walletCents)}</strong>
          </div>
        )}
      </div>

      {createdInvoice && (
        <div className="alert alert-success">
          Order completed! Invoice #{createdInvoice.id} created for{' '}
          <strong>{formatCents(createdInvoice.orderTotalCents)}</strong>.{' '}
          <a href={`/api/invoices/${createdInvoice.id}/receipt`} target="_blank" rel="noreferrer">
            Download Receipt
          </a>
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
                {cart.map(({ product, quantity }) => (
                  <tr key={product.id}>
                    <td>
                      <strong>{product.name}</strong>
                      <div className="muted">{product.sku}</div>
                    </td>
                    <td>{formatCents(product.priceCents)}</td>
                    <td>
                      <input
                        type="number"
                        className="qty-input"
                        value={quantity}
                        onChange={(e) => onUpdateQty(product.id, Number(e.target.value))}
                      />
                    </td>
                    <td>{formatCents(product.priceCents * quantity)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => onRemove(product.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <aside className="card stack-form">
            <h3>Order Summary</h3>
            <div className="summary-row">
              <span>Estimated Subtotal</span>
              <strong>{formatCents(subtotalCents)}</strong>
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
