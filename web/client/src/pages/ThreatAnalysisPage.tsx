import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Database,
  ExternalLink,
  Flame,
  LayoutDashboard,
  RefreshCw,
  Search,
  ShieldAlert,
  Terminal,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { SocEvent, SocEventsResponse, SocStatus, SocStatusResponse } from '../types';
import { HorizontalBarList, TimelineChart } from '../components/Charts';

type ThreatTab = 'operations' | 'kibana' | 'query-lab';

const PRESET_QUERIES: Record<string, Record<string, unknown>> = {
  'Critical Exfiltration & Auth': {
    size: 15,
    sort: [{ '@timestamp': { order: 'desc' } }],
    query: {
      bool: {
        filter: [{ terms: { 'event.severity_label': ['Critical', 'High'] } }],
      },
    },
  },
  'Snowflake Database Telemetry': {
    size: 15,
    query: {
      bool: {
        filter: [{ term: { 'event.category': 'database' } }],
      },
    },
    aggs: {
      by_warehouse: { terms: { field: 'snowflake.warehouse' } },
      avg_risk: { avg: { field: 'risk_score' } },
    },
  },
  'MITRE Tactic Breakdown': {
    size: 10,
    query: { match_all: {} },
    aggs: {
      tactics: { terms: { field: 'threat.tactic.name', size: 10 } },
    },
  },
};

