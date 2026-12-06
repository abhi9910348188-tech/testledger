import env from '../config/env.js';
import { getRedis } from '../config/redis.js';

const PREFIX = env.isTest ? 'tl-test:' : 'tl:';

// Fallback store used only when Redis is unreachable. Keeps the app usable
// in local dev without Redis; not meant for multi-instance production use.
const memory = new Map();

const memoryStore = {
  get(key) {
    const entry = memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt < Date.now()) {
      memory.delete(key);
      return null;
    }
    return entry.value;
  },
  set(key, value, ttl) {
    memory.set(key, { value, expiresAt: Date.now() + ttl * 1000 });
  },
  delByPrefix(prefix) {
    let count = 0;
    for (const key of memory.keys()) {
      if (key.startsWith(prefix)) {
        memory.delete(key);
        count += 1;
      }
    }
    return count;
  },
};

// ---------------------------------------------------------------------------
// Metrics - used by GET /api/metrics/cache to show caching effectiveness
// ---------------------------------------------------------------------------
const MAX_SAMPLES = 200;
const stats = {
  startedAt: new Date().toISOString(),
  namespaces: {},
  invalidations: 0,
  samples: [],
};

function record(namespace, hit, ms) {
  const ns = (stats.namespaces[namespace] ||= {
    hits: 0,
    misses: 0,
    hitTimeMs: 0,
    missTimeMs: 0,
  });
  if (hit) {
    ns.hits += 1;
    ns.hitTimeMs += ms;
  } else {
    ns.misses += 1;
    ns.missTimeMs += ms;
  }
  stats.samples.push({ at: Date.now(), namespace, hit, ms: Number(ms.toFixed(2)) });
  if (stats.samples.length > MAX_SAMPLES) stats.samples.shift();
}

export function getCacheStats() {
  const round = (n) => Number(n.toFixed(2));
  const totals = { hits: 0, misses: 0, hitTimeMs: 0, missTimeMs: 0 };

  const namespaces = Object.entries(stats.namespaces).map(([name, s]) => {
    totals.hits += s.hits;
    totals.misses += s.misses;
    totals.hitTimeMs += s.hitTimeMs;
    totals.missTimeMs += s.missTimeMs;
    const requests = s.hits + s.misses;
    return {
      name,
      hits: s.hits,
      misses: s.misses,
      hitRate: requests ? round((s.hits / requests) * 100) : 0,
      avgHitMs: s.hits ? round(s.hitTimeMs / s.hits) : null,
      avgMissMs: s.misses ? round(s.missTimeMs / s.misses) : null,
    };
  });

  const requests = totals.hits + totals.misses;
  const avgHitMs = totals.hits ? totals.hitTimeMs / totals.hits : null;
  const avgMissMs = totals.misses ? totals.missTimeMs / totals.misses : null;

  return {
    backend: getRedis() ? 'redis' : 'memory',
    since: stats.startedAt,
    totals: {
      requests,
      hits: totals.hits,
      misses: totals.misses,
      hitRate: requests ? round((totals.hits / requests) * 100) : 0,
      avgHitMs: avgHitMs !== null ? round(avgHitMs) : null,
      avgMissMs: avgMissMs !== null ? round(avgMissMs) : null,
      speedup: avgHitMs && avgMissMs ? round(avgMissMs / avgHitMs) : null,
      invalidations: stats.invalidations,
    },
    namespaces,
    recent: stats.samples.slice(-60),
  };
}

export function resetCacheStats() {
  stats.namespaces = {};
  stats.invalidations = 0;
  stats.samples = [];
  stats.startedAt = new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export const cacheKeys = {
  projectList: (userId) => `projects:list:user:${userId}`,
  project: (projectId) => `projects:item:${projectId}:meta`,
  suiteList: (projectId) => `suites:project:${projectId}:list`,
  analytics: (projectId, suffix) => `analytics:project:${projectId}:${suffix}`,
};

async function readRaw(key) {
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.get(PREFIX + key);
      return raw === null ? null : JSON.parse(raw);
    } catch {
      // fall through to memory if redis hiccups mid-request
    }
  }
  return memoryStore.get(PREFIX + key);
}

async function writeRaw(key, value, ttl) {
  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(PREFIX + key, JSON.stringify(value), 'EX', ttl);
      return;
    } catch {
      /* ignore, fallback below */
    }
  }
  memoryStore.set(PREFIX + key, value, ttl);
}

/**
 * Cache-aside helper. Returns `{ data, hit }` so callers can expose an
 * X-Cache header. `namespace` is only used for metrics grouping.
 */
export async function remember(key, ttl, loader, namespace = key.split(':')[0]) {
  const started = performance.now();
  const cached = await readRaw(key);
  if (cached !== null && cached !== undefined) {
    record(namespace, true, performance.now() - started);
    return { data: cached, hit: true };
  }

  const data = await loader();
  await writeRaw(key, data, ttl);
  record(namespace, false, performance.now() - started);
  return { data, hit: false };
}

/** Deletes every key that starts with one of the given prefixes. */
export async function invalidate(...prefixes) {
  const redis = getRedis();
  let removed = 0;

  for (const prefix of prefixes) {
    removed += memoryStore.delByPrefix(PREFIX + prefix);
    if (!redis) continue;

    try {
      let cursor = '0';
      do {
        // SCAN instead of KEYS so we never block Redis on a large keyspace
        const [next, keys] = await redis.scan(cursor, 'MATCH', `${PREFIX}${prefix}*`, 'COUNT', 200);
        cursor = next;
        if (keys.length) removed += await redis.del(...keys);
      } while (cursor !== '0');
    } catch (err) {
      console.warn('[cache] invalidate failed:', err.message);
    }
  }

  stats.invalidations += 1;
  return removed;
}

// Convenience helpers so services don't need to know key layouts.
// Every prefix ends in ':' so that invalidating project 1 never touches project 10.
export const invalidateProject = (projectId) =>
  invalidate(`projects:item:${projectId}:`, 'projects:list:');

// Any write inside a project (test case, suite, execution, defect) can change
// counts shown in the project list, suite list and dashboard, so we clear all
// of that project's cached views. TTLs are the safety net, this is the
// "correct immediately" path.
export const invalidateProjectData = (projectId) =>
  invalidate(
    `suites:project:${projectId}:`,
    `analytics:project:${projectId}:`,
    `projects:item:${projectId}:`,
    'projects:list:',
  );

export const invalidateAnalytics = (projectId) => invalidate(`analytics:project:${projectId}:`);

export async function flushAll() {
  memory.clear();
  const redis = getRedis();
  if (redis) await invalidate('');
}
