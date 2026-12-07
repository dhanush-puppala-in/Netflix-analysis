import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Database, Film, ShieldAlert, Sparkles, Star } from 'lucide-react';
import { api } from '../api/client';
import type { MovieOverviewStats, ProjectAnalysisReport, SocStatusResponse } from '../types';
import { HorizontalBarList } from '../components/Charts';

export function OverviewPage({ socStatus }: { socStatus: SocStatusResponse | null }) {
  const [overview, setOverview] = useState<MovieOverviewStats | null>(null);
  const [analysis, setAnalysis] = useState<ProjectAnalysisReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getOverview(), api.getProjectAnalysis()])
      .then(([ov, an]) => {
        setOverview(ov);
        setAnalysis(an);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load overview'));
  }, []);

  if (error) {
    return <div className="panel error-banner">{error}</div>;
  }

  if (!overview || !analysis) {
    return <div className="loading-state">Loading Netflix MovieLens &amp; dbt telemetry...</div>;
  }

  return (
    <div className="page-stack">
      <section className="hero-card">
        <div className="hero-content">
          <div className="eyebrow">
            <Sparkles size={14} />
            <span>MovieLens 20M · Snowflake · dbt · Elastic &amp; Kibana SOC</span>
          </div>
          <h1>Netflix Data Warehouse &amp; Security Operations Portal</h1>
          <p>
            Unified engineering workspace analyzing <strong>{overview.datasetTotals.moviesCount.toLocaleString()}</strong>{' '}
            movies and <strong>{overview.datasetTotals.readmeRatingsTotal.toLocaleString()}</strong> ratings modeled in{' '}
            <code>dbt/netflix</code> on Snowflake, paired with live Elasticsearch &amp; Kibana SOC threat analysis.
          </p>
          <div className="hero-actions">
            <Link to="/catalog" className="btn btn-primary">
              <Film size={16} />
              <span>Explore Movie Catalog</span>
            </Link>
            <Link to="/pipeline" className="btn btn-secondary">
              <Database size={16} />
              <span>Inspect dbt Lineage</span>
            </Link>
            <Link to="/threat-analysis" className="btn btn-cyber">
              <ShieldAlert size={16} />
              <span>Open Threat Analysis</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
        <div className="hero-arch">
          <div className="arch-step">
            <span className="arch-tag">1. INGEST</span>
            <strong>ml-20m CSVs</strong>
            <span>movies, ratings (533MB), tags, genome</span>
          </div>
          <div className="arch-step">
            <span className="arch-tag">2. WAREHOUSE</span>
            <strong>Snowflake + dbt</strong>
            <span>{analysis.compileSummary.models} models · {analysis.compileSummary.tests} tests</span>
          </div>
          <div className="arch-step">
            <span className="arch-tag">3. SOC SIEM</span>
            <strong>Elastic + Kibana</strong>
            <span>{socStatus?.mode === 'elasticsearch' ? 'Connected Live' : 'ECS Engine Ready'}</span>
          </div>
        </div>
      </section>

      <section className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">MovieLens Catalog</span>
          <strong className="kpi-value">{overview.datasetTotals.moviesCount.toLocaleString()}</strong>
          <span className="kpi-sub">Movies across {overview.genreDistribution.length}+ top genres</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Ratings Volume</span>
          <strong className="kpi-value">{(overview.datasetTotals.readmeRatingsTotal / 1_000_000).toFixed(1)}M</strong>
          <span className="kpi-sub">
            {overview.datasetTotals.sampledRatingsCount.toLocaleString()} streamed live on boot
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">dbt Pipeline Assets</span>
          <strong className="kpi-value">{analysis.compileSummary.models} Models</strong>
          <span className="kpi-sub">
            {analysis.compileSummary.tests} tests · {analysis.diagnostics.length} audit findings
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Genome &amp; Users</span>
          <strong className="kpi-value">{overview.datasetTotals.genomeTagsCount.toLocaleString()} Tags</strong>
          <span className="kpi-sub">{overview.datasetTotals.readmeUsersTotal.toLocaleString()} MovieLens users</span>
        </div>
      </section>

      <section className="two-col-grid">
        <div className="panel">
          <div className="panel-header">
            <h2>Genre Distribution (Full 27,278 Catalog)</h2>
            <span className="badge">movies.csv</span>
          </div>
          <HorizontalBarList
            data={overview.genreDistribution.map((g) => ({ label: g.genre, value: g.count }))}
            accentColor="#e50914"
          />
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2>Catalog Release Decades</h2>
            <span className="badge">Parsed Titles</span>
          </div>
          <HorizontalBarList
            data={overview.decadeDistribution.map((d) => ({ label: d.decade, value: d.count }))}
            accentColor="#38bdf8"
          />
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Highest Rated Movies (Live Sampled Ratings · min 25 ratings)</h2>
            <p className="muted">
              Mirrors <code>dbt/netflix/analyses/movie_analysis.sql</code> aggregation logic against streamed ratings.
            </p>
          </div>
          <Link to="/catalog" className="text-link">
            View all movies <ArrowRight size={14} />
          </Link>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Movie</th>
                <th>Year</th>
                <th>Genres</th>
                <th>Avg Rating</th>
                <th>Sample Ratings</th>
              </tr>
            </thead>
            <tbody>
              {overview.topRatedSample.map((m) => (
                <tr key={m.movieId}>
                  <td>
                    <strong>{m.cleanTitle}</strong>
                  </td>
                  <td>{m.releaseYear ?? '—'}</td>
                  <td>
                    <div className="tag-row">
                      {m.genres.slice(0, 3).map((g) => (
                        <span key={g} className="pill">
                          {g}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className="rating-pill">
                      <Star size={13} /> {m.sampleAvgRating?.toFixed(2) ?? '—'}
                    </span>
                  </td>
                  <td className="mono">{m.sampleRatingCount.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
