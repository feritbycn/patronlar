import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import { buildApp } from './app.ts';
import { makePool, migrate } from './db.ts';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL tanımlı değil'); process.exit(1); }
const pool = makePool(url);
await migrate(pool);
const { app, auth } = await buildApp({
  pool, logger: true, trustProxy: process.env.TRUST_PROXY === '1',
  origins: (process.env.APP_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean),
});
const web = resolve(process.env.WEB_DIR ?? '../client/dist');
if (existsSync(web)) await app.register(fastifyStatic, { root: web });
const clean = setInterval(() => auth.cleanup().catch((e: unknown) => app.log.error(e)), 3_600_000);
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 3000) });
for (const s of ['SIGINT', 'SIGTERM'] as const)
  process.once(s, async () => { clearInterval(clean); await app.close(); await pool.end(); process.exit(0); });
