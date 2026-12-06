import 'server-only';
import pg from 'pg';

let pool;

export function db() {
  if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL.');
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 8000,
  });
  return pool;
}

export async function transaction(run) {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
