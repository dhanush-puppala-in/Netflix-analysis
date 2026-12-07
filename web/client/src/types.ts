export interface MovieRecord {
  movieId: number;
  title: string;
  cleanTitle: string;
  releaseYear: number | null;
  genres: string[];
  imdbId: string | null;
  tmdbId: string | null;
  seedReleaseDate: string | null;
  sampleRatingCount: number;
  sampleAvgRating: number | null;
  sampleTags: string[];
}

export interface MovieOverviewStats {
  datasetTotals: {
    moviesCount: number;
    genomeTagsCount: number;
    linksCount: number;
    readmeRatingsTotal: number;
    readmeUsersTotal: number;
    readmeTagsTotal: number;
    sampledRatingsCount: number;
    sampledTagsCount: number;
  };
  genreDistribution: Array<{ genre: string; count: number }>;
  decadeDistribution: Array<{ decade: string; count: number }>;
  ratingBucketDistribution: Array<{ rating: string; count: number }>;
  topRatedSample: MovieRecord[];
  topTags: Array<{ tagId: number; tag: string }>;
}

export interface DbtNodeSummary {
  id: string;
  name: string;
  resourceType: 'source' | 'model' | 'seed' | 'snapshot' | 'test' | 'analysis' | 'macro';
  layer: 'raw' | 'staging' | 'dim' | 'fct' | 'supp' | 'governance';
  materialization: string;
  filePath: string;
  sqlPreview: string;
  dependsOn: string[];
  referencedBy: string[];
}

export interface ProjectDiagnostic {
  id: string;
  severity: 'warning' | 'error' | 'info';
  title: string;
  filePath: string;
  description: string;
  recommendation: string;
}

export interface ProjectAnalysisReport {
  projectName: string;
  dbtVersionLog: string;
  warehouseTarget: {
    adapter: string;
    database: string;
    warehouse: string;
    role: string;
    defaultSchema: string;
  };
  compileSummary: {
    models: number;
    tests: number;
    snapshots: number;
    seeds: number;
    analyses: number;
    lastCompiledAt: string | null;
  };
  nodes: DbtNodeSummary[];
  edges: Array<{ from: string; to: string }>;
  diagnostics: ProjectDiagnostic[];
}

export type SocSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type SocStatus = 'Open' | 'Investigating' | 'Contained' | 'Resolved';

export interface SocEvent {
  id: string;
  '@timestamp': string;
  event: {
    category: 'authentication' | 'database' | 'network' | 'web' | 'pipeline';
    action: string;
    severity: number;
    severity_label: SocSeverity;
    outcome: 'success' | 'failure' | 'blocked';
  };
  source: {
    ip: string;
    port: number;
    geo: {
      country_name: string;
      city_name: string;
    };
  };
  destination: {
    service: string;
    port: number;
    asset: string;
  };
  user: {
    name: string;
    role: string;
  };
  threat: {
    indicator: {
      type: string;
      value: string;
    };
    tactic: {
      id: string;
      name: string;
    };
    technique: {
      id: string;
      name: string;
    };
  };
  rule: {
    id: string;
    name: string;
  };
  snowflake?: {
    warehouse: string;
    database: string;
    schema: string;
    query_type: string;
    bytes_scanned_mb?: number;
  };
  http?: {
    method: string;
    path: string;
    status_code: number;
  };
  risk_score: number;
  status: SocStatus;
  message: string;
}

export interface SocStatusResponse {
  mode: 'elasticsearch' | 'local-fallback';
  elasticsearch: {
    url: string;
    reachable: boolean;
    clusterName: string | null;
    status: string | null;
    version: string | null;
    indexedDocs: number;
    indexPattern: string;
  };
  kibana: {
    url: string;
    reachable: boolean;
    dashboardId: string;
    dashboardEmbedUrl: string;
    dashboardDirectUrl: string;
  };
}

export interface SocEventsResponse {
  mode: 'elasticsearch' | 'local-fallback';
  events: SocEvent[];
  total: number;
  page: number;
  limit: number;
  executedQueryDsl: Record<string, unknown>;
  aggregations: {
    bySeverity: Array<{ key: string; count: number }>;
    byTactic: Array<{ key: string; count: number }>;
    byCategory: Array<{ key: string; count: number }>;
    topSourceIps: Array<{ key: string; count: number }>;
    topAssets: Array<{ key: string; count: number }>;
    avgRiskScore: number;
    timeline: Array<{ timestamp: string; count: number }>;
  };
}
