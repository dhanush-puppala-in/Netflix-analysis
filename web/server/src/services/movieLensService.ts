import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { MovieOverviewStats, MovieRecord } from '../types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const ML_DIR = path.join(REPO_ROOT, 'ml-20m', 'ml-20m');
const NESTED_SEED = path.join(REPO_ROOT, 'dbt', 'netflix', 'seeds', 'seed_movie_release_date.csv');
const ROOT_SEED = path.join(REPO_ROOT, 'seeds', 'seed_movie_release_date.csv');
const SEED_PATH = fs.existsSync(NESTED_SEED) ? NESTED_SEED : ROOT_SEED;

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function extractYear(title: string): { cleanTitle: string; releaseYear: number | null } {
  const match = title.match(/\((\d{4})\)\s*$/);
  if (!match) {
    return { cleanTitle: title, releaseYear: null };
  }
  const year = Number(match[1]);
  return {
    cleanTitle: title.replace(/\s*\(\d{4}\)\s*$/, '').trim(),
    releaseYear: Number.isFinite(year) ? year : null,
  };
}

class MovieLensService {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private movies: MovieRecord[] = [];
  private moviesById = new Map<number, MovieRecord>();
  private genomeTags: Array<{ tagId: number; tag: string }> = [];
  private genresSet = new Set<string>();
  private ratingBuckets = new Map<string, number>();
  private sampledRatingsCount = 0;
  private sampledTagsCount = 0;
  private linksCount = 0;

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.loadAll();
    await this.initPromise;
    this.initialized = true;
  }

  private async loadAll(): Promise<void> {
    const moviesPath = path.join(ML_DIR, 'movies.csv');
    const linksPath = path.join(ML_DIR, 'links.csv');
    const genomeTagsPath = path.join(ML_DIR, 'genome-tags.csv');
    const ratingsPath = path.join(ML_DIR, 'ratings.csv');
    const tagsPath = path.join(ML_DIR, 'tags.csv');

    const linksMap = new Map<number, { imdbId: string | null; tmdbId: string | null }>();
    if (fs.existsSync(linksPath)) {
      const lines = fs.readFileSync(linksPath, 'utf8').split(/\r?\n/);
      for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i].trim();
        if (!line) continue;
        const [movieIdStr, imdbId, tmdbId] = parseCsvLine(line);
        const movieId = Number(movieIdStr);
        if (!Number.isFinite(movieId)) continue;
        linksMap.set(movieId, {
          imdbId: imdbId ? imdbId.trim() : null,
          tmdbId: tmdbId ? tmdbId.trim() : null,
        });
        this.linksCount += 1;
      }
    }

    const seedDates = new Map<number, string>();
    if (fs.existsSync(SEED_PATH)) {
      const lines = fs.readFileSync(SEED_PATH, 'utf8').split(/\r?\n/);
      for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i].trim();
        if (!line) continue;
        const [movieIdStr, releaseDate] = parseCsvLine(line);
        const movieId = Number(movieIdStr);
        if (Number.isFinite(movieId) && releaseDate) {
          seedDates.set(movieId, releaseDate.trim());
        }
      }
    }

    if (fs.existsSync(genomeTagsPath)) {
      const lines = fs.readFileSync(genomeTagsPath, 'utf8').split(/\r?\n/);
      for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i].trim();
        if (!line) continue;
        const [tagIdStr, tag] = parseCsvLine(line);
        const tagId = Number(tagIdStr);
        if (Number.isFinite(tagId) && tag) {
          this.genomeTags.push({ tagId, tag: tag.trim() });
        }
      }
    }

    if (fs.existsSync(moviesPath)) {
      const lines = fs.readFileSync(moviesPath, 'utf8').split(/\r?\n/);
      for (let i = 1; i < lines.length; i += 1) {
        const line = lines[i].trim();
        if (!line) continue;
        const [movieIdStr, title = '', genresRaw = ''] = parseCsvLine(line);
        const movieId = Number(movieIdStr);
        if (!Number.isFinite(movieId)) continue;
        const genres = genresRaw
          .split('|')
          .map((g) => g.trim())
          .filter((g) => g.length > 0 && g !== '(no genres listed)');

        for (const g of genres) {
          this.genresSet.add(g);
        }

        const { cleanTitle, releaseYear } = extractYear(title);
        const link = linksMap.get(movieId);
        const record: MovieRecord = {
          movieId,
          title,
          cleanTitle,
          releaseYear,
          genres,
          imdbId: link?.imdbId ?? null,
          tmdbId: link?.tmdbId ?? null,
          seedReleaseDate: seedDates.get(movieId) ?? null,
          sampleRatingCount: 0,
          sampleAvgRating: null,
          sampleTags: [],
        };
        this.movies.push(record);
        this.moviesById.set(movieId, record);
      }
    }

    // Stream bounded sample of ratings.csv (533 MB) so startup stays under 300ms
    const ratingSums = new Map<number, { sum: number; count: number }>();
    if (fs.existsSync(ratingsPath)) {
      await this.readFirstLines(ratingsPath, 120_001, (line, idx) => {
        if (idx === 0) return;
        const parts = line.split(',');
        if (parts.length < 3) return;
        const movieId = Number(parts[1]);
        const rating = Number(parts[2]);
        if (!Number.isFinite(movieId) || !Number.isFinite(rating)) return;
        this.sampledRatingsCount += 1;
        const bucketKey = rating.toFixed(1);
        this.ratingBuckets.set(bucketKey, (this.ratingBuckets.get(bucketKey) ?? 0) + 1);

        const prev = ratingSums.get(movieId);
        if (prev) {
          prev.sum += rating;
          prev.count += 1;
        } else {
          ratingSums.set(movieId, { sum: rating, count: 1 });
        }
      });

      for (const [movieId, agg] of ratingSums.entries()) {
        const movie = this.moviesById.get(movieId);
        if (movie) {
          movie.sampleRatingCount = agg.count;
          movie.sampleAvgRating = Number((agg.sum / agg.count).toFixed(2));
        }
      }
    }

    // Stream bounded sample of tags.csv
    if (fs.existsSync(tagsPath)) {
      await this.readFirstLines(tagsPath, 40_001, (line, idx) => {
        if (idx === 0) return;
        const parts = parseCsvLine(line);
        if (parts.length < 3) return;
        const movieId = Number(parts[1]);
        const tag = parts[2]?.trim();
        if (!Number.isFinite(movieId) || !tag) return;
        this.sampledTagsCount += 1;
        const movie = this.moviesById.get(movieId);
        if (movie && movie.sampleTags.length < 6 && !movie.sampleTags.includes(tag)) {
          movie.sampleTags.push(tag);
        }
      });
    }
  }

  private async readFirstLines(
    filePath: string,
    maxLines: number,
    onLine: (line: string, index: number) => void,
  ): Promise<void> {
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    let index = 0;

    try {
      for await (const line of rl) {
        onLine(line, index);
        index += 1;
        if (index >= maxLines) {
          rl.close();
          stream.destroy();
          break;
        }
      }
    } catch {
      // Stream destroy triggers abort on Windows; safe to ignore after maxLines reached
    }
  }

  async getOverviewStats(): Promise<MovieOverviewStats> {
    await this.init();

    const genreCounts = new Map<string, number>();
    const decadeCounts = new Map<string, number>();

    for (const movie of this.movies) {
      for (const genre of movie.genres) {
        genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
      }
      if (movie.releaseYear && movie.releaseYear >= 1900 && movie.releaseYear <= 2030) {
        const decade = `${Math.floor(movie.releaseYear / 10) * 10}s`;
        decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1);
      }
    }

    const genreDistribution = Array.from(genreCounts.entries())
      .map(([genre, count]) => ({ genre, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);

    const decadeDistribution = Array.from(decadeCounts.entries())
      .map(([decade, count]) => ({ decade, count }))
      .sort((a, b) => a.decade.localeCompare(b.decade));

    const ratingBucketDistribution = Array.from(this.ratingBuckets.entries())
      .map(([rating, count]) => ({ rating, count }))
      .sort((a, b) => Number(a.rating) - Number(b.rating));

    const topRatedSample = this.movies
      .filter((m) => m.sampleRatingCount >= 25 && m.sampleAvgRating !== null)
      .sort((a, b) => (b.sampleAvgRating ?? 0) - (a.sampleAvgRating ?? 0) || b.sampleRatingCount - a.sampleRatingCount)
      .slice(0, 12);

    return {
      datasetTotals: {
        moviesCount: this.movies.length,
        genomeTagsCount: this.genomeTags.length,
        linksCount: this.linksCount,
        readmeRatingsTotal: 20_000_263,
        readmeUsersTotal: 138_493,
        readmeTagsTotal: 465_564,
        sampledRatingsCount: this.sampledRatingsCount,
        sampledTagsCount: this.sampledTagsCount,
      },
      genreDistribution,
      decadeDistribution,
      ratingBucketDistribution,
      topRatedSample,
      topTags: this.genomeTags.slice(0, 24),
    };
  }

  async getGenres(): Promise<string[]> {
    await this.init();
    return Array.from(this.genresSet).sort((a, b) => a.localeCompare(b));
  }

  async searchMovies(params: {
    q?: string;
    genre?: string;
    yearFrom?: number;
    yearTo?: number;
    sort?: 'rating' | 'popularity' | 'title' | 'year_desc';
    page?: number;
    limit?: number;
  }) {
    await this.init();

    const q = (params.q ?? '').trim().toLowerCase();
    const genre = (params.genre ?? '').trim();
    const yearFrom = params.yearFrom;
    const yearTo = params.yearTo;
    const sort = params.sort ?? 'popularity';
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 24));

    const filtered = this.movies.filter((movie) => {
      if (q) {
        const hay = `${movie.title} ${movie.genres.join(' ')} ${movie.sampleTags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (genre && genre !== 'All' && !movie.genres.includes(genre)) {
        return false;
      }
      if (yearFrom !== undefined && (movie.releaseYear === null || movie.releaseYear < yearFrom)) {
        return false;
      }
      if (yearTo !== undefined && (movie.releaseYear === null || movie.releaseYear > yearTo)) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === 'rating') {
        return (b.sampleAvgRating ?? -1) - (a.sampleAvgRating ?? -1) || b.sampleRatingCount - a.sampleRatingCount;
      }
      if (sort === 'title') {
        return a.cleanTitle.localeCompare(b.cleanTitle);
      }
      if (sort === 'year_desc') {
        return (b.releaseYear ?? 0) - (a.releaseYear ?? 0);
      }
      return b.sampleRatingCount - a.sampleRatingCount || (b.sampleAvgRating ?? 0) - (a.sampleAvgRating ?? 0);
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;

    return {
      items: filtered.slice(offset, offset + limit),
      pagination: {
        total,
        page: safePage,
        limit,
        totalPages,
      },
    };
  }

  async getMovieById(movieId: number): Promise<MovieRecord | null> {
    await this.init();
    return this.moviesById.get(movieId) ?? null;
  }

  async getGenomeTags(q = '', limit = 50) {
    await this.init();
    const query = q.trim().toLowerCase();
    const matches = query
      ? this.genomeTags.filter((t) => t.tag.toLowerCase().includes(query))
      : this.genomeTags;
    return matches.slice(0, Math.min(200, Math.max(1, limit)));
  }
}

export const movieLensService = new MovieLensService();
