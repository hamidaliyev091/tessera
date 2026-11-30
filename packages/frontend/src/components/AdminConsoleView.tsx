import { useEffect, useState } from 'react';
import type { UserPublic } from '@tessera/shared';
import { adminApi, ApiError, formatCents, type AdminOverviewResponse } from '../api/client';

interface AdminConsoleViewProps {
  user: UserPublic | null;
  onRequireLogin: () => void;
}

export function AdminConsoleView({ user, onRequireLogin }: AdminConsoleViewProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.overview();
      setOverview(data);
    } catch (err) {
      setOverview(null);
      setError(
        err instanceof ApiError ? `${err.message} (HTTP ${err.status})` : 'Unable to load admin overview'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user) {
      void loadOverview();
    } else {
      setOverview(null);
      setError(null);
    }
  }, [user?.id, user?.role]);

  if (!user) {
    return (
      <section className="view-section card">
        <h2>Admin Console</h2>
        <p className="muted">Sign in with an administrator account to inspect platform metrics and user accounts.</p>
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
          <h2>Administrator Console</h2>
          <p className="muted">Store operations summary and user directory</p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => void loadOverview()}>
          Refresh Overview
        </button>
      </div>

      {loading && <div className="card muted">Loading administrator overview...</div>}
      {error && <div className="alert alert-error">{error}</div>}

      {overview && (
        <>
          <div className="kpi-row">
            <div className="kpi-card">
              <span className="kpi-label">Registered Users</span>
              <strong className="kpi-value">{overview.metrics.userCount}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Catalog Products</span>
              <strong className="kpi-value">{overview.metrics.productCount}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Total Invoices</span>
              <strong className="kpi-value">{overview.metrics.invoiceCount}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Gross Volume</span>
              <strong className="kpi-value">{formatCents(overview.metrics.totalRevenueCents)}</strong>
            </div>
          </div>

          <div className="card">
            <h3>User Directory</h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Display Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Wallet</th>
                </tr>
              </thead>
              <tbody>
                {overview.users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.id}</td>
                    <td>{u.displayName}</td>
                    <td className="mono">{u.email}</td>
                    <td>
                      <span className="pill">{u.role}</span>
                    </td>
                    <td>{formatCents(u.walletCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
