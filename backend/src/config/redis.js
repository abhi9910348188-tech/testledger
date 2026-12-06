import { Redis } from 'ioredis';
import env from './env.js';

let client = null;
let ready = false;

export function getRedis() {
  return ready ? client : null;
}

export function isRedisReady() {
  return ready;
}

/**
 * Connects to Redis but never throws. If Redis is down the app keeps working
 * and the cache layer falls back to an in-process store (see utils/cache.js).
 */
export async function connectRedis() {
  if (env.isTest && !process.env.REDIS_URL) return null;

  client = new Redis(env.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy: (times) => Math.min(times * 500, 5000),
  });

  client.on('ready', () => {
    ready = true;
    console.log('[redis] connected');
  });
  client.on('end', () => {
    ready = false;
  });
  client.on('error', (err) => {
    if (ready) console.warn('[redis] error:', err.message);
    ready = false;
  });

  try {
    await client.connect();
  } catch (err) {
    console.warn(`[redis] unavailable (${err.message}) - using in-memory cache`);
  }
  return client;
}

export async function disconnectRedis() {
  if (client) {
    await client.quit().catch(() => {});
    ready = false;
  }
}
