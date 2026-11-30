import { useEffect, useState } from 'react';
import type { Invoice, Product, UserPublic } from '@tessera/shared';
import { authApi, formatCents } from './api/client';
import { AdminConsoleView } from './components/AdminConsoleView';
import { CartView, type CartEntry } from './components/CartView';
import { CatalogView } from './components/CatalogView';
import { LoginModal } from './components/LoginModal';
import { MerchantWebhooksView } from './components/MerchantWebhooksView';
import { ProfileView } from './components/ProfileView';
import { WalletInvoicesView } from './components/WalletInvoicesView';

type ActiveTab = 'catalog' | 'cart' | 'wallet' | 'profile' | 'merchant' | 'admin';

const ACADEMIC_BANNER =
  'Tessera Course Lab — University Information Security Teaching Application (Simulated Classroom Environment)';

export function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('catalog');
  const [loginOpen, setLoginOpen] = useState(false);
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    authApi
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null));
  }, []);

  function addToCart(product: Product) {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setToast(`Added "${product.name}" to cart.`);
  }

  function updateQty(productId: number, quantity: number) {
    setCart((prev) =>
      prev.map((item) => (item.product.id === productId ? { ...item, quantity } : item))
    );
  }

  function removeFromCart(productId: number) {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  }

  function handleCheckoutSuccess(_invoice: Invoice, walletCents: number) {
    setUser((prev) => (prev ? { ...prev, walletCents } : prev));
  }

  async function handleLogout() {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
      setToast('Signed out.');
    }
  }

  const cartCount = cart.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);

  return (
    <div className="app-shell">
      <div className="academic-strip">{ACADEMIC_BANNER}</div>

      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#4f46e5" />
              <path d="M8 22V10l8 7 8-7v12h-3v-6.5l-5 4.4-5-4.4V22H8z" fill="#ffffff" />
            </svg>
            <div>
              <h1>Tessera</h1>
              <span className="brand-sub">Course Lab Storefront</span>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Primary navigation">
            <button
              type="button"
              className={activeTab === 'catalog' ? 'nav-btn active' : 'nav-btn'}
              onClick={() => setActiveTab('catalog')}
            >
              Catalog
            </button>
            <button
              type="button"
              className={activeTab === 'cart' ? 'nav-btn active' : 'nav-btn'}
              onClick={() => setActiveTab('cart')}
            >
              Cart ({cartCount})
            </button>
            <button
              type="button"
              className={activeTab === 'wallet' ? 'nav-btn active' : 'nav-btn'}
              onClick={() => setActiveTab('wallet')}
            >
              Wallet &amp; Invoices
            </button>
            <button
              type="button"
              className={activeTab === 'profile' ? 'nav-btn active' : 'nav-btn'}
              onClick={() => setActiveTab('profile')}
            >
              Profile
            </button>
            <button
              type="button"
              className={activeTab === 'merchant' ? 'nav-btn active' : 'nav-btn'}
              onClick={() => setActiveTab('merchant')}
            >
              Merchant Webhooks
            </button>
            <button
              type="button"
              className={activeTab === 'admin' ? 'nav-btn active' : 'nav-btn'}
              onClick={() => setActiveTab('admin')}
            >
              Admin Console
            </button>
          </nav>

          <div className="header-actions">
            <a className="telemetry-link" href="/telemetry/" target="_blank" rel="noreferrer">
              Live Telemetry Panel
            </a>
            {user ? (
              <div className="user-pill">
                <span>
                  {user.displayName} ({user.role}) · {formatCents(user.walletCents)}
                </span>
                <button type="button" className="btn-secondary btn-sm" onClick={() => void handleLogout()}>
                  Sign Out
                </button>
              </div>
            ) : (
              <button type="button" className="btn-primary btn-sm" onClick={() => setLoginOpen(true)}>
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="main-content">
        {toast && (
          <div className="toast-bar">
            <span>{toast}</span>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setToast(null)}>
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'catalog' && (
          <CatalogView
            user={user}
            onAddToCart={addToCart}
            onRequireLogin={() => setLoginOpen(true)}
          />
        )}
        {activeTab === 'cart' && (
          <CartView
            user={user}
            cart={cart}
            onUpdateQty={updateQty}
            onRemove={removeFromCart}
            onClearCart={() => setCart([])}
            onCheckoutSuccess={handleCheckoutSuccess}
            onRequireLogin={() => setLoginOpen(true)}
          />
        )}
        {activeTab === 'wallet' && (
          <WalletInvoicesView user={user} onRequireLogin={() => setLoginOpen(true)} />
        )}
        {activeTab === 'profile' && (
          <ProfileView
            user={user}
            onUpdated={(nextUser) => setUser(nextUser)}
            onRequireLogin={() => setLoginOpen(true)}
          />
        )}
        {activeTab === 'merchant' && (
          <MerchantWebhooksView user={user} onRequireLogin={() => setLoginOpen(true)} />
        )}
        {activeTab === 'admin' && (
          <AdminConsoleView user={user} onRequireLogin={() => setLoginOpen(true)} />
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <span>{ACADEMIC_BANNER}</span>
          <a href="/telemetry/" target="_blank" rel="noreferrer">
            Open Live Telemetry Panel
          </a>
        </div>
      </footer>

      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          setToast(`Signed in as ${loggedInUser.displayName} (${loggedInUser.role}).`);
        }}
      />
    </div>
  );
}
