import { useEffect, useState, type FormEvent } from 'react';
import type { UserPublic } from '@tessera/shared';
import { ApiError, authApi } from '../api/client';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserPublic) => void;
}

const DEMO_ACCOUNTS = [
  { label: 'Alice (Customer)', email: 'alice@tessera.edu', pass: 'CourseLab!Alice2026' },
  { label: 'Bob (Customer)', email: 'bob@tessera.edu', pass: 'CourseLab!Bob2026' },
  { label: 'Merchant Account', email: 'merchant@tessera.edu', pass: 'CourseLab!Merch2026' },
  { label: 'Lab Admin', email: 'admin@tessera.edu', pass: 'CourseLab!Admin2026' },
];

export function LoginModal({ isOpen, onClose, onSuccess }: LoginModalProps) {
  const [email, setEmail] = useState('alice@tessera.edu');
  const [password, setPassword] = useState('CourseLab!Alice2026');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { user } = await authApi.login(email, password);
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? `${err.message} (HTTP ${err.status})` : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="login-title">Sign In to Tessera</h2>
            <p className="muted">Simulated classroom accounts for role-based coursework</p>
          </div>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label="Close sign in dialog">
            Close
          </button>
        </div>

        <div className="quick-fill-section">
          <span className="section-label">Classroom Quick-Fill</span>
          <div className="quick-fill-grid">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setEmail(acct.email);
                  setPassword(acct.pass);
                  setError(null);
                }}
              >
                {acct.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="stack-form">
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>

          {error && <div className="alert alert-error">{error}</div>}

          <div className="modal-actions modal-actions-end">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
