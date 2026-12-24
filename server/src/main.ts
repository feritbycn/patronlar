import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import { readFileSync } from 'node:fs';
import { buildApp } from './app.ts';
import { scanRisks } from './admin/risk.ts';
import { makePool, migrate } from './db.ts';
import { loadPlayer, savePlayer } from './pg-store.ts';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL tanımlı değil'); process.exit(1); }
const pool = makePool(url);
await migrate(pool);
const secret = process.env.ADMIN_SECRET ?? '';
if (secret && secret.length < 32) { console.error('ADMIN_SECRET en az 32 karakter olmalı'); process.exit(1); }
const version = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version as string;
const { app, auth, live, cleanAdmin } = await buildApp({
  pool, logger: true, version,
  admin: secret ? { secret, secure: process.env.ADMIN_INSECURE_COOKIE !== '1', backupDir: process.env.BACKUP_DIR || undefined, databaseUrl: url, origins: (process.env.ADMIN_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean) } : undefined, trustProxy: process.env.TRUST_PROXY === '1',
  origins: (process.env.APP_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean),
});
const timers: NodeJS.Timeout[] = [];
async function fill(id: string) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const g = await loadPlayer(c, id), b = structuredClone(g); await savePlayer(c, g, b, null); await c.query('COMMIT'); } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
const web = resolve(process.env.WEB_DIR ?? '../client/dist');
if (existsSync(web)) await app.register(fastifyStatic, { root: web });
const panel = resolve(process.env.ADMIN_WEB_DIR ?? '../admin/dist');
if (secret && existsSync(panel)) {
  await app.register(fastifyStatic, { root: panel, prefix: '/admin/', decorateReply: false });
  app.get('/admin', (_r, rep) => rep.redirect('/admin/'));
} else app.log.warn('Yönetim paneli kapalı: ADMIN_SECRET veya admin/dist yok');
// Eski sürümden gelen oyuncuların özet sütunlarını doldur.
void (async () => { for (const r of (await pool.query('SELECT id FROM player WHERE level IS NULL')).rows) await pool.query('SELECT 1').then(() => fill(r.id)).catch((e: unknown) => app.log.error(e)); })();
const every = (ms: number, f: () => Promise<unknown>) => { const i = setInterval(() => f().catch((e: unknown) => app.log.error(e)), ms); timers.push(i); };
every(15_000, () => live.reload());
every(300_000, () => scanRisks(pool, Date.now()));
every(3_600_000, () => cleanAdmin());
const clean = setInterval(() => auth.cleanup().catch((e: unknown) => app.log.error(e)), 3_600_000);
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 3000) });
for (const s of ['SIGINT', 'SIGTERM'] as const)
  process.once(s, async () => { clearInterval(clean); timers.forEach(clearInterval); await app.close(); await pool.end(); process.exit(0); });
