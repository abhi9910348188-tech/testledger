import * as analyticsService from '../services/analytics.service.js';
import * as auditService from '../services/audit.service.js';
import * as metricsService from '../services/metrics.service.js';
import { resetCacheStats } from '../utils/cache.js';

export async function dashboard(req, res) {
  const { data, hit } = await analyticsService.getDashboard(req.user, req.query);
  res.set('X-Cache', hit ? 'HIT' : 'MISS').json({ data, cached: hit });
}

export async function cacheMetrics(_req, res) {
  res.json({ data: await metricsService.cacheOverview() });
}

export async function cacheBenchmark(req, res) {
  res.json({ data: await metricsService.benchmark(req.user, req.query.projectId) });
}

export async function resetCacheMetrics(_req, res) {
  resetCacheStats();
  res.status(204).end();
}

export async function health(_req, res) {
  const data = await metricsService.health();
  res.status(data.status === 'ok' ? 200 : 503).json(data);
}

export async function auditLog(req, res) {
  res.json(await auditService.listAudit(req.user, req.query));
}
