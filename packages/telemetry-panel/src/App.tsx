import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SecurityEvent, WebhookDeliveryRecord } from '@tessera/shared';

const ACADEMIC_BANNER =
  'Tessera Course Lab — University Information Security Teaching Application (Simulated Classroom Environment)';

const LAYERS = ['all', 'edge', 'auth', 'api', 'db', 'egress'] as const;

function statusBadgeClass(status: number): string {
  if (status >= 500) return 'status-badge status-5xx';
  if (status === 429) return 'status-badge status-429';
  if (status === 401 || status === 403) return 'status-badge status-403';
  if (status >= 400) return 'status-badge status-400';
  return 'status-badge status-2xx';
}

function layerPillClass(layer: string): string {
  const known = ['edge', 'auth', 'api', 'db', 'egress'];
  return known.includes(layer) ? `layer-pill layer-${layer}` : 'layer-pill layer-default';
}

function formatDetailValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join(', ');
  }
  if (value !== null && typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

function DetailSummary({ event }: { event: SecurityEvent }) {
  const detail = event.detail ?? {};

  if (event.layer === 'edge' && (typeof detail.category === 'string' || Array.isArray(detail.ruleIds))) {
    const category = typeof detail.category === 'string' ? detail.category : 'OWASP CRS WAF Alert';
    const ruleIds = Array.isArray(detail.ruleIds) ? detail.ruleIds.map((id) => String(id)) : [];
    const ruleEngine = typeof detail.ruleEngine === 'string' ? detail.ruleEngine : 'Unknown';
    const method = typeof detail.method === 'string' ? detail.method : '';
    const isBlocked = event.eventType === 'waf_blocked';

    return (
      <div className="waf-detail">
        <div className="waf-detail-top">
          <span className="waf-category">{category}</span>
          <span className={isBlocked ? 'waf-mode waf-mode-block' : 'waf-mode waf-mode-detect'}>
            {isBlocked ? 'BLOCKED' : 'DETECT'} · {ruleEngine}
          </span>
          {method && <span className="waf-method">{method}</span>}
        </div>
        {ruleIds.length > 0 && (
          <div className="crs-list">
            {ruleIds.map((id) => (
              <span key={id} className="crs-badge">
                CRS {id}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  const entries = Object.entries(detail).filter(
    ([, v]) => v !== undefined && v !== null && v !== ''
  );
  if (entries.length === 0) {
    return <span className="detail-empty">—</span>;
  }

  return (
    <div className="detail-kv-list">
      {entries.map(([key, val]) => (
        <span key={key} className="detail-kv">
          <span className="detail-key">{key}:</span>{' '}
          <span className="detail-val">{formatDetailValue(val)}</span>
        </span>
      ))}
    </div>
  );
}

export function App() {
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryRecord[]>([]);
  const [layerFilter, setLayerFilter] = useState<(typeof LAYERS)[number]>('all');
  const [streamConnected, setStreamConnected] = useState(false);
  const [lastSync, setLastSync] = useState<string>('—');
  const [error, setError] = useState<string | null>(null);
  const [refreshState, setRefreshState] = useState<'idle' | 'refreshing' | 'done'>('idle');
  const refreshTimerRef = useRef<number | null>(null);

  const fetchSnapshot = useCallback(async (manual = false) => {
    if (manual) {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      setRefreshState('refreshing');
    }

    try {
      const [evRes, whRes] = await Promise.all([
        fetch('/api/telemetry/events', { credentials: 'include' }),
        fetch('/api/telemetry/webhooks', { credentials: 'include' }),
      ]);
      if (!evRes.ok || !whRes.ok) {
        throw new Error(`Telemetry API returned ${evRes.status}/${whRes.status}`);
      }
      const evJson = (await evRes.json()) as { events: SecurityEvent[] };
      const whJson = (await whRes.json()) as { deliveries: WebhookDeliveryRecord[] };
      setEvents(evJson.events ?? []);
      setDeliveries(whJson.deliveries ?? []);
      setLastSync(new Date().toLocaleTimeString());
      setError(null);
      if (manual) {
        setRefreshState('done');
        refreshTimerRef.current = window.setTimeout(() => {
          setRefreshState('idle');
        }, 1200);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach telemetry API');
      if (manual) {
        setRefreshState('idle');
      }
    }
  }, []);

  useEffect(() => {
    void fetchSnapshot();
    const pollTimer = window.setInterval(() => {
      void fetchSnapshot();
    }, 2000);

    const es = new EventSource('/api/telemetry/stream', { withCredentials: true });
    es.onopen = () => setStreamConnected(true);
    es.onerror = () => setStreamConnected(false);
    es.onmessage = (msg) => {
      try {
        const incoming = JSON.parse(msg.data) as SecurityEvent;
        if (!incoming || typeof incoming.id !== 'number') return;
        setEvents((prev) => {
          const deduped = prev.filter((item) => item.id !== incoming.id);
          return [incoming, ...deduped].slice(0, 100);
        });
        setLastSync(new Date().toLocaleTimeString());
        if (
          incoming.eventType === 'webhook_delivery_allowed' ||
          incoming.eventType === 'webhook_delivery_blocked'
        ) {
          void fetchSnapshot();
        }
      } catch {
        // Ignore heartbeat or non-JSON frames
      }
    };

    return () => {
      window.clearInterval(pollTimer);
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      es.close();
    };
  }, [fetchSnapshot]);

  const layerCounts = useMemo(() => {
    const counts: Record<(typeof LAYERS)[number], number> = {
      all: events.length,
      edge: 0,
      auth: 0,
      api: 0,
      db: 0,
      egress: 0,
    };
    for (const ev of events) {
      if (ev.layer === 'edge' || ev.layer === 'auth' || ev.layer === 'api' || ev.layer === 'db' || ev.layer === 'egress') {
        counts[ev.layer] += 1;
      }
    }
    return counts;
  }, [events]);

  const kpis = useMemo(() => {
    const edgeEvents = events.filter((e) => e.layer === 'edge');
    const wafBlocked = edgeEvents.filter((e) => e.eventType === 'waf_blocked').length;
    const wafDetected = edgeEvents.filter((e) => e.eventType === 'waf_detected').length;
    const rateLimited = events.filter((e) => e.httpStatus === 429).length;
    const accessBlocked = events.filter((e) => e.httpStatus === 401 || e.httpStatus === 403).length;
    const validationRejected = events.filter((e) => e.httpStatus === 400).length;
    const blockedWebhooks = deliveries.filter((d) => !d.allowed).length;
    return {
      total: events.length,
      wafTotal: edgeEvents.length,
      wafBlocked,
      wafDetected,
      rateLimited,
      accessBlocked,
      validationRejected,
      blockedWebhooks,
    };
  }, [events, deliveries]);

  const visibleEvents = useMemo(() => {
    if (layerFilter === 'all') return events;
    return events.filter((e) => e.layer === layerFilter);
  }, [events, layerFilter]);

  const refreshLabel =
    refreshState === 'refreshing' ? 'Refreshing…' : refreshState === 'done' ? 'Refreshed' : 'Refresh Now';

  return (
    <div className="telemetry-shell">
      <div className="academic-banner">{ACADEMIC_BANNER}</div>

      <header className="telemetry-header">
        <div className="header-title">
          <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="4" fill="#1A212C" stroke="#3B82F6" strokeWidth="1.5" />
            <path d="M16 5l9 4v7c0 5.5-3.8 10.4-9 12-5.2-1.6-9-6.5-9-12V9l9-4z" fill="#3B82F6" />
          </svg>
          <div>
            <h1>Live Security &amp; Telemetry Panel</h1>
            <p className="subtitle">Real-time control-plane visibility across Edge, Auth, API, DB, and Egress layers</p>
          </div>
        </div>

        <div className="header-controls">
          <span className={streamConnected ? 'conn-pill conn-live' : 'conn-pill conn-poll'}>
            {streamConnected ? 'SSE Stream Connected' : '2s Polling Active'}
          </span>
          <span className="sync-time">Last sync: {lastSync}</span>
          <button
            type="button"
            className={refreshState === 'done' ? 'refresh-btn refresh-btn-done' : 'refresh-btn'}
            disabled={refreshState === 'refreshing'}
            onClick={() => void fetchSnapshot(true)}
          >
            {refreshLabel}
          </button>
          <a className="store-link" href="/capture/">
            Attacker Capture Panel
          </a>
          <a className="store-link" href="/">
            Back to Storefront
          </a>
        </div>
      </header>

      <main className="telemetry-main">
        {error && <div className="error-banner">{error}</div>}

        <section className="kpi-grid" aria-label="Security telemetry metrics">
          <div className="kpi-card">
            <span className="kpi-label">Total Events (Buffer)</span>
            <strong className="kpi-num">{kpis.total}</strong>
          </div>
          <div className={kpis.wafBlocked > 0 ? 'kpi-card kpi-red' : 'kpi-card kpi-amber'}>
            <span className="kpi-label">WAF Detections (Edge)</span>
            <strong className="kpi-num">{kpis.wafTotal}</strong>
            <span className="kpi-sub">
              {kpis.wafBlocked} blocked · {kpis.wafDetected} detect-only
            </span>
          </div>
          <div className="kpi-card kpi-amber">
            <span className="kpi-label">Rate Limited (429)</span>
            <strong className="kpi-num">{kpis.rateLimited}</strong>
          </div>
          <div className="kpi-card kpi-red">
            <span className="kpi-label">Access / Ownership Blocked (401/403)</span>
            <strong className="kpi-num">{kpis.accessBlocked}</strong>
          </div>
          <div className="kpi-card kpi-blue">
            <span className="kpi-label">Validation Rejected (400)</span>
            <strong className="kpi-num">{kpis.validationRejected}</strong>
          </div>
          <div className="kpi-card kpi-red">
            <span className="kpi-label">Blocked Egress Webhooks</span>
            <strong className="kpi-num">{kpis.blockedWebhooks}</strong>
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-head">
            <h2>Live Security Events Stream</h2>
            <div className="filter-pills" role="group" aria-label="Filter by security layer">
              {LAYERS.map((layer) => (
                <button
                  key={layer}
                  type="button"
                  className={layerFilter === layer ? 'filter-btn active' : 'filter-btn'}
                  onClick={() => setLayerFilter(layer)}
                >
                  {layer.toUpperCase()} ({layerCounts[layer]})
                </button>
              ))}
            </div>
          </div>

          <div className="table-wrap">
            <table className="telemetry-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Layer</th>
                  <th>Event Type</th>
                  <th>Status</th>
                  <th>Actor</th>
                  <th>Path</th>
                  <th>Detail Summary</th>
                </tr>
              </thead>
              <tbody>
                {visibleEvents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="empty-cell">
                      No security events recorded yet for this filter.
                    </td>
                  </tr>
                ) : (
                  visibleEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="mono tabular">{new Date(ev.ts).toLocaleTimeString()}</td>
                      <td>
                        <span className={layerPillClass(ev.layer)}>{ev.layer}</span>
                      </td>
                      <td className="mono event-type">{ev.eventType}</td>
                      <td>
                        <span className={statusBadgeClass(ev.httpStatus)}>{ev.httpStatus}</span>
                      </td>
                      <td className="mono tabular">{ev.actor}</td>
                      <td className="mono path-cell">{ev.path}</td>
                      <td className="detail-cell">
                        <DetailSummary event={ev} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-head">
            <h2>Recent Outbound Webhook Deliveries</h2>
            <span className="subtitle">Egress URL validation &amp; policy enforcement audit</span>
          </div>

          <div className="table-wrap">
            <table className="telemetry-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Target URL</th>
                  <th>HTTP Status</th>
                  <th>Decision</th>
                  <th>Policy Reason</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty-cell">
                      No outbound webhook deliveries logged yet.
                    </td>
                  </tr>
                ) : (
                  deliveries.map((del) => (
                    <tr key={del.id}>
                      <td className="mono tabular">{new Date(del.ts).toLocaleTimeString()}</td>
                      <td className="mono tabular">{del.actor}</td>
                      <td className="mono url-cell">{del.targetUrl}</td>
                      <td className="mono tabular">
                        {del.httpStatus !== null && del.httpStatus !== undefined
                          ? del.httpStatus
                          : del.allowed
                            ? 'N/A'
                            : 'BLOCKED'}
                      </td>
                      <td>
                        <span className={del.allowed ? 'decision-allowed' : 'decision-blocked'}>
                          {del.allowed ? 'ALLOWED' : 'BLOCKED'}
                        </span>
                      </td>
                      <td>{del.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
