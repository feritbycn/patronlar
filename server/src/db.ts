import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
export function makePool(url: string) {
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL ?? 10) });
  // Boştaki bağlantı koparsa (veritabanı yeniden başlarsa) süreç çökmesin.
  pool.on('error', (e) => console.error('db idle connection error:', e.message));
  return pool;
}

/** Sıralı SQL geçişleri; danışma kilidi iki örneğin aynı anda çalıştırmasını önler. */
export async function migrate(pool: pg.Pool) {
  const dir = join(here, '..', 'migrations');
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(727001)');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migration (name TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now())');
    const done = new Set((await c.query('SELECT name FROM schema_migration')).rows.map((r) => r.name));
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try {
        await c.query(readFileSync(join(dir, f), 'utf8'));
        await c.query('INSERT INTO schema_migration(name) VALUES ($1)', [f]);
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK'); throw e; }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock(727001)').catch(() => {});
    c.release();
  }
}