export function ThreatAnalysisPage({
  socStatus,
  onStatusRefresh,
}: {
  socStatus: SocStatusResponse | null;
  onStatusRefresh: () => Promise<void>;
}) {
  const [tab, setTab] = useState<ThreatTab>('operations');
  const [data, setData] = useState<SocEventsResponse | null>(null);
  const [q, setQ] = useState('');
  const [severity, setSeverity] = useState('All');
  const [category, setCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [hours, setHours] = useState(24);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<SocEvent | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Query Lab state
  const [dslText, setDslText] = useState(JSON.stringify(PRESET_QUERIES['Critical Exfiltration & Auth'], null, 2));
  const [queryResult, setQueryResult] = useState<string>('');
  const [queryMeta, setQueryMeta] = useState<string>('');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSocEvents({ q, severity, category, status: statusFilter, hours, page, limit: 20 });
      setData(res);
    } catch (err) {
      setActionBanner({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load SOC telemetry' });
    } finally {
      setLoading(false);
    }
  }, [q, severity, category, statusFilter, hours, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadEvents();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadEvents]);

  async function handleSeedElastic() {
    setBusyAction('seed');
    setActionBanner(null);
    try {
      const res = await api.seedElasticsearch();
      setActionBanner({ type: 'ok', text: res.message });
      await onStatusRefresh();
      await loadEvents();
    } catch (err) {
      setActionBanner({ type: 'err', text: err instanceof Error ? err.message : 'Seed failed' });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImportKibana() {
    setBusyAction('kibana');
    setActionBanner(null);
    try {
      await api.importKibanaDashboard();
      setActionBanner({ type: 'ok', text: 'Imported Kibana Saved Objects & Netflix SOC Threat Dashboard.' });
      await onStatusRefresh();
    } catch (err) {
      setActionBanner({ type: 'err', text: err instanceof Error ? err.message : 'Kibana import failed' });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSimulate(scenario: 'brute-force' | 'data-exfiltration' | 'sql-injection' | 'dbt-tampering') {
    setBusyAction('sim');
    setActionBanner(null);
    try {
      const created = await api.simulateAttack(scenario);
      setActionBanner({
        type: 'ok',
        text: `Injected ${created.event.severity_label} SOC alert (${created.rule.id}: ${created.rule.name}).`,
      });
      await onStatusRefresh();
      await loadEvents();
    } catch (err) {
      setActionBanner({ type: 'err', text: err instanceof Error ? err.message : 'Simulation failed' });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTriageStatus(eventId: string, nextStatus: SocStatus) {
    try {
      const updated = await api.updateSocStatus(eventId, nextStatus);
      setSelectedEvent(updated);
      await loadEvents();
    } catch (err) {
      setActionBanner({ type: 'err', text: err instanceof Error ? err.message : 'Status update failed' });
    }
  }

  async function handleRunQueryLab() {
    setBusyAction('query');
    try {
      const parsed = JSON.parse(dslText) as Record<string, unknown>;
      const res = await api.runSocQuery(parsed);
      setQueryMeta(`Mode: ${res.mode} · Took: ${res.tookMs}ms · Total Hits: ${res.total}`);
      setQueryResult(JSON.stringify(res, null, 2));
    } catch (err) {
      setQueryMeta('Query error');
      setQueryResult(err instanceof Error ? err.message : 'Invalid JSON DSL');
    } finally {
      setBusyAction(null);
    }
  }

  const criticalCount = data?.aggregations.bySeverity.find((s) => s.key === 'Critical')?.count ?? 0;
  const highCount = data?.aggregations.bySeverity.find((s) => s.key === 'High')?.count ?? 0;

  return (
    <div className="page-stack">
      <section className="soc-header-panel">
        <div className="page-title-row">
          <div>
            <div className="eyebrow cyber-eyebrow">
              <ShieldAlert size={14} />
              <span>Elastic SIEM · Kibana Dashboards · MITRE ATT&amp;CK Telemetry</span>
            </div>
            <h1>Threat Analysis (SOC Operations)</h1>
            <p className="muted">
              Real-time security monitoring across Snowflake <code>MOVIELENS</code> tables, <code>dbt/netflix</code>{' '}
              pipelines, and portal APIs via Elasticsearch &amp; Kibana.
            </p>
          </div>

          <div className="soc-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busyAction !== null}
              onClick={handleSeedElastic}
            >
              <UploadCloud size={15} />
              <span>{busyAction === 'seed' ? 'Seeding...' : 'Seed Elastic Index'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busyAction !== null}
              onClick={handleImportKibana}
            >
              <LayoutDashboard size={15} />
              <span>{busyAction === 'kibana' ? 'Importing...' : 'Import Kibana Dashboard'}</span>
            </button>
            <button
              type="button"
              className="btn btn-cyber"
              disabled={busyAction !== null}
              onClick={() => handleSimulate('data-exfiltration')}
            >
              <Flame size={15} />
              <span>Simulate Threat Alert</span>
            </button>
          </div>
        </div>

        <div className="infra-strip">
          <div className="infra-item">
            <Database size={15} />
            <span>
              Elasticsearch (<code>{socStatus?.elasticsearch.url ?? 'http://localhost:9200'}</code>):{' '}
              <strong className={socStatus?.elasticsearch.reachable ? 'text-emerald' : 'text-amber'}>
                {socStatus?.elasticsearch.reachable
                  ? `Online · ${socStatus.elasticsearch.status ?? 'green'} · ${socStatus.elasticsearch.indexedDocs} docs`
                  : 'Offline (ECS fallback active)'}
              </strong>
            </span>
          </div>
          <div className="infra-item">
            <LayoutDashboard size={15} />
            <span>
              Kibana (<code>{socStatus?.kibana.url ?? 'http://localhost:5601'}</code>):{' '}
              <strong className={socStatus?.kibana.reachable ? 'text-emerald' : 'text-amber'}>
                {socStatus?.kibana.reachable ? 'Online · Dashboard Ready' : 'Offline'}
              </strong>
            </span>
          </div>
          <div className="infra-item">
            <Activity size={15} />
            <span>
              Active Query Mode: <strong>{data?.mode === 'elasticsearch' ? 'Live Elasticsearch DSL' : 'Local ECS Engine'}</strong>
            </span>
          </div>
        </div>

        {actionBanner && (
          <div className={`alert-banner ${actionBanner.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
            <span>{actionBanner.text}</span>
            <button type="button" className="icon-btn" onClick={() => setActionBanner(null)}>
              <X size={14} />
            </button>
          </div>
        )}

        <div className="tab-bar">
          <button
            type="button"
            className={`tab-btn ${tab === 'operations' ? 'active' : ''}`}
            onClick={() => setTab('operations')}
          >
            <ShieldAlert size={15} />
            <span>SOC Operations Console</span>
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'kibana' ? 'active' : ''}`}
            onClick={() => setTab('kibana')}
          >
            <LayoutDashboard size={15} />
            <span>Kibana Dashboard Embed</span>
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'query-lab' ? 'active' : ''}`}
            onClick={() => setTab('query-lab')}
          >
            <Terminal size={15} />
            <span>Elastic Query Lab</span>
          </button>
        </div>
      </section>

      {tab === 'operations' && (
        <>
          <section className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Matched SOC Events</span>
              <strong className="kpi-value">{(data?.total ?? 0).toLocaleString()}</strong>
              <span className="kpi-sub">Last {hours}h window</span>
            </div>
            <div className="kpi-card kpi-danger">
              <span className="kpi-label">Critical Alerts</span>
              <strong className="kpi-value">{criticalCount}</strong>
              <span className="kpi-sub">{highCount} High severity events</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Mean Risk Score</span>
              <strong className="kpi-value">{data?.aggregations.avgRiskScore ?? 0} / 100</strong>
              <span className="kpi-sub">Weighted ECS risk scoring</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Unique Attacking IPs</span>
              <strong className="kpi-value">{data?.aggregations.topSourceIps.length ?? 0}</strong>
              <span className="kpi-sub">Top source telemetry tracked</span>
            </div>
          </section>

          <section className="panel toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="text"
                value={q}
                placeholder="KQL / Elastic query (e.g. RAW_RATINGS, 185.220.101.44, dbt, Exfiltration)..."
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="toolbar-controls">
              <select
                className="select-input"
                value={severity}
                onChange={(e) => {
                  setSeverity(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">Severity: All</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>

              <select
                className="select-input"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">Category: All</option>
                <option value="database">Database (Snowflake)</option>
                <option value="authentication">Authentication</option>
                <option value="pipeline">Pipeline (dbt)</option>
                <option value="web">Web / API</option>
                <option value="network">Network</option>
              </select>

              <select
                className="select-input"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">Triage: All</option>
                <option value="Open">Open</option>
                <option value="Investigating">Investigating</option>
                <option value="Contained">Contained</option>
                <option value="Resolved">Resolved</option>
              </select>

              <select className="select-input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                <option value={6}>Last 6h</option>
                <option value={24}>Last 24h</option>
                <option value={72}>Last 72h</option>
              </select>

              <button type="button" className="icon-btn" title="Refresh events" onClick={() => void loadEvents()}>
                <RefreshCw size={15} />
              </button>
            </div>
          </section>

          <section className="two-col-grid">
            <div className="panel">
              <div className="panel-header">
                <h2>Threat Telemetry Timeline (2h Buckets)</h2>
                <span className="badge">date_histogram</span>
              </div>
              <TimelineChart data={data?.aggregations.timeline ?? []} />
            </div>

            <div className="panel">
              <div className="panel-header">
                <h2>MITRE ATT&amp;CK Tactics</h2>
                <span className="badge">terms agg</span>
              </div>
              <HorizontalBarList
                data={(data?.aggregations.byTactic ?? []).map((t) => ({ label: t.key, value: t.count }))}
                accentColor="#f59e0b"
              />
            </div>
          </section>

          <section className="two-col-grid">
            <div className="panel">
              <div className="panel-header">
                <h2>Top Source IPs</h2>
                <span className="badge">source.ip</span>
              </div>
              <HorizontalBarList
                data={(data?.aggregations.topSourceIps ?? []).map((ip) => ({ label: ip.key, value: ip.count }))}
                accentColor="#22d3ee"
              />
            </div>

            <div className="panel">
              <div className="panel-header">
                <h2>Targeted Assets (Snowflake &amp; API)</h2>
                <span className="badge">destination.asset</span>
              </div>
              <HorizontalBarList
                data={(data?.aggregations.topAssets ?? []).map((a) => ({ label: a.key, value: a.count }))}
                accentColor="#e50914"
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2>SOC Detection Event Stream</h2>
                <p className="muted">Click any alert row to inspect full ECS JSON payload and update triage state.</p>
              </div>
              <div className="sim-group">
                <button type="button" className="btn btn-xs" onClick={() => handleSimulate('brute-force')}>
                  + Brute Force
                </button>
                <button type="button" className="btn btn-xs" onClick={() => handleSimulate('sql-injection')}>
                  + SQLi Probe
                </button>
                <button type="button" className="btn btn-xs" onClick={() => handleSimulate('dbt-tampering')}>
                  + dbt Tamper
                </button>
              </div>
            </div>

            {loading ? (
              <div className="loading-state">Querying SOC event stream...</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table soc-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Severity</th>
                      <th>Rule / Detection</th>
                      <th>Source IP</th>
                      <th>Target Asset</th>
                      <th>MITRE Tactic</th>
                      <th>Risk</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.events ?? []).map((ev) => (
                      <tr key={ev.id} className="clickable-row" onClick={() => setSelectedEvent(ev)}>
                        <td className="mono">{new Date(ev['@timestamp']).toLocaleTimeString()}</td>
                        <td>
                          <span className={`sev-badge sev-${ev.event.severity_label.toLowerCase()}`}>
                            {ev.event.severity_label}
                          </span>
                        </td>
                        <td>
                          <strong>{ev.rule.name}</strong>
                          <div className="muted small-text">{ev.event.action}</div>
                        </td>
                        <td className="mono">{ev.source.ip}</td>
                        <td className="mono">{ev.destination.asset}</td>
                        <td>
                          <span className="pill">
                            {ev.threat.tactic.id} · {ev.threat.tactic.name}
                          </span>
                        </td>
                        <td className="mono">{ev.risk_score}</td>
                        <td>
                          <span className={`status-pill status-${ev.status.toLowerCase()}`}>{ev.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pagination-bar">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="muted">
                Page <strong>{page}</strong> of{' '}
                <strong>{Math.max(1, Math.ceil((data?.total ?? 0) / 20))}</strong>
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page * 20 >= (data?.total ?? 0)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </section>
        </>
      )}

      {tab === 'kibana' && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Kibana SOC Threat Dashboard</h2>
              <p className="muted">
                Embedded view of <code>{socStatus?.kibana.dashboardId ?? 'netflix-soc-threat-dashboard'}</code> from{' '}
                <code>{socStatus?.kibana.url ?? 'http://localhost:5601'}</code>.
              </p>
            </div>
            {socStatus?.kibana.dashboardDirectUrl && (
              <a
                href={socStatus.kibana.dashboardDirectUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                <span>Open Full Kibana</span>
                <ExternalLink size={14} />
              </a>
            )}
          </div>

          {socStatus?.kibana.reachable ? (
            <div className="kibana-frame-wrap">
              <iframe
                title="Kibana SOC Threat Analysis Dashboard"
                src={socStatus.kibana.dashboardEmbedUrl}
                className="kibana-iframe"
              />
            </div>
          ) : (
            <div className="kibana-offline-card">
              <h3>Kibana is not running on {socStatus?.kibana.url ?? 'http://localhost:5601'}</h3>
              <p>Start the bundled Elasticsearch 8 + Kibana 8 Docker Compose stack, then seed &amp; import in one click:</p>
              <pre className="code-block">
                <code>{`# 1. From repository root (c:\\Users\\dhanu\\OneDrive\\Desktop\\projects\\netflix)\ndocker compose up -d\n\n# 2. Wait ~45s for Kibana healthcheck, then click:\n#    "Seed Elastic Index" -> "Import Kibana Dashboard" above`}</code>
              </pre>
            </div>
          )}
        </section>
      )}

      {tab === 'query-lab' && (
        <section className="two-col-grid">
          <div className="panel">
            <div className="panel-header">
              <h2>Elasticsearch _search DSL Editor</h2>
              <button type="button" className="btn btn-cyber" onClick={handleRunQueryLab}>
                Execute Query
              </button>
            </div>
            <div className="tag-row" style={{ marginBottom: '0.75rem' }}>
              {Object.entries(PRESET_QUERIES).map(([label, dsl]) => (
                <button
                  type="button"
                  key={label}
                  className="btn btn-xs"
                  onClick={() => setDslText(JSON.stringify(dsl, null, 2))}
                >
                  {label}
                </button>
              ))}
            </div>
            <textarea
              className="dsl-editor"
              value={dslText}
              onChange={(e) => setDslText(e.target.value)}
              spellCheck={false}
            />
          </div>

          <div className="panel">
            <div className="panel-header">
              <h2>Query Response</h2>
              <span className="mono muted">{queryMeta || 'Run a query to inspect Elasticsearch JSON response'}</span>
            </div>
            <pre className="code-block tall-code">
              <code>
                {queryResult ||
                  JSON.stringify(
                    {
                      hint: 'Click "Execute Query" to run against live Elasticsearch (or local ECS fallback).',
                      lastDashboardDsl: data?.executedQueryDsl ?? {},
                    },
                    null,
                    2,
                  )}
              </code>
            </pre>
          </div>
        </section>
      )}

      {selectedEvent && (
        <div className="drawer-backdrop" onClick={() => setSelectedEvent(null)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className={`sev-badge sev-${selectedEvent.event.severity_label.toLowerCase()}`}>
                  {selectedEvent.event.severity_label} · Risk {selectedEvent.risk_score}
                </span>
                <h2>{selectedEvent.rule.name}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setSelectedEvent(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="drawer-body">
              <p>{selectedEvent.message}</p>

              <div>
                <span className="kpi-label">Triage Workflow Status</span>
                <div className="triage-buttons">
                  {(['Open', 'Investigating', 'Contained', 'Resolved'] as SocStatus[]).map((st) => (
                    <button
                      type="button"
                      key={st}
                      className={`btn btn-xs ${selectedEvent.status === st ? 'btn-cyber' : ''}`}
                      onClick={() => handleTriageStatus(selectedEvent.id, st)}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="detail-grid">
                <div>
                  <span className="kpi-label">Source IP &amp; Geo</span>
                  <strong className="mono">
                    {selectedEvent.source.ip} ({selectedEvent.source.geo.country_name})
                  </strong>
                </div>
                <div>
                  <span className="kpi-label">Principal / Role</span>
                  <strong className="mono">
                    {selectedEvent.user.name} ({selectedEvent.user.role})
                  </strong>
                </div>
                <div>
                  <span className="kpi-label">MITRE ATT&amp;CK</span>
                  <strong>
                    {selectedEvent.threat.tactic.name} · {selectedEvent.threat.technique.id}
                  </strong>
                </div>
                <div>
                  <span className="kpi-label">Target Asset</span>
                  <strong className="mono">{selectedEvent.destination.asset}</strong>
                </div>
              </div>

              <div>
                <h4>Raw ECS Document (Elasticsearch Schema)</h4>
                <pre className="code-block">
                  <code>{JSON.stringify(selectedEvent, null, 2)}</code>
                </pre>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
