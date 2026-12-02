import { useEffect, useState, type FormEvent } from 'react';
import type { Product, Review, UserPublic } from '@tessera/shared';
import { ApiError, catalogApi, formatCents } from '../api/client';
import { ProductIcon } from './ProductIcon';
import { ReviewItem } from './ReviewItem';

interface CatalogViewProps {
  user: UserPublic | null;
  onAddToCart: (product: Product) => void;
  onRequireLogin: () => void;
}

function getStockBadge(stock: number): { className: string; label: string } {
  if (stock <= 0) {
    return { className: 'badge badge-blocked', label: 'Out of stock' };
  }
  if (stock <= 5) {
    return { className: 'badge badge-warn', label: `${stock} left` };
  }
  return { className: 'badge badge-ok', label: `${stock} in stock` };
}

export function CatalogView({ user, onAddToCart, onRequireLogin }: CatalogViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [categories, setCategories] = useState<string[]>([
    'All',
    'Security Hardware',
    'Lab Instruments',
    'Workstation',
    'Storage',
    'Stationery',
  ]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [reviewMsg, setReviewMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  const hasActiveFilters = query.trim().length > 0 || category !== 'All';

  async function loadProducts(searchQ = query, searchCat = category) {
    setLoading(true);
    setError(null);
    try {
      const data = await catalogApi.list(searchQ, searchCat);
      setProducts(data.products);
      setCategories((prev) =>
        Array.from(new Set([...prev, ...data.products.map((p) => p.category)]))
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load catalog');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProducts('', 'All');
  }, []);

  useEffect(() => {
    if (!selectedProduct) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSelectedProduct(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedProduct]);

  async function openDetail(product: Product) {
    setSelectedProduct(product);
    setReviews([]);
    setDetailLoading(true);
    setDetailError(null);
    setReviewMsg(null);
    try {
      const data = await catalogApi.detail(product.id);
      setSelectedProduct(data.product);
      setReviews(data.reviews);
    } catch (err) {
      setDetailError(
        err instanceof ApiError ? `${err.message} (HTTP ${err.status})` : 'Failed to load product details'
      );
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    setSelectedProduct(null);
    setDetailError(null);
    setReviewMsg(null);
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void loadProducts(query, category);
  }

  function handleResetFilters() {
    setQuery('');
    setCategory('All');
    void loadProducts('', 'All');
  }

  async function handleReviewSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setReviewMsg(null);
    setSubmittingReview(true);
    try {
      const { review } = await catalogApi.addReview(selectedProduct.id, rating, reviewBody);
      setReviews((prev) => [review, ...prev]);
      setReviewBody('');
      setReviewMsg({ type: 'ok', text: 'Review submitted.' });
    } catch (err) {
      setReviewMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not submit review',
      });
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <section className="view-section">
      <div className="section-head">
        <div>
          <h2>Hardware &amp; Lab Supply Catalog</h2>
          <p className="muted">Verified campus laboratory instruments, hardware tokens, and workstation supplies</p>
        </div>
        <form onSubmit={handleSearchSubmit} className="search-bar">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search SKU, hardware name, or spec..."
            aria-label="Search catalog"
          />
          <select
            value={category}
            onChange={(e) => {
              const nextCat = e.target.value;
              setCategory(nextCat);
              void loadProducts(query, nextCat);
            }}
            aria-label="Filter by category"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary">
            Search
          </button>
          {hasActiveFilters && (
            <button type="button" className="btn-secondary" onClick={handleResetFilters}>
              Clear Search
            </button>
          )}
        </form>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="card muted">Loading catalog...</div>
      ) : products.length === 0 ? (
        <div className="card empty-state">
          <p className="muted">No matching products found.</p>
          {hasActiveFilters && (
            <button type="button" className="btn-secondary btn-sm" onClick={handleResetFilters}>
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="product-grid">
          {products.map((product) => {
            const stockBadge = getStockBadge(product.stock);
            return (
              <article key={product.id} className="product-card">
                <button
                  type="button"
                  className="product-thumb product-thumb-btn"
                  onClick={() => void openDetail(product)}
                  aria-label={`Inspect ${product.name}`}
                >
                  <ProductIcon sku={product.sku} />
                </button>
                <div className="product-meta">
                  <span className="pill">{product.category}</span>
                  <span className="sku">{product.sku}</span>
                </div>
                <h3>
                  <button
                    type="button"
                    className="product-title-btn"
                    onClick={() => void openDetail(product)}
                  >
                    {product.name}
                  </button>
                </h3>
                <p className="muted product-desc">{product.description}</p>
                <div className="product-footer">
                  <div>
                    <div className="price">{formatCents(product.priceCents)}</div>
                    <div className="stock">
                      <span className={stockBadge.className}>{stockBadge.label}</span>
                    </div>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => void openDetail(product)}
                    >
                      Details &amp; Reviews
                    </button>
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => onAddToCart(product)}
                      disabled={product.stock <= 0}
                    >
                      Add to Cart
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedProduct && (
        <div
          className="drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeDetail();
            }
          }}
        >
          <aside
            className="detail-drawer detail-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-detail-title"
          >
            <div className="drawer-header">
              <div className="drawer-title-group">
                <div className="product-meta">
                  <span className="pill">{selectedProduct.category}</span>
                  <span className="sku">{selectedProduct.sku}</span>
                  <span className={getStockBadge(selectedProduct.stock).className}>
                    {getStockBadge(selectedProduct.stock).label}
                  </span>
                </div>
                <h3 id="product-detail-title">{selectedProduct.name}</h3>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={closeDetail}
                aria-label="Close product details"
              >
                Close
              </button>
            </div>

            <div className="drawer-body">
              <div className="drawer-summary">
                <ProductIcon sku={selectedProduct.sku} compact />
                <div className="drawer-spec">
                  <p className="muted">{selectedProduct.description}</p>
                  <div className="drawer-buy-bar">
                    <div>
                      <span className="section-label">Unit Price</span>
                      <div className="price drawer-price">
                        {formatCents(selectedProduct.priceCents)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => onAddToCart(selectedProduct)}
                      disabled={selectedProduct.stock <= 0}
                    >
                      {selectedProduct.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
                    </button>
                  </div>
                </div>
              </div>

              {detailError && (
                <div className="alert alert-error alert-inline">
                  <span>{detailError}</span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => void openDetail(selectedProduct)}
                  >
                    Retry
                  </button>
                </div>
              )}

              <div className="drawer-section">
                <h4>Customer Reviews ({reviews.length})</h4>
                {detailLoading ? (
                  <p className="muted">Loading product details and reviews...</p>
                ) : reviews.length === 0 ? (
                  <p className="muted">No reviews yet. Share your lab experience below.</p>
                ) : (
                  <div className="review-list">
                    {reviews.map((rev) => (
                      <ReviewItem key={rev.id} review={rev} />
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={handleReviewSubmit} className="stack-form drawer-section review-form">
                <h4>Write a Product Review</h4>
                <label className="field">
                  <span>Rating</span>
                  <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
                    <option value={5}>5 — Excellent</option>
                    <option value={4}>4 — Good</option>
                    <option value={3}>3 — Satisfactory</option>
                    <option value={2}>2 — Fair</option>
                    <option value={1}>1 — Poor</option>
                  </select>
                </label>
                <label className="field">
                  <span>Comment</span>
                  <textarea
                    rows={4}
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="Describe build quality, compatibility, and classroom notes..."
                    required
                  />
                </label>
                {reviewMsg && (
                  <div className={`alert ${reviewMsg.type === 'ok' ? 'alert-success' : 'alert-error'}`}>
                    {reviewMsg.text}
                  </div>
                )}
                <button type="submit" className="btn-primary" disabled={submittingReview}>
                  {submittingReview
                    ? 'Submitting...'
                    : user
                      ? 'Post Review'
                      : 'Sign In to Post Review'}
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
