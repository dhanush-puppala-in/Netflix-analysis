import { Router } from 'express';
import { movieLensService } from '../services/movieLensService.js';
import { analyzeDbtProject } from '../services/projectAnalyzer.js';
import { elasticSocService } from '../services/elasticSocService.js';
import type { SocStatus } from '../types.js';

export const apiRouter = Router();

apiRouter.get('/health', async (_req, res) => {
  const socStatus = await elasticSocService.getStatus();
  res.json({
    ok: true,
    service: 'netflix-data-soc-api',
    timestamp: new Date().toISOString(),
    socMode: socStatus.mode,
  });
});

// MovieLens 20M Analytics & Catalog
apiRouter.get('/analytics/overview', async (_req, res, next) => {
  try {
    const overview = await movieLensService.getOverviewStats();
    res.json(overview);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/genres', async (_req, res, next) => {
  try {
    const genres = await movieLensService.getGenres();
    res.json({ genres });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/tags', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 60;
    const tags = await movieLensService.getGenomeTags(q, Number.isFinite(limit) ? limit : 60);
    res.json({ tags });
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/movies', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const genre = typeof req.query.genre === 'string' ? req.query.genre : undefined;
    const yearFrom = typeof req.query.yearFrom === 'string' && req.query.yearFrom ? Number(req.query.yearFrom) : undefined;
    const yearTo = typeof req.query.yearTo === 'string' && req.query.yearTo ? Number(req.query.yearTo) : undefined;
    const sort =
      req.query.sort === 'rating' || req.query.sort === 'popularity' || req.query.sort === 'title' || req.query.sort === 'year_desc'
        ? req.query.sort
        : 'popularity';
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 24;

    const result = await movieLensService.searchMovies({
      q,
      genre,
      yearFrom: Number.isFinite(yearFrom) ? yearFrom : undefined,
      yearTo: Number.isFinite(yearTo) ? yearTo : undefined,
      sort,
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 24,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/movies/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid movieId' });
      return;
    }
    const movie = await movieLensService.getMovieById(id);
    if (!movie) {
      res.status(404).json({ error: 'Movie not found' });
      return;
    }
    res.json(movie);
  } catch (err) {
    next(err);
  }
});

// dbt & Snowflake Project Analysis
apiRouter.get('/project/analysis', (_req, res, next) => {
  try {
    const report = analyzeDbtProject();
    res.json(report);
  } catch (err) {
    next(err);
  }
});

// Elastic & Kibana SOC Threat Analysis
apiRouter.get('/soc/status', async (_req, res, next) => {
  try {
    const status = await elasticSocService.getStatus();
    res.json(status);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/soc/events', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const tactic = typeof req.query.tactic === 'string' ? req.query.tactic : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const hours = typeof req.query.hours === 'string' ? Number(req.query.hours) : 24;
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;

    const result = await elasticSocService.queryEvents({
      q,
      severity,
      category,
      tactic,
      status,
      hours: Number.isFinite(hours) ? hours : 24,
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 25,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/soc/events/:id/status', async (req, res, next) => {
  try {
    const status = req.body?.status as SocStatus;
    const allowed: SocStatus[] = ['Open', 'Investigating', 'Contained', 'Resolved'];
    if (!allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid status. Allowed: Open, Investigating, Contained, Resolved' });
      return;
    }
    const updated = await elasticSocService.updateEventStatus(req.params.id, status);
    if (!updated) {
      res.status(404).json({ error: 'SOC event not found' });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/soc/simulate', async (req, res, next) => {
  try {
    const scenario = req.body?.scenario;
    const allowed = ['brute-force', 'data-exfiltration', 'sql-injection', 'dbt-tampering'] as const;
    const validScenario = allowed.includes(scenario) ? scenario : 'data-exfiltration';
    const event = await elasticSocService.simulateAttack(validScenario);
    res.status(201).json(event);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/soc/seed', async (_req, res, next) => {
  try {
    const result = await elasticSocService.seedElasticsearch();
    res.json(result);
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Elasticsearch is unreachable. Start Docker Elastic/Kibana first.',
    });
    void next;
  }
});

apiRouter.post('/soc/kibana/import', async (_req, res) => {
  try {
    const result = await elasticSocService.importKibanaDashboard();
    res.json(result);
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Kibana is unreachable. Start Docker Elastic/Kibana first.',
    });
  }
});

apiRouter.post('/soc/query', async (req, res, next) => {
  try {
    const dsl = req.body?.dsl;
    if (!dsl || typeof dsl !== 'object') {
      res.status(400).json({ error: 'Body must include a valid Elasticsearch JSON `dsl` object.' });
      return;
    }
    const result = await elasticSocService.runRawQuery(dsl);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
