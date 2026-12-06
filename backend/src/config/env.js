import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const nodeEnv = process.env.NODE_ENV || 'development';

const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: toInt(process.env.PORT, 4000),

  databaseUrl:
    process.env.DATABASE_URL ||
    (nodeEnv === 'test'
      ? 'postgres://localhost:5432/testledger_test'
      : 'postgres://localhost:5432/testledger'),
  databaseSsl: process.env.DATABASE_SSL === 'true',

  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',

  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenDays: toInt(process.env.REFRESH_TOKEN_DAYS, 7),

  // Render sets RENDER_EXTERNAL_URL automatically, so no CORS setup is needed there
  clientUrl: process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173',

  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  maxUploadMb: toInt(process.env.MAX_UPLOAD_MB, 5),

  // TTLs (seconds) - values come straight from the assignment brief
  cacheTtl: {
    analytics: 15 * 60,
    suites: 30 * 60,
    projects: 60 * 60,
  },

  rateLimits: {
    auth: { windowMs: 15 * 60 * 1000, limit: toInt(process.env.RL_AUTH, 5) },
    testCases: { windowMs: 60 * 60 * 1000, limit: toInt(process.env.RL_TESTCASES, 100) },
    executions: { windowMs: 60 * 60 * 1000, limit: toInt(process.env.RL_EXECUTIONS, 200) },
    analytics: { windowMs: 60 * 60 * 1000, limit: toInt(process.env.RL_ANALYTICS, 50) },
    general: { windowMs: 15 * 60 * 1000, limit: toInt(process.env.RL_GENERAL, 1000) },
  },

  smtp: {
    host: process.env.SMTP_HOST,
    port: toInt(process.env.SMTP_PORT, 587),
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || 'TestLedger <no-reply@testledger.dev>',
  },
};

if (env.isProd && env.jwtSecret === 'dev-only-secret-change-me') {
  throw new Error('JWT_SECRET must be set in production');
}

export default env;
