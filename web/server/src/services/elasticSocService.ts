import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Client } from '@elastic/elasticsearch';
import type { SocEvent, SocSeverity, SocStatus, SocStatusResponse } from '../types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const KIBANA_NDJSON_PATH = path.join(REPO_ROOT, 'elastic', 'kibana-soc-dashboard.ndjson');

const ELASTICSEARCH_URL = process.env.ELASTICSEARCH_URL ?? 'http://localhost:9200';
const KIBANA_URL = process.env.KIBANA_URL ?? 'http://localhost:5601';
const SOC_INDEX_PREFIX = process.env.SOC_INDEX_PREFIX ?? 'netflix-soc-logs';
const SOC_WRITE_INDEX = `${SOC_INDEX_PREFIX}-2026.12`;
const KIBANA_DASHBOARD_ID = process.env.KIBANA_DASHBOARD_ID ?? 'netflix-soc-threat-dashboard';

const SEVERITY_NUM: Record<SocSeverity, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

interface ScenarioTemplate {
  category: SocEvent['event']['category'];
  action: string;
  severity: SocSeverity;
  outcome: SocEvent['event']['outcome'];
  ip: string;
  country: string;
  city: string;
  service: string;
  port: number;
  asset: string;
  user: string;
  role: string;
  indicatorType: string;
  indicatorValue: string;
  tacticId: string;
  tacticName: string;
  techniqueId: string;
  techniqueName: string;
  ruleId: string;
  ruleName: string;
  riskScore: number;
  message: string;
  snowflake?: SocEvent['snowflake'];
  http?: SocEvent['http'];
}

const SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  {
    category: 'database',
    action: 'snowflake-bulk-exfiltration-attempt',
    severity: 'Critical',
    outcome: 'blocked',
    ip: '185.220.101.44',
    country: 'Germany',
    city: 'Frankfurt',
    service: 'snowflake-warehouse',
    port: 443,
    asset: 'MOVIELENS.RAW.RAW_RATINGS',
    user: 'svc_etl_temp',
    role: 'TRANSFORM',
    indicatorType: 'ipv4-addr',
    indicatorValue: '185.220.101.44',
    tacticId: 'TA0010',
    tacticName: 'Exfiltration',
    techniqueId: 'T1567',
    techniqueName: 'Exfiltration Over Web Service',
    ruleId: 'SOC-SF-001',
    ruleName: 'Anomalous Bulk Export on MovieLens 20M Ratings Table',
    riskScore: 96,
    message: 'Blocked unscheduled COPY INTO external stage on MOVIELENS.RAW.RAW_RATINGS (533 MB) from Tor exit IP 185.220.101.44.',
    snowflake: {
      warehouse: 'COMPUTE_WH',
      database: 'MOVIELENS',
      schema: 'RAW',
      query_type: 'COPY_UNLOAD',
      bytes_scanned_mb: 512,
    },
  },
  {
    category: 'authentication',
    action: 'credential-stuffing-burst',
    severity: 'Critical',
    outcome: 'failure',
    ip: '45.155.205.91',
    country: 'Netherlands',
    city: 'Amsterdam',
    service: 'snowflake-auth',
    port: 443,
    asset: 'ELLLXAO-EV58950.snowflakecomputing.com',
    user: 'dbt',
    role: 'TRANSFORM',
    indicatorType: 'ipv4-addr',
    indicatorValue: '45.155.205.91',
    tacticId: 'TA0006',
    tacticName: 'Credential Access',
    techniqueId: 'T1110.004',
    techniqueName: 'Brute Force: Credential Stuffing',
    ruleId: 'SOC-AUTH-004',
    ruleName: 'High-Velocity Failed Logins Against dbt Service Account',
    riskScore: 92,
    message: '47 failed login attempts in 90s targeting Snowflake user "dbt" (role TRANSFORM) from 45.155.205.91.',
    snowflake: {
      warehouse: 'COMPUTE_WH',
      database: 'MOVIELENS',
      schema: 'RAW',
      query_type: 'LOGIN',
    },
  },
  {
    category: 'web',
    action: 'sql-injection-probe',
    severity: 'High',
    outcome: 'blocked',
    ip: '103.145.12.78',
    country: 'Singapore',
    city: 'Singapore',
    service: 'netflix-portal-api',
    port: 4000,
    asset: '/api/movies',
    user: 'anonymous',
    role: 'public',
    indicatorType: 'url-payload',
    indicatorValue: "' OR 1=1 UNION SELECT * FROM MOVIELENS.RAW.RAW_LINKS--",
    tacticId: 'TA0001',
    tacticName: 'Initial Access',
    techniqueId: 'T1190',
    techniqueName: 'Exploit Public-Facing Application',
    ruleId: 'SOC-WAF-012',
    ruleName: 'SQL Injection Pattern Detected in Catalog Search Query',
    riskScore: 84,
    message: 'WAF blocked UNION-based SQL injection probe targeting /api/movies?q= parameter.',
    http: {
      method: 'GET',
      path: "/api/movies?q=' OR 1=1--",
      status_code: 403,
    },
  },
  {
    category: 'pipeline',
    action: 'unauthorized-ddl-modification',
    severity: 'High',
    outcome: 'blocked',
    ip: '91.132.147.209',
    country: 'Russia',
    city: 'Moscow',
    service: 'dbt-runner',
    port: 443,
    asset: 'MOVIELENS.DEV.FCT_RATINGS',
    user: 'analytics_dev_02',
    role: 'DEVELOPER',
    indicatorType: 'sql-command',
    indicatorValue: 'ALTER TABLE FCT_RATINGS DROP COLUMN rating_timestamp',
    tacticId: 'TA0040',
    tacticName: 'Impact',
    techniqueId: 'T1485',
    techniqueName: 'Data Destruction',
    ruleId: 'SOC-DBT-007',
    ruleName: 'Unauthorized Schema Tampering on Incremental Fact Table',
    riskScore: 88,
    message: 'Prevented destructive ALTER TABLE on incremental model fct_ratings outside approved CI/CD runner.',
    snowflake: {
      warehouse: 'COMPUTE_WH',
      database: 'MOVIELENS',
      schema: 'DEV',
      query_type: 'DDL_ALTER',
    },
  },
  {
    category: 'network',
    action: 'catalog-api-scraping-spike',
    severity: 'Medium',
    outcome: 'blocked',
    ip: '198.51.100.77',
    country: 'United States',
    city: 'Ashburn',
    service: 'netflix-portal-api',
    port: 4000,
    asset: '/api/movies?limit=100',
    user: 'bot-ua-python',
    role: 'public',
    indicatorType: 'ipv4-addr',
    indicatorValue: '198.51.100.77',
    tacticId: 'TA0009',
    tacticName: 'Collection',
    techniqueId: 'T1119',
    techniqueName: 'Automated Collection',
    ruleId: 'SOC-RATE-003',
    ruleName: 'Automated MovieLens Catalog & IMDb Link Enumeration',
    riskScore: 63,
    message: 'Rate limiter throttled automated scraper issuing 420 req/min on /api/movies and /api/tags.',
    http: {
      method: 'GET',
      path: '/api/movies?page=42&limit=100',
      status_code: 429,
    },
  },
  {
    category: 'pipeline',
    action: 'compute-wh-credit-anomaly',
    severity: 'Medium',
    outcome: 'success',
    ip: '10.24.8.15',
    country: 'India',
    city: 'Bengaluru',
    service: 'snowflake-warehouse',
    port: 443,
    asset: 'COMPUTE_WH',
    user: 'dbt',
    role: 'TRANSFORM',
    indicatorType: 'warehouse-spike',
    indicatorValue: 'COMPUTE_WH 4.2x baseline',
    tacticId: 'TA0040',
    tacticName: 'Impact',
    techniqueId: 'T1496',
    techniqueName: 'Resource Hijacking',
    ruleId: 'SOC-FIN-002',
    ruleName: 'Snowflake Warehouse Full-Scan Spike on Genome Scores',
    riskScore: 58,
    message: 'Unpartitioned join on MOVIELENS.RAW.RAW_GENOME_SCORES (323 MB) elevated COMPUTE_WH execution time to 41s.',
    snowflake: {
      warehouse: 'COMPUTE_WH',
      database: 'MOVIELENS',
      schema: 'DEV',
      query_type: 'SELECT_JOIN',
      bytes_scanned_mb: 318,
    },
  },
  {
    category: 'authentication',
    action: 'mfa-bypass-header-test',
    severity: 'High',
    outcome: 'failure',
    ip: '172.104.24.19',
    country: 'United Kingdom',
    city: 'London',
    service: 'kibana-soc-ui',
    port: 5601,
    asset: '/api/saved_objects/_import',
    user: 'sec_analyst_ext',
    role: 'SOC_READONLY',
    indicatorType: 'http-header',
    indicatorValue: 'X-Forwarded-For: 127.0.0.1',
    tacticId: 'TA0005',
    tacticName: 'Defense Evasion',
    techniqueId: 'T1550',
    techniqueName: 'Use Alternate Authentication Material',
    ruleId: 'SOC-KBN-009',
    ruleName: 'Header Spoofing Attempt Against Kibana Saved Objects API',
    riskScore: 79,
    message: 'Rejected spoofed localhost X-Forwarded-For header on Kibana administrative endpoint.',
    http: {
      method: 'POST',
      path: '/api/saved_objects/_import',
      status_code: 401,
    },
  },
  {
    category: 'pipeline',
    action: 'dbt-compile-and-test-pass',
    severity: 'Low',
    outcome: 'success',
    ip: '10.24.1.10',
    country: 'India',
    city: 'Bengaluru',
    service: 'dbt-runner',
    port: 443,
    asset: 'MOVIELENS.DEV',
    user: 'dbt',
    role: 'TRANSFORM',
    indicatorType: 'job-run',
    indicatorValue: '29/29 nodes compiled',
    tacticId: 'TA0007',
    tacticName: 'Discovery',
    techniqueId: 'T1082',
    techniqueName: 'System Information Discovery',
    ruleId: 'SOC-AUDIT-001',
    ruleName: 'Scheduled dbt Compile & Schema Verification Baseline',
    riskScore: 14,
    message: 'Routine dbt compile finished for target dev: 13 models, 13 tests, 1 snapshot, 1 seed, 1 analysis.',
    snowflake: {
      warehouse: 'COMPUTE_WH',
      database: 'MOVIELENS',
      schema: 'DEV',
      query_type: 'DESCRIBE_TABLE',
      bytes_scanned_mb: 2,
    },
  },
  {
    category: 'web',
    action: 'catalog-health-check',
    severity: 'Low',
    outcome: 'success',
    ip: '127.0.0.1',
    country: 'Localhost',
    city: 'Internal',
    service: 'netflix-portal-api',
    port: 4000,
    asset: '/api/analytics/overview',
    user: 'portal-ui',
    role: 'internal',
    indicatorType: 'service-ping',
    indicatorValue: '200 OK',
    tacticId: 'TA0007',
    tacticName: 'Discovery',
    techniqueId: 'T1046',
    techniqueName: 'Network Service Discovery',
    ruleId: 'SOC-HEALTH-001',
    ruleName: 'Portal Telemetry & MovieLens Health Probe',
    riskScore: 8,
    message: 'Standard API overview query served MovieLens 20M metrics cleanly.',
    http: {
      method: 'GET',
      path: '/api/analytics/overview',
      status_code: 200,
    },
  },
];

