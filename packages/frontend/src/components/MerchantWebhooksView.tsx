import { useEffect, useState, type FormEvent } from 'react';
import type { UserPublic, WebhookConfig } from '@tessera/shared';
import { ApiError, merchantApi, type WebhookTestResult } from '../api/client';

interface MerchantWebhooksViewProps {
  user: UserPublic | null;
  onRequireLogin: () => void;
}

export function MerchantWebhooksView({ user, onRequireLogin }: MerchantWebhooksViewProps) {
  const [config, setConfig] = useState<WebhookConfig | null>(null);
  const [targetUrl, setTargetUrl] = useState('https://hooks.tessera.edu/orders');
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WebhookTestResult | null>(null);

  useEffect(() => {
    if (!user || (user.role !== 'merchant' && user.role !== 'admin')) {
      setConfig(null);
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    merchantApi
      .getWebhook()
      .then((res) => {
        setConfig(res.webhook);
        if (res.webhook?.targetUrl) {
          setTargetUrl(res.webhook.targetUrl);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : 'Unable to load webhook configuration');
      })
      .finally(() => setLoading(false));
  }, [user?.id, user?.role]);

  if (!user) {
    return (
      <section className="view-section card">
        <h2>Merchant Webhooks</h2>
        <p className="muted">Sign in with a merchant or admin account to manage outbound order webhooks.</p>
        <div className="btn-row">
          <button type="button" className="btn-primary" onClick={onRequireLogin}>
            Sign In
          </button>
        </div>
      </section>
    );
  }

  if (user.role !== 'merchant' && user.role !== 'admin') {
    return (
      <section className="view-section card">
        <h2>Merchant Webhooks</h2>
        <div className="alert alert-error">
          Merchant or Admin role required. Current account role: <strong>{user.role}</strong>.
        </div>
        <div className="btn-row">
          <button type="button" className="btn-primary" onClick={onRequireLogin}>
            Switch Account (Sign In)
          </button>
        </div>
      </section>
    );
  }

  async function handleTest(e: FormEvent) {
    e.preventDefault();
    setTesting(true);
    setError(null);
    setResult(null);
    try {
      const res = await merchantApi.testWebhook(targetUrl);
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setResult({
          allowed: false,
          targetUrl,
          httpStatus: err.status,
          reason: err.payload.reason || err.message,
        });
      } else {
        setError('Webhook test request failed');
      }
    } finally {
      setTesting(false);
    }
  }

  return (
    <section className="view-section">
      <div className="section-head">
        <div>
          <h2>Merchant Outbound Webhooks</h2>
          <p className="muted">Configure and test server-to-server order notification endpoints</p>
        </div>
      </div>

      {loading && <div className="card muted">Loading webhook config...</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="two-col">
        <div className="card">
          <h3>Saved Endpoint Configuration</h3>
          {config ? (
            <dl className="kv-grid">
              <div>
                <dt>Endpoint URL</dt>
                <dd className="mono">{config.targetUrl}</dd>
              </div>
              <div>
                <dt>Last HTTP Status</dt>
                <dd className="mono">{config.lastStatus ?? 'N/A'}</dd>
              </div>
              <div>
                <dt>Last Updated</dt>
                <dd className="mono">{new Date(config.updatedAt).toLocaleString()}</dd>
              </div>
            </dl>
          ) : (
            <p className="muted">No saved webhook configuration found.</p>
          )}
        </div>

        <form onSubmit={handleTest} className="card stack-form">
          <h3>Test Outbound Delivery</h3>
          <label className="field">
            <span>Target Webhook URL</span>
            <input
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://hooks.tessera.edu/orders"
              required
            />
          </label>
          <button type="submit" className="btn-primary" disabled={testing}>
            {testing ? 'Sending Test Event...' : 'Send Test Webhook'}
          </button>
        </form>
      </div>

      {result && (
        <div className="card detail-panel">
          <div className="detail-header">
            <h3>Delivery Inspection Result</h3>
            <span className={`badge ${result.allowed ? 'badge-ok' : 'badge-blocked'}`}>
              {result.allowed ? 'ALLOWED' : 'BLOCKED'}
            </span>
          </div>
          <dl className="kv-grid">
            <div>
              <dt>Target URL</dt>
              <dd className="mono">{result.targetUrl}</dd>
            </div>
            <div>
              <dt>HTTP Status</dt>
              <dd className="mono">{result.httpStatus ?? 'N/A'}</dd>
            </div>
            {result.reason && (
              <div>
                <dt>Policy Reason</dt>
                <dd>{result.reason}</dd>
              </div>
            )}
          </dl>
          {result.responsePreview !== undefined && (
            <div className="preview-box">
              <span className="section-label">Response Preview</span>
              <pre>{result.responsePreview || '(empty body)'}</pre>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
