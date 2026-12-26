import pg from 'pg';
let pool;
export function database() {
  if (!process.env.DATABASE_URL)
    throw new Error('DATABASE_URL is required. Operational storage has no Blob fallback.');
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    application_name: 'ligera-signage',
  });
  return pool;
}
export const query = (...args) => database().query(...args);
export async function closeDatabase() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