function buildInitialEvents(count = 96): SocEvent[] {
  const now = Date.now();
  const statuses: SocStatus[] = ['Open', 'Investigating', 'Contained', 'Resolved'];
  const events: SocEvent[] = [];

  for (let i = 0; i < count; i += 1) {
    const tpl = SCENARIO_TEMPLATES[i % SCENARIO_TEMPLATES.length];
    // Spread events over last 24 hours
    const minutesAgo = Math.floor((i / count) * 24 * 60) + (i % 7);
    const ts = new Date(now - minutesAgo * 60_000).toISOString();
    const status: SocStatus =
      tpl.severity === 'Low'
        ? 'Resolved'
        : tpl.severity === 'Critical' && i < 12
          ? 'Open'
          : statuses[i % statuses.length];

    events.push({
      id: `soc-${String(1000 + i)}`,
      '@timestamp': ts,
      event: {
        category: tpl.category,
        action: tpl.action,
        severity: SEVERITY_NUM[tpl.severity],
        severity_label: tpl.severity,
        outcome: tpl.outcome,
      },
      source: {
        ip: tpl.ip,
        port: 40000 + ((i * 137) % 20000),
        geo: {
          country_name: tpl.country,
          city_name: tpl.city,
        },
      },
      destination: {
        service: tpl.service,
        port: tpl.port,
        asset: tpl.asset,
      },
      user: {
        name: tpl.user,
        role: tpl.role,
      },
      threat: {
        indicator: {
          type: tpl.indicatorType,
          value: tpl.indicatorValue,
        },
        tactic: {
          id: tpl.tacticId,
          name: tpl.tacticName,
        },
        technique: {
          id: tpl.techniqueId,
          name: tpl.techniqueName,
        },
      },
      rule: {
        id: tpl.ruleId,
        name: tpl.ruleName,
      },
      snowflake: tpl.snowflake,
      http: tpl.http,
      risk_score: Math.min(100, Math.max(1, tpl.riskScore + ((i % 5) - 2))),
      status,
      message: tpl.message,
    });
  }

  return events.sort((a, b) => b['@timestamp'].localeCompare(a['@timestamp']));
}

