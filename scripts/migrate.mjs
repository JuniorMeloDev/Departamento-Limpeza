import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL.');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(1507490224)');
  await client.query(`
    CREATE TABLE IF NOT EXISTS limpeza_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const directory = new URL('../db/', import.meta.url);
  const files = (await readdir(directory)).filter((name) => /^\d+-.*\.sql$/.test(name)).sort();
  const { rows } = await client.query('SELECT name FROM limpeza_migrations');
  const applied = new Set(rows.map(({ name }) => name));
  const pending = files.filter((name) => !applied.has(name));
  for (const name of pending) {
    await client.query(await readFile(new URL(name, directory), 'utf8'));
    await client.query('INSERT INTO limpeza_migrations (name) VALUES ($1)', [name]);
  }
  await client.query('COMMIT');
  console.log(pending.length ? `Migrações aplicadas: ${pending.join(', ')}` : 'Banco já atualizado.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
