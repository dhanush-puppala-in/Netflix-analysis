import type {
  MovieOverviewStats,
  MovieRecord,
  ProjectAnalysisReport,
  SocEvent,
  SocEventsResponse,
  SocStatus,
  SocStatusResponse,
} from '../types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((payload as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return payload as T;
}

export const api = {
  getOverview: () => request<MovieOverviewStats>('/api/analytics/overview'),
  getGenres: () => request<{ genres: string[] }>('/api/genres'),
  getMovies: (params: Record<string, string | number | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    }
    return request<{
      items: MovieRecord[];
      pagination: { total: number; page: number; limit: number; totalPages: number };
    }>(`/api/movies?${sp.toString()}`);
  },
  getProjectAnalysis: () => request<ProjectAnalysisReport>('/api/project/analysis'),

  getSocStatus: () => request<SocStatusResponse>('/api/soc/status'),
  getSocEvents: (params: Record<string, string | number | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    }
    return request<SocEventsResponse>(`/api/soc/events?${sp.toString()}`);
  },
  updateSocStatus: (id: string, status: SocStatus) =>
    request<SocEvent>(`/api/soc/events/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  simulateAttack: (scenario: 'brute-force' | 'data-exfiltration' | 'sql-injection' | 'dbt-tampering') =>
    request<SocEvent>('/api/soc/simulate', {
      method: 'POST',
      body: JSON.stringify({ scenario }),
    }),
  seedElasticsearch: () =>
    request<{ indexed: number; index: string; message: string }>('/api/soc/seed', { method: 'POST' }),
  importKibanaDashboard: () =>
    request<{ success: boolean; details: unknown }>('/api/soc/kibana/import', { method: 'POST' }),
  runSocQuery: (dsl: Record<string, unknown>) =>
    request<{
      mode: 'elasticsearch' | 'local-fallback';
      tookMs: number;
      total: number;
      hits: SocEvent[];
      aggregations: unknown;
    }>('/api/soc/query', {
      method: 'POST',
      body: JSON.stringify({ dsl }),
    }),
};