class ElasticSocService {
  private esClient: Client;
  private localEvents: SocEvent[] = buildInitialEvents(96);

  constructor() {
    this.esClient = new Client({
      node: ELASTICSEARCH_URL,
      requestTimeout: 2500,
      maxRetries: 0,
    });
  }

  async getStatus(): Promise<SocStatusResponse> {
    let esReachable = false;
    let clusterName: string | null = null;
    let clusterStatus: string | null = null;
    let version: string | null = null;
    let indexedDocs = 0;

    try {
      const health = await this.esClient.cluster.health({}, { requestTimeout: 1500 });
      const info = await this.esClient.info({}, { requestTimeout: 1500 });
      esReachable = true;
      clusterName = health.cluster_name ?? null;
      clusterStatus = health.status ?? null;
      version = info.version?.number ?? null;

      try {
        const countRes = await this.esClient.count({ index: `${SOC_INDEX_PREFIX}-*` }, { requestTimeout: 1500 });
        indexedDocs = countRes.count ?? 0;
      } catch {
        indexedDocs = 0;
      }
    } catch {
      esReachable = false;
    }

    let kibanaReachable = false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`${KIBANA_URL}/api/status`, { signal: controller.signal });
      clearTimeout(timer);
      kibanaReachable = res.ok;
    } catch {
      kibanaReachable = false;
    }

    return {
      mode: esReachable && indexedDocs > 0 ? 'elasticsearch' : 'local-fallback',
      elasticsearch: {
        url: ELASTICSEARCH_URL,
        reachable: esReachable,
        clusterName,
        status: clusterStatus,
        version,
        indexedDocs,
        indexPattern: `${SOC_INDEX_PREFIX}-*`,
      },
      kibana: {
        url: KIBANA_URL,
        reachable: kibanaReachable,
        dashboardId: KIBANA_DASHBOARD_ID,
        dashboardEmbedUrl: `${KIBANA_URL}/app/dashboards#/view/${KIBANA_DASHBOARD_ID}?embed=true&_g=(time:(from:now-24h,to:now))`,
        dashboardDirectUrl: `${KIBANA_URL}/app/dashboards#/view/${KIBANA_DASHBOARD_ID}`,
      },
    };
  }

  buildSearchDsl(params: {
    q?: string;
    severity?: string;
    category?: string;
    tactic?: string;
    status?: string;
    hours?: number;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 25));
    const from = (page - 1) * limit;

    const filter: Array<Record<string, unknown>> = [];
    if (params.hours && params.hours > 0) {
      filter.push({
        range: {
          '@timestamp': {
            gte: `now-${params.hours}h`,
            lte: 'now',
          },
        },
      });
    }
    if (params.severity && params.severity !== 'All') {
      filter.push({ term: { 'event.severity_label': params.severity } });
    }
    if (params.category && params.category !== 'All') {
      filter.push({ term: { 'event.category': params.category } });
    }
    if (params.tactic && params.tactic !== 'All') {
      filter.push({ term: { 'threat.tactic.name': params.tactic } });
    }
    if (params.status && params.status !== 'All') {
      filter.push({ term: { status: params.status } });
    }

    const must: Array<Record<string, unknown>> = [];
    if (params.q && params.q.trim()) {
      must.push({
        query_string: {
          query: params.q.trim(),
          fields: ['message', 'source.ip', 'user.name', 'rule.name', 'destination.asset', 'threat.tactic.name'],
          default_operator: 'AND',
        },
      });
    }

    return {
      from,
      size: limit,
      sort: [{ '@timestamp': { order: 'desc' } }],
      query: {
        bool: {
          must: must.length > 0 ? must : [{ match_all: {} }],
          filter,
        },
      },
      aggs: {
        by_severity: { terms: { field: 'event.severity_label', size: 10 } },
        by_tactic: { terms: { field: 'threat.tactic.name', size: 10 } },
        by_category: { terms: { field: 'event.category', size: 10 } },
        top_source_ips: { terms: { field: 'source.ip', size: 8 } },
        top_assets: { terms: { field: 'destination.asset', size: 8 } },
        avg_risk_score: { avg: { field: 'risk_score' } },
        events_over_time: {
          date_histogram: {
            field: '@timestamp',
            fixed_interval: '2h',
            min_doc_count: 0,
          },
        },
      },
    };
  }

  async queryEvents(params: {
    q?: string;
    severity?: string;
    category?: string;
    tactic?: string;
    status?: string;
    hours?: number;
    page?: number;
    limit?: number;
  }) {
    const dsl = this.buildSearchDsl(params);
    const statusInfo = await this.getStatus();

    if (statusInfo.mode === 'elasticsearch') {
      try {
        const res = await this.esClient.search<SocEvent>({
          index: `${SOC_INDEX_PREFIX}-*`,
          ...dsl,
        } as Parameters<Client['search']>[0]);

        const totalObj = res.hits.total;
        const total = typeof totalObj === 'number' ? totalObj : (totalObj?.value ?? 0);
        const events = res.hits.hits.map((hit) => ({
          ...(hit._source as SocEvent),
          id: hit._id ?? (hit._source as SocEvent).id,
        }));

        const aggs = res.aggregations as Record<string, { buckets?: Array<{ key: string | number; key_as_string?: string; doc_count: number }>; value?: number }> | undefined;

        return {
          mode: 'elasticsearch' as const,
          events,
          total,
          page: Math.max(1, params.page ?? 1),
          limit: Math.min(100, Math.max(1, params.limit ?? 25)),
          executedQueryDsl: dsl,
          aggregations: {
            bySeverity: (aggs?.by_severity?.buckets ?? []).map((b) => ({ key: String(b.key), count: b.doc_count })),
            byTactic: (aggs?.by_tactic?.buckets ?? []).map((b) => ({ key: String(b.key), count: b.doc_count })),
            byCategory: (aggs?.by_category?.buckets ?? []).map((b) => ({ key: String(b.key), count: b.doc_count })),
            topSourceIps: (aggs?.top_source_ips?.buckets ?? []).map((b) => ({ key: String(b.key), count: b.doc_count })),
            topAssets: (aggs?.top_assets?.buckets ?? []).map((b) => ({ key: String(b.key), count: b.doc_count })),
            avgRiskScore: Number((aggs?.avg_risk_score?.value ?? 0).toFixed(1)),
            timeline: (aggs?.events_over_time?.buckets ?? []).map((b) => ({
              timestamp: b.key_as_string ?? String(b.key),
              count: b.doc_count,
            })),
          },
        };
      } catch {
        // Fall through to local ECS engine
      }
    }

    // Local ECS query engine matching the exact ES filters & aggregations
    const cutoffMs = params.hours && params.hours > 0 ? Date.now() - params.hours * 3600_000 : 0;
    const q = (params.q ?? '').trim().toLowerCase();

    const filtered = this.localEvents.filter((ev) => {
      if (cutoffMs > 0 && new Date(ev['@timestamp']).getTime() < cutoffMs) return false;
      if (params.severity && params.severity !== 'All' && ev.event.severity_label !== params.severity) return false;
      if (params.category && params.category !== 'All' && ev.event.category !== params.category) return false;
      if (params.tactic && params.tactic !== 'All' && ev.threat.tactic.name !== params.tactic) return false;
      if (params.status && params.status !== 'All' && ev.status !== params.status) return false;

      if (q) {
        const hay = [
          ev.message,
          ev.source.ip,
          ev.user.name,
          ev.rule.name,
          ev.destination.asset,
          ev.threat.tactic.name,
          ev.threat.technique.id,
          ev.event.action,
        ]
          .join(' ')
          .toLowerCase();
        // Support simple space-separated terms or key:value KQL style
        const tokens = q.split(/\s+/).filter(Boolean);
        for (const token of tokens) {
          const cleanToken = token.includes(':') ? token.split(':').slice(1).join(':') : token;
          if (cleanToken && !hay.includes(cleanToken.replace(/["']/g, ''))) {
            return false;
          }
        }
      }
      return true;
    });

    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 25));
    const offset = (page - 1) * limit;

    return {
      mode: 'local-fallback' as const,
      events: filtered.slice(offset, offset + limit),
      total: filtered.length,
      page,
      limit,
      executedQueryDsl: dsl,
      aggregations: this.computeLocalAggregations(filtered),
    };
  }

  private computeLocalAggregations(events: SocEvent[]) {
    const countBy = (getter: (e: SocEvent) => string) => {
      const map = new Map<string, number>();
      for (const e of events) {
        const key = getter(e);
        map.set(key, (map.get(key) ?? 0) + 1);
      }
      return Array.from(map.entries())
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count);
    };

    const avgRiskScore =
      events.length > 0
        ? Number((events.reduce((acc, e) => acc + e.risk_score, 0) / events.length).toFixed(1))
        : 0;

    // Group into 2-hour buckets across the last 24 hours
    const now = Date.now();
    const bucketMap = new Map<string, number>();
    for (let h = 22; h >= 0; h -= 2) {
      const slot = new Date(Math.floor((now - h * 3600_000) / (2 * 3600_000)) * (2 * 3600_000)).toISOString();
      bucketMap.set(slot, 0);
    }
    for (const e of events) {
      const ts = new Date(e['@timestamp']).getTime();
      const slot = new Date(Math.floor(ts / (2 * 3600_000)) * (2 * 3600_000)).toISOString();
      if (bucketMap.has(slot)) {
        bucketMap.set(slot, (bucketMap.get(slot) ?? 0) + 1);
      }
    }

    return {
      bySeverity: countBy((e) => e.event.severity_label),
      byTactic: countBy((e) => e.threat.tactic.name),
      byCategory: countBy((e) => e.event.category),
      topSourceIps: countBy((e) => e.source.ip).slice(0, 8),
      topAssets: countBy((e) => e.destination.asset).slice(0, 8),
      avgRiskScore,
      timeline: Array.from(bucketMap.entries()).map(([timestamp, count]) => ({ timestamp, count })),
    };
  }

  async seedElasticsearch(): Promise<{ indexed: number; index: string; message: string }> {
    const exists = await this.esClient.indices.exists({ index: SOC_WRITE_INDEX });
    if (!exists) {
      await this.esClient.indices.create({
        index: SOC_WRITE_INDEX,
        mappings: {
          properties: {
            '@timestamp': { type: 'date' },
            risk_score: { type: 'integer' },
            status: { type: 'keyword' },
            message: { type: 'text' },
            event: {
              properties: {
                category: { type: 'keyword' },
                action: { type: 'keyword' },
                severity: { type: 'integer' },
                severity_label: { type: 'keyword' },
                outcome: { type: 'keyword' },
              },
            },
            source: {
              properties: {
                ip: { type: 'ip' },
                port: { type: 'integer' },
                geo: {
                  properties: {
                    country_name: { type: 'keyword' },
                    city_name: { type: 'keyword' },
                  },
                },
              },
            },
            destination: {
              properties: {
                service: { type: 'keyword' },
                port: { type: 'integer' },
                asset: { type: 'keyword' },
              },
            },
            user: {
              properties: {
                name: { type: 'keyword' },
                role: { type: 'keyword' },
              },
            },
            threat: {
              properties: {
                tactic: {
                  properties: {
                    id: { type: 'keyword' },
                    name: { type: 'keyword' },
                  },
                },
                technique: {
                  properties: {
                    id: { type: 'keyword' },
                    name: { type: 'keyword' },
                  },
                },
              },
            },
            rule: {
              properties: {
                id: { type: 'keyword' },
                name: { type: 'keyword' },
              },
            },
            snowflake: {
              properties: {
                warehouse: { type: 'keyword' },
                database: { type: 'keyword' },
                schema: { type: 'keyword' },
                query_type: { type: 'keyword' },
                bytes_scanned_mb: { type: 'integer' },
              },
            },
            http: {
              properties: {
                method: { type: 'keyword' },
                path: { type: 'keyword' },
                status_code: { type: 'integer' },
              },
            },
          },
        },
      });
    }

    const operations = this.localEvents.flatMap((doc) => [{ index: { _index: SOC_WRITE_INDEX, _id: doc.id } }, doc]);
    const bulkRes = await this.esClient.bulk({ refresh: true, operations });

    if (bulkRes.errors) {
      throw new Error('Elasticsearch bulk indexing encountered partial errors.');
    }

    return {
      indexed: this.localEvents.length,
      index: SOC_WRITE_INDEX,
      message: `Indexed ${this.localEvents.length} ECS SOC events into ${SOC_WRITE_INDEX}.`,
    };
  }

  async importKibanaDashboard(): Promise<{ success: boolean; details: unknown }> {
    if (!fs.existsSync(KIBANA_NDJSON_PATH)) {
      throw new Error(`Dashboard NDJSON not found at ${KIBANA_NDJSON_PATH}`);
    }
    const content = fs.readFileSync(KIBANA_NDJSON_PATH);
    const formData = new FormData();
    formData.append('file', new Blob([content], { type: 'application/x-ndjson' }), 'kibana-soc-dashboard.ndjson');

    const res = await fetch(`${KIBANA_URL}/api/saved_objects/_import?overwrite=true`, {
      method: 'POST',
      headers: {
        'kbn-xsrf': 'true',
      },
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(`Kibana import failed (${res.status}): ${JSON.stringify(data)}`);
    }
    return { success: true, details: data };
  }

  async updateEventStatus(id: string, status: SocStatus): Promise<SocEvent | null> {
    const found = this.localEvents.find((e) => e.id === id);
    if (found) {
      found.status = status;
    }

    try {
      const statusInfo = await this.getStatus();
      if (statusInfo.elasticsearch.reachable) {
        await this.esClient.update({
          index: SOC_WRITE_INDEX,
          id,
          refresh: true,
          doc: { status },
        });
      }
    } catch {
      // Local store updated even if ES doc wasn't seeded yet
    }

    return found ?? null;
  }

  async simulateAttack(scenarioType: 'brute-force' | 'data-exfiltration' | 'sql-injection' | 'dbt-tampering'): Promise<SocEvent> {
    const idxMap: Record<string, number> = {
      'data-exfiltration': 0,
      'brute-force': 1,
      'sql-injection': 2,
      'dbt-tampering': 3,
    };
    const tpl = SCENARIO_TEMPLATES[idxMap[scenarioType] ?? 0];
    const newEvent: SocEvent = {
      id: `soc-live-${crypto.randomUUID().slice(0, 8)}`,
      '@timestamp': new Date().toISOString(),
      event: {
        category: tpl.category,
        action: tpl.action,
        severity: SEVERITY_NUM[tpl.severity],
        severity_label: tpl.severity,
        outcome: tpl.outcome,
      },
      source: {
        ip: tpl.ip,
        port: 51000 + Math.floor(Math.random() * 10000),
        geo: {
          country_name: tpl.country,
          city_name: tpl.city,
        },
      },
      destination: {
        service: tpl.service,
        port: tpl.port,
        asset: tpl.asset,
      },
      user: {
        name: tpl.user,
        role: tpl.role,
      },
      threat: {
        indicator: {
          type: tpl.indicatorType,
          value: tpl.indicatorValue,
        },
        tactic: {
          id: tpl.tacticId,
          name: tpl.tacticName,
        },
        technique: {
          id: tpl.techniqueId,
          name: tpl.techniqueName,
        },
      },
      rule: {
        id: tpl.ruleId,
        name: tpl.ruleName,
      },
      snowflake: tpl.snowflake,
      http: tpl.http,
      risk_score: tpl.riskScore,
      status: 'Open',
      message: `[LIVE SIMULATION] ${tpl.message}`,
    };

    this.localEvents.unshift(newEvent);

    try {
      const statusInfo = await this.getStatus();
      if (statusInfo.elasticsearch.reachable) {
        await this.esClient.index({
          index: SOC_WRITE_INDEX,
          id: newEvent.id,
          refresh: true,
          document: newEvent,
        });
      }
    } catch {
      // Stored in local telemetry engine when ES is offline
    }

    return newEvent;
  }

  async runRawQuery(dsl: Record<string, unknown>) {
    const statusInfo = await this.getStatus();
    if (statusInfo.mode === 'elasticsearch') {
      const res = await this.esClient.search({
        index: `${SOC_INDEX_PREFIX}-*`,
        ...dsl,
      } as Parameters<Client['search']>[0]);
      return {
        mode: 'elasticsearch' as const,
        tookMs: res.took,
        total: typeof res.hits.total === 'number' ? res.hits.total : (res.hits.total?.value ?? 0),
        hits: res.hits.hits.map((h) => h._source),
        aggregations: res.aggregations ?? null,
      };
    }

    // Basic local evaluator for Query Lab when ES is offline
    const size = typeof dsl.size === 'number' ? Math.min(50, Math.max(1, dsl.size)) : 10;
    const rawStr = JSON.stringify(dsl).toLowerCase();
    let matched = this.localEvents;

    if (rawStr.includes('critical')) {
      matched = matched.filter((e) => e.event.severity_label === 'Critical');
    } else if (rawStr.includes('exfiltration')) {
      matched = matched.filter((e) => e.threat.tactic.name === 'Exfiltration');
    } else if (rawStr.includes('snowflake') || rawStr.includes('database')) {
      matched = matched.filter((e) => e.event.category === 'database');
    }

    return {
      mode: 'local-fallback' as const,
      tookMs: 3,
      total: matched.length,
      hits: matched.slice(0, size),
      aggregations: this.computeLocalAggregations(matched),
    };
  }
}

export const elasticSocService = new ElasticSocService();
