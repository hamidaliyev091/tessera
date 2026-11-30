import { useEffect, useState, type FormEvent } from 'react';
import type { Product, Review, UserPublic } from '@tessera/shared';
import { ApiError, catalogApi, formatCents } from '../api/client';
import { ReviewItem } from './ReviewItem';

interface CatalogViewProps {
  user: UserPublic | null;
  onAddToCart: (product: Product) => void;
  onRequireLogin: () => void;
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
  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [reviewMsg, setReviewMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  async function openDetail(product: Product) {
    setSelectedProduct(product);
    setDetailLoading(true);
    setReviewMsg(null);
    try {
      const data = await catalogApi.detail(product.id);
      setSelectedProduct(data.product);
      setReviews(data.reviews);
    } catch (err) {
      setReviewMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to load product reviews',
      });
    } finally {
      setDetailLoading(false);
    }
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    void loadProducts(query, category);
  }

  async function handleReviewSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    if (!user) {
      onRequireLogin();
      return;
    }
    setReviewMsg(null);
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
    }
  }

  return (
    <section className="view-section">
      <div className="section-head">
        <div>
          <h2>Hardware &amp; Lab Supply Catalog</h2>
          <p className="muted">Browse verified campus laboratory equipment and security hardware</p>
        </div>
        <form onSubmit={handleSearchSubmit} className="search-bar">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products by name or keyword..."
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
        </form>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="card muted">Loading catalog...</div>
      ) : products.length === 0 ? (
        <div className="card muted">No matching products found.</div>
      ) : (
        <div className="product-grid">
          {products.map((product) => (
            <article key={product.id} className="product-card">
              <div className="product-thumb">
                <img src={product.imageUrl} alt={product.name} />
              </div>
              <div className="product-meta">
                <span className="pill">{product.category}</span>
                <span className="sku">{product.sku}</span>
              </div>
              <h3>{product.name}</h3>
              <p className="muted product-desc">{product.description}</p>
              <div className="product-footer">
                <div>
                  <div className="price">{formatCents(product.priceCents)}</div>
                  <div className="stock">{product.stock} in stock</div>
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
          ))}
        </div>
      )}

      {selectedProduct && (
        <div className="detail-panel card">
          <div className="detail-header">
            <div>
              <span className="pill">{selectedProduct.category}</span>
              <h3>{selectedProduct.name}</h3>
              <p className="muted">{selectedProduct.description}</p>
            </div>
            <div className="detail-actions">
              <span className="price">{formatCents(selectedProduct.priceCents)}</span>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => onAddToCart(selectedProduct)}
              >
                Add to Cart
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setSelectedProduct(null)}
              >
                Close
              </button>
            </div>
          </div>

          <div className="detail-columns">
            <div>
              <h4>Customer Reviews ({reviews.length})</h4>
              {detailLoading ? (
                <p className="muted">Loading reviews...</p>
              ) : reviews.length === 0 ? (
                <p className="muted">No reviews yet. Share your lab experience.</p>
              ) : (
                <div className="review-list">
                  {reviews.map((rev) => (
                    <ReviewItem key={rev.id} review={rev} />
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleReviewSubmit} className="stack-form review-form">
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
              <button type="submit" className="btn-primary">
                {user ? 'Post Review' : 'Sign In to Post Review'}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
