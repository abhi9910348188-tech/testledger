import pg from 'pg';
import env from './env.js';

// Return BIGINT/COUNT(*) results as JS numbers instead of strings.
// Safe here because none of our counts get anywhere near 2^53.
pg.types.setTypeParser(20, (val) => Number.parseInt(val, 10));
pg.types.setTypeParser(1700, (val) => Number.parseFloat(val));

const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: env.databaseSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30_000,
});

pool.on('error', (err) => {
  console.error('[db] idle client error', err.message);
});

export const query = (text, params) => pool.query(text, params);

/**
 * Runs `work` inside a transaction. The callback receives a client that
 * must be used for every query that should be part of the transaction.
 */
export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export default pool;
