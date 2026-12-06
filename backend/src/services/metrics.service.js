import env from '../config/env.js';
import { query } from '../config/db.js';
import { isRedisReady, getRedis } from '../config/redis.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { cacheKeys, getCacheStats, invalidate, remember } from '../utils/cache.js';
import { computeDashboard } from './analytics.service.js';

const time = async (fn) => {
  const start = performance.now();
  await fn();
  return performance.now() - start;
};

const avg = (arr) => Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2));

/**
 * Live A/B check of the cache: runs the dashboard aggregation straight
 * against Postgres N times, then reads the cached copy N times.
 */
export async function benchmark(user, projectId, iterations = 5) {
  await assertProjectAccess(user, projectId);
  const key = cacheKeys.analytics(projectId, 'dashboard:30');

  const dbTimes = [];
  for (let i = 0; i < iterations; i += 1) {
    dbTimes.push(await time(() => computeDashboard(projectId, 30)));
  }

  await invalidate(key);
  await remember(key, env.cacheTtl.analytics, () => computeDashboard(projectId, 30), 'analytics');
  const cacheTimes = [];
  for (let i = 0; i < iterations; i += 1) {
    cacheTimes.push(await time(() => remember(key, env.cacheTtl.analytics, () => computeDashboard(projectId, 30), 'analytics')));
  }

  const uncachedAvgMs = avg(dbTimes);
  const cachedAvgMs = avg(cacheTimes);
  return {
    iterations,
    backend: isRedisReady() ? 'redis' : 'memory',
    uncachedAvgMs,
    cachedAvgMs,
    speedup: cachedAvgMs ? Number((uncachedAvgMs / cachedAvgMs).toFixed(1)) : null,
    uncachedRuns: dbTimes.map((t) => Number(t.toFixed(2))),
    cachedRuns: cacheTimes.map((t) => Number(t.toFixed(2))),
  };
}

export async function cacheOverview() {
  const stats = getCacheStats();
  let redis = null;
  const client = getRedis();
  if (client) {
    try {
      const [info, keyCount] = await Promise.all([client.info('memory'), client.dbsize()]);
      const usedMemory = /used_memory_human:(\S+)/.exec(info)?.[1];
      redis = { connected: true, keys: keyCount, usedMemory };
    } catch {
      redis = { connected: false };
    }
  }
  return {
    ...stats,
    redis: redis ?? { connected: false },
    ttlSeconds: env.cacheTtl,
  };
}

export async function health() {
  const started = performance.now();
  let db = 'up';
  try {
    await query('SELECT 1');
  } catch {
    db = 'down';
  }
  return {
    status: db === 'up' ? 'ok' : 'degraded',
    db,
    cache: isRedisReady() ? 'redis' : 'memory-fallback',
    uptimeSec: Math.round(process.uptime()),
    checkMs: Number((performance.now() - started).toFixed(1)),
  };
}
