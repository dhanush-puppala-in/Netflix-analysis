import { useEffect, useState } from 'react';
import { ExternalLink, Filter, Search, Star, X } from 'lucide-react';
import { api } from '../api/client';
import type { MovieRecord } from '../types';

export function CatalogPage() {
  const [movies, setMovies] = useState<MovieRecord[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [genre, setGenre] = useState('All');
  const [sort, setSort] = useState<'popularity' | 'rating' | 'title' | 'year_desc'>('popularity');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<MovieRecord | null>(null);

  useEffect(() => {
    api.getGenres().then((res) => setGenres(res.genres)).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .getMovies({ q, genre, sort, page, limit: 24 })
        .then((res) => {
          if (!active) return;
          setMovies(res.items);
          setTotalPages(res.pagination.totalPages);
          setTotal(res.pagination.total);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, genre, sort, page]);

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <h1>MovieLens 20M Catalog</h1>
          <p className="muted">
            Search and filter {total.toLocaleString()} matching titles enriched with <code>links.csv</code>,{' '}
            <code>seed_movie_release_date.csv</code>, and sampled ratings.
          </p>
        </div>
      </div>

      <div className="panel toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            type="text"
            value={q}
            placeholder="Search movie title, genre, or user tag (e.g. Toy Story, noir, sci-fi)..."
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="toolbar-controls">
          <label className="select-wrap">
            <Filter size={14} />
            <select
              value={genre}
              onChange={(e) => {
                setGenre(e.target.value);
                setPage(1);
              }}
            >
              <option value="All">All Genres</option>
              {genres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>

          <select
            className="select-input"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort);
              setPage(1);
            }}
          >
            <option value="popularity">Sort: Most Rated</option>
            <option value="rating">Sort: Highest Rating</option>
            <option value="year_desc">Sort: Release Year</option>
            <option value="title">Sort: Title A-Z</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="loading-state">Searching MovieLens catalog...</div>
      ) : (
        <div className="catalog-grid">
          {movies.map((movie) => (
            <button
              type="button"
              key={movie.movieId}
              className="movie-card"
              onClick={() => setSelected(movie)}
            >
              <div className="movie-card-top">
                <span className="mono muted">#{movie.movieId}</span>
                {movie.sampleAvgRating !== null ? (
                  <span className="rating-pill">
                    <Star size={12} /> {movie.sampleAvgRating.toFixed(2)}
                  </span>
                ) : (
                  <span className="pill">Unrated in sample</span>
                )}
              </div>
              <h3>{movie.cleanTitle}</h3>
              <p className="muted">{movie.releaseYear ?? 'Year unknown'}</p>
              <div className="tag-row">
                {movie.genres.slice(0, 3).map((g) => (
                  <span key={g} className="pill">
                    {g}
                  </span>
                ))}
              </div>
            </button>
          ))}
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
          Page <strong>{page}</strong> of <strong>{totalPages.toLocaleString()}</strong>
        </span>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
        >
          Next
        </button>
      </div>

      {selected && (
        <div className="drawer-backdrop" onClick={() => setSelected(null)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div>
                <span className="mono muted">movie_id: {selected.movieId}</span>
                <h2>{selected.title}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setSelected(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="drawer-body">
              <div className="detail-grid">
                <div>
                  <span className="kpi-label">Release Year</span>
                  <strong>{selected.releaseYear ?? 'Unknown'}</strong>
                </div>
                <div>
                  <span className="kpi-label">Seed Release Date</span>
                  <strong>{selected.seedReleaseDate ?? 'Not in seed_movie_release_date'}</strong>
                </div>
                <div>
                  <span className="kpi-label">Sample Avg Rating</span>
                  <strong>{selected.sampleAvgRating ? `${selected.sampleAvgRating} / 5.0` : 'No sample ratings'}</strong>
                </div>
                <div>
                  <span className="kpi-label">Sample Rating Count</span>
                  <strong>{selected.sampleRatingCount.toLocaleString()}</strong>
                </div>
              </div>

              <div>
                <h4>Genres</h4>
                <div className="tag-row">
                  {selected.genres.map((g) => (
                    <span key={g} className="pill">
                      {g}
                    </span>
                  ))}
                </div>
              </div>

              {selected.sampleTags.length > 0 && (
                <div>
                  <h4>Sample User Tags</h4>
                  <div className="tag-row">
                    {selected.sampleTags.map((t) => (
                      <span key={t} className="pill pill-cyan">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="external-links">
                {selected.imdbId && (
                  <a
                    href={`https://www.imdb.com/title/tt${selected.imdbId}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                  >
                    <span>IMDb (tt{selected.imdbId})</span>
                    <ExternalLink size={14} />
                  </a>
                )}
                {selected.tmdbId && (
                  <a
                    href={`https://www.themoviedb.org/movie/${selected.tmdbId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                  >
                    <span>TMDB #{selected.tmdbId}</span>
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
