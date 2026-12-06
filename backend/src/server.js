import env from './config/env.js';
import pool from './config/db.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { createApp } from './app.js';

async function start() {
  await pool.query('SELECT 1'); // fail fast if the database is unreachable
  await connectRedis();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`TestLedger API listening on http://localhost:${env.port} (${env.nodeEnv})`);
    console.log(`Swagger docs at http://localhost:${env.port}/api/docs`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectRedis();
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
