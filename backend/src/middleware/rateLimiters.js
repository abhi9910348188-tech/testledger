import { rateLimit, ipKeyGenerator, MemoryStore } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import env from '../config/env.js';
import { getRedis } from '../config/redis.js';

/**
 * Store that uses Redis when it's available (so limits are shared between
 * app instances and survive restarts) and silently falls back to memory.
 */
class ResilientStore {
  constructor(prefix) {
    this.prefix = `rl:${prefix}:`;
    this.memory = new MemoryStore();
    this.redisStore = null;
    this.redisClient = null;
  }

  init(options) {
    this.options = options;
    this.memory.init(options);
  }

  pick() {
    const redis = getRedis();
    if (!redis) return this.memory;
    if (!this.redisStore || this.redisClient !== redis) {
      this.redisClient = redis;
      this.redisStore = new RedisStore({
        prefix: this.prefix,
        sendCommand: (command, ...args) => redis.call(command, ...args),
      });
      this.redisStore.init(this.options);
    }
    return this.redisStore;
  }

  async withFallback(method, key) {
    const store = this.pick();
    try {
      return await store[method](key);
    } catch {
      return this.memory[method](key);
    }
  }

  increment(key) {
    return this.withFallback('increment', key);
  }

  decrement(key) {
    return this.withFallback('decrement', key);
  }

  resetKey(key) {
    return this.withFallback('resetKey', key);
  }
}

// Logged-in users are limited per user+IP, anonymous callers per IP.
// That way two reviewers sharing the demo admin account don't eat each
// other's quota, and one user can't dodge limits by rotating accounts.
const keyByUserAndIp = (req) => {
  const ip = ipKeyGenerator(req.ip || '');
  return req.user ? `u${req.user.id}:${ip}` : ip;
};

function buildLimiter(name, { windowMs, limit }, extra = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: keyByUserAndIp,
    store: new ResilientStore(name),
    skip: () => env.isTest && !process.env.ENFORCE_RATE_LIMITS,
    handler: (req, res, _next, options) => {
      const retryAfter = Math.ceil(options.windowMs / 1000);
      res.status(429).json({
        error: {
          message: `Too many requests to ${name} endpoints. Please try again later.`,
          limit: options.limit,
          windowMinutes: options.windowMs / 60000,
          retryAfterSeconds: Number(res.getHeader('Retry-After')) || retryAfter,
        },
      });
    },
    ...extra,
  });
}

// Auth: 5 per 15 min. Only *failed* attempts count, which is what actually
// stops brute forcing, while reviewers can still switch between demo accounts.
export const authLimiter = buildLimiter('auth', env.rateLimits.auth, {
  skipSuccessfulRequests: process.env.RL_AUTH_COUNT_SUCCESS !== 'true',
});

export const testCaseLimiter = buildLimiter('test-case', env.rateLimits.testCases);
export const executionLimiter = buildLimiter('execution', env.rateLimits.executions);
export const analyticsLimiter = buildLimiter('analytics', env.rateLimits.analytics);
export const generalLimiter = buildLimiter('api', env.rateLimits.general);
