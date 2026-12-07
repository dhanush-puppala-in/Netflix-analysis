import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DbtNodeSummary, ProjectAnalysisReport, ProjectDiagnostic } from '../types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const NESTED_DBT = path.join(REPO_ROOT, 'dbt', 'netflix');
const DBT_ROOT = fs.existsSync(path.join(NESTED_DBT, 'dbt_project.yml')) ? NESTED_DBT : REPO_ROOT;
const DBT_REL_PREFIX = DBT_ROOT === NESTED_DBT ? 'dbt/netflix/' : '';

interface GraphSummaryNode {
  name: string;
  type: string;
  succ?: number[];
}

function safeRead(filePath: string): string {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function detectLayer(filePath: string, resourceType: DbtNodeSummary['resourceType']): DbtNodeSummary['layer'] {
  if (resourceType === 'source') return 'raw';
  if (filePath.includes('/staging/') || filePath.includes('\\staging\\')) return 'staging';
  if (filePath.includes('/dim/') || filePath.includes('\\dim\\')) return 'dim';
  if (filePath.includes('/fct/') || filePath.includes('\\fct\\')) return 'fct';
  if (filePath.includes('/supp/') || filePath.includes('\\supp\\')) return 'supp';
  return 'governance';
}

function detectMaterialization(sql: string, layer: DbtNodeSummary['layer'], resourceType: DbtNodeSummary['resourceType']): string {
  if (resourceType === 'source') return 'snowflake_source';
  if (resourceType === 'seed') return 'seed_table';
  if (resourceType === 'snapshot') return 'snapshot_scd2';
  if (resourceType === 'test') return 'audit_test';
  if (resourceType === 'analysis') return 'adhoc_analysis';
  if (resourceType === 'macro') return 'jinja_macro';

  const configMatch = sql.match(/materialized\s*=\s*['"]([^'"]+)['"]/i);
  if (configMatch) return configMatch[1];
  if (layer === 'dim' || layer === 'fct') return 'table (dbt_project.yml)';
  return 'view (default)';
}

export function analyzeDbtProject(): ProjectAnalysisReport {
  const graphPath = path.join(DBT_ROOT, 'target', 'graph_summary.json');
  const runResultsPath = path.join(DBT_ROOT, 'target', 'run_results.json');

  const graphRaw = safeRead(graphPath);
  const graphJson = graphRaw ? (JSON.parse(graphRaw) as { linked?: Record<string, GraphSummaryNode> }) : {};
  const linked = graphJson.linked ?? {};

  const runResultsRaw = safeRead(runResultsPath);
  const runResultsJson = runResultsRaw
    ? (JSON.parse(runResultsRaw) as { metadata?: { generated_at?: string; dbt_version?: string } })
    : {};

  const modelFileLookup: Record<string, string> = {
    'source.netflix.netflix.r_movies': 'dbt/netflix/models/staging/source.yml',
    'source.netflix.netflix.r_ratings': 'dbt/netflix/models/staging/source.yml',
    'source.netflix.netflix.r_tags': 'dbt/netflix/models/staging/source.yml',
    'source.netflix.netflix.r_genome_tags': 'dbt/netflix/models/staging/source.yml',
    'source.netflix.netflix.r_genome_scores': 'dbt/netflix/models/staging/source.yml',
    'source.netflix.netflix.r_links': 'dbt/netflix/models/staging/source.yml',
    'model.netflix.src_movies': 'dbt/netflix/models/staging/src_movies.sql',
    'model.netflix.src_ratings': 'dbt/netflix/models/staging/src_ratings.sql',
    'model.netflix.src_tags': 'dbt/netflix/models/staging/src_tags.sql',
    'model.netflix.src_links': 'dbt/netflix/models/staging/src_links.sql',
    'model.netflix.src_genome_score': 'dbt/netflix/models/staging/src_genome_score.sql',
    'model.netflix.src_genome_tags': 'dbt/netflix/models/staging/src_genome_tags.sql',
    'model.netflix.dim_movies': 'dbt/netflix/models/dim/dim_movies.sql',
    'model.netflix.dim_movies_with_tags': 'dbt/netflix/models/dim/dim_movies_with_tags.sql',
    'model.netflix.dim_users': 'dbt/netflix/models/dim/dim_users.sql',
    'model.netflix.dim_genome_tags': 'dbt/netflix/models/dim/dim_genome_tags.sql',
    'model.netflix.fct_ratings': 'dbt/netflix/models/fct/fct_ratings.sql',
    'model.netflix.fct_genome_score': 'dbt/netflix/models/fct/fct_genome_score.sql',
    'model.netflix.supp_movie_release': 'dbt/netflix/models/supp/supp_movie_release.sql',
    'seed.netflix.seed_movie_release_date': 'dbt/netflix/seeds/seed_movie_release_date.csv',
    'snapshot.netflix.snap_tags': 'dbt/netflix/snapshots/snap_tag.sql',
    'test.netflix.relevence_score_test': 'dbt/netflix/tests/relevence_score_test.sql',
  };

  const nodesMap = new Map<string, DbtNodeSummary>();
  const edges: Array<{ from: string; to: string }> = [];

  for (const [, rawNode] of Object.entries(linked)) {
    const resourceType = (
      rawNode.type === 'source' ||
      rawNode.type === 'model' ||
      rawNode.type === 'seed' ||
      rawNode.type === 'snapshot' ||
      rawNode.type === 'test'
        ? rawNode.type
        : 'model'
    ) as DbtNodeSummary['resourceType'];

    const relPath = modelFileLookup[rawNode.name] ?? 'dbt/netflix/models/schema.yml';
    const localRelPath = relPath.replace(/^dbt\/netflix\//, '');
    const absPath = path.join(DBT_ROOT, localRelPath);
    const content = safeRead(absPath);
    const layer = detectLayer(relPath, resourceType);
    const shortName = rawNode.name.split('.').slice(-1)[0];

    nodesMap.set(rawNode.name, {
      id: rawNode.name,
      name: shortName,
      resourceType,
      layer,
      materialization: detectMaterialization(content, layer, resourceType),
      filePath: `${DBT_REL_PREFIX}${localRelPath}`,
      sqlPreview: content.slice(0, 1200),
      dependsOn: [],
      referencedBy: [],
    });
  }

  for (const [, rawNode] of Object.entries(linked)) {
    const fromNode = nodesMap.get(rawNode.name);
    if (!fromNode || !rawNode.succ) continue;
    for (const succKey of rawNode.succ) {
      const targetRaw = linked[String(succKey)];
      if (!targetRaw) continue;
      const toNode = nodesMap.get(targetRaw.name);
      if (!toNode) continue;
      edges.push({ from: fromNode.id, to: toNode.id });
      if (!fromNode.referencedBy.includes(toNode.id)) fromNode.referencedBy.push(toNode.id);
      if (!toNode.dependsOn.includes(fromNode.id)) toNode.dependsOn.push(fromNode.id);
    }
  }

  // Add analysis and macro explicitly since graph_summary excludes standalone macros/analyses
  const analysisContent = safeRead(path.join(DBT_ROOT, 'analyses', 'movie_analysis.sql'));
  nodesMap.set('analysis.netflix.movie_analysis', {
    id: 'analysis.netflix.movie_analysis',
    name: 'movie_analysis',
    resourceType: 'analysis',
    layer: 'governance',
    materialization: 'adhoc_analysis',
    filePath: 'dbt/netflix/analyses/movie_analysis.sql',
    sqlPreview: analysisContent,
    dependsOn: ['model.netflix.fct_ratings', 'model.netflix.dim_movies'],
    referencedBy: [],
  });

  const macroContent = safeRead(path.join(DBT_ROOT, 'macros', 'no_nulls_in_columns.sql'));
  nodesMap.set('macro.netflix.no_nulls_in_columns', {
    id: 'macro.netflix.no_nulls_in_columns',
    name: 'no_nulls_in_columns',
    resourceType: 'macro',
    layer: 'governance',
    materialization: 'jinja_macro',
    filePath: 'dbt/netflix/macros/no_nulls_in_columns.sql',
    sqlPreview: macroContent,
    dependsOn: [],
    referencedBy: ['test.netflix.relevence_score_test'],
  });

  // Dynamic code audit diagnostics from inspecting real project files
  const diagnostics: ProjectDiagnostic[] = [];
  const srcLinksSql = safeRead(path.join(DBT_ROOT, 'models', 'staging', 'src_links.sql'));
  if (srcLinksSql.includes('imbd_id') || /tmdb_id,\s*[\r\n]+\s*FROM/i.test(srcLinksSql)) {
    diagnostics.push({
      id: 'diag-src-links-syntax',
      severity: 'error',
      title: 'Trailing comma & column typo in src_links.sql',
      filePath: 'dbt/netflix/models/staging/src_links.sql',
      description: 'Model aliases `imdbId AS imbd_id` (typo) and ends SELECT list with trailing comma before `FROM raw_links`, causing Snowflake SQL syntax failure.',
      recommendation: 'Rename `imbd_id` to `imdb_id`, remove trailing comma on `tmdb_id`, and switch `MOVIELENS.RAW.RAW_LINKS` to `{{ source("netflix", "r_links") }}`.',
    });
  }

  const schemaYml = safeRead(path.join(DBT_ROOT, 'models', 'schema.yml'));
  const dimMoviesSql = safeRead(path.join(DBT_ROOT, 'models', 'dim', 'dim_movies.sql'));
  if (schemaYml.includes('genre_array') && dimMoviesSql.includes('genres_array')) {
    diagnostics.push({
      id: 'diag-genre-array-mismatch',
      severity: 'warning',
      title: 'Schema documentation column mismatch (genre_array vs genres_array)',
      filePath: 'dbt/netflix/models/schema.yml',
      description: '`schema.yml` documents `genre_array` on `dim_movies`, whereas `dim_movies.sql` selects `SPLIT(genres, "|") AS genres_array`.',
      recommendation: 'Align column name to `genres_array` in `schema.yml` so dbt docs and column tests match physical Snowflake schema.',
    });
  }

  const hardcodedStaging = ['src_ratings.sql', 'src_tags.sql', 'src_links.sql', 'src_genome_tags.sql'].filter((f) =>
    safeRead(path.join(DBT_ROOT, 'models', 'staging', f)).includes('MOVIELENS.RAW.'),
  );
  if (hardcodedStaging.length > 0) {
    diagnostics.push({
      id: 'diag-hardcoded-sources',
      severity: 'warning',
      title: `${hardcodedStaging.length} staging models bypass dbt source() lineage`,
      filePath: `dbt/netflix/models/staging/${hardcodedStaging.join(', ')}`,
      description: 'Staging models query `MOVIELENS.RAW.*` directly instead of `{{ source("netflix", ...) }}`, leaving 4 raw source nodes disconnected in `graph_summary.json`.',
      recommendation: 'Replace hardcoded table identifiers with `{{ source("netflix", "r_*") }}` to restore full end-to-end DAG lineage and source freshness checks.',
    });
  }

  const snapTagSql = safeRead(path.join(DBT_ROOT, 'snapshots', 'snap_tag.sql'));
  if (snapTagSql.includes('snapshorts') || snapTagSql.includes('LIMIT 100')) {
    diagnostics.push({
      id: 'diag-snapshot-config',
      severity: 'info',
      title: 'Snapshot target schema typo & dev LIMIT 100 guard',
      filePath: 'dbt/netflix/snapshots/snap_tag.sql',
      description: '`snap_tags` writes to `target_schema="snapshorts"` and restricts input via `LIMIT 100`.',
      recommendation: 'Fix `snapshorts` -> `snapshots` and gate `LIMIT 100` behind `target.name == "dev"` before production runs.',
    });
  }

  const rootPkgYml = safeRead(path.join(REPO_ROOT, 'package.yml'));
  if (rootPkgYml.trim().length === 0) {
    diagnostics.push({
      id: 'diag-empty-root-pkg',
      severity: 'info',
      title: 'Empty root package.yml alongside dbt/netflix/packages.yml',
      filePath: 'package.yml',
      description: 'Root `package.yml` is 0 bytes while active dbt package config resides at `dbt/netflix/packages.yml` (`dbt-labs/dbt_utils` v1.1.1).',
      recommendation: 'Remove unused root `package.yml` to avoid confusion for contributors.',
    });
  }

  const nodes = Array.from(nodesMap.values());
  const modelsCount = nodes.filter((n) => n.resourceType === 'model').length;
  const testsCount = nodes.filter((n) => n.resourceType === 'test').length;

  return {
    projectName: 'netflix (MovieLens 20M)',
    dbtVersionLog: runResultsJson.metadata?.dbt_version ?? '1.12.3 / 2.0.0-preview',
    warehouseTarget: {
      adapter: 'Snowflake',
      database: 'MOVIELENS',
      warehouse: 'COMPUTE_WH',
      role: 'TRANSFORM',
      defaultSchema: 'RAW / DEV',
    },
    compileSummary: {
      models: modelsCount,
      tests: testsCount,
      snapshots: nodes.filter((n) => n.resourceType === 'snapshot').length,
      seeds: nodes.filter((n) => n.resourceType === 'seed').length,
      analyses: 1,
      lastCompiledAt: runResultsJson.metadata?.generated_at ?? null,
    },
    nodes,
    edges,
    diagnostics,
  };
}
