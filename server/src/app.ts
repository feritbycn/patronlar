import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyRequest } from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import type pg from 'pg';
import { CITIES, CONFIG_VERSION, GameError, LOGOS, dayOf, needsSettle, newAggregate, requireFeature, runAction, settle, validName, view } from '@ps/game';
import { Auth } from './auth.ts';
import { PgStore } from './pg-store.ts';

export interface AppOpts { pool: pg.Pool; origins?: string[]; now?: () => number; logger?: boolean; rateMax?: number; authRateMax?: number; trustProxy?: boolean }

export async function buildApp(o: AppOpts) {
  const now = o.now ?? Date.now;
  const store = new PgStore(o.pool), auth = new Auth(o.pool);
  const app = Fastify({
    bodyLimit: 16 * 1024,
    trustProxy: o.trustProxy ?? false,
    logger: o.logger ? { redact: ['req.headers.authorization', 'req.headers.cookie'] } : false,
  });
  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:'], styleSrc: ["'self'", "'unsafe-inline'"], connectSrc: ["'self'"], upgradeInsecureRequests: null } } });
  await app.register(cors, { origin: o.origins ?? [], methods: ['GET', 'POST'], allowedHeaders: ['authorization', 'content-type', 'idempotency-key'] });
  await app.register(rateLimit, { max: o.rateMax ?? 240, timeWindow: 60_000, errorResponseBuilder: () => Object.assign(new GameError('RATE_LIMITED', 429), { statusCode: 429 }) });

  app.setErrorHandler((e, req, rep) => {
    if (e instanceof GameError) return rep.code(e.status).send({ error: e.code, ...(e.data ? { data: e.data } : {}) });
    const x = e as { validation?: unknown; statusCode?: number };
    if (x.validation || (x.statusCode && x.statusCode < 500)) return rep.code(x.statusCode ?? 400).send({ error: 'INVALID_INPUT' });
    req.log.error(e);
    return rep.code(500).send({ error: 'SERVER_ERROR' });
  });

  const bearer = (r: FastifyRequest) => /^Bearer (\S+)$/.exec(r.headers.authorization ?? '')?.[1];
  const me = (r: FastifyRequest) => auth.userOf(bearer(r));

  app.get('/health', async () => ({ ok: true }));
  app.get('/ready', async () => { await o.pool.query('SELECT 1'); return { ok: true, config: CONFIG_VERSION }; });

  const cred = { type: 'object', required: ['username', 'password'], additionalProperties: false, properties: { username: { type: 'string', pattern: '^[A-Za-z0-9_.]{3,20}$' }, password: { type: 'string', minLength: 8, maxLength: 128 } } };
  const slow = { rateLimit: { max: o.authRateMax ?? 10, timeWindow: 60_000 } };
  type Cred = { username: string; password: string };
  app.post<{ Body: Cred }>('/api/auth/register', { schema: { body: cred }, config: slow }, (r) => auth.register(r.body.username, r.body.password));
  app.post<{ Body: Cred }>('/api/auth/login', { schema: { body: cred }, config: slow }, (r) => auth.login(r.body.username, r.body.password));
  app.post('/api/auth/logout', async (r) => { const t = bearer(r); if (t) await auth.logout(t); return { ok: true }; });
  app.post('/api/auth/logout-all', async (r) => { await auth.logoutAll(await me(r)); return { ok: true }; });

  app.post<{ Body: { name: string; company: string; logo: number; cityId: string } }>('/api/company', {
    schema: { body: { type: 'object', required: ['name', 'company', 'logo', 'cityId'], additionalProperties: false, properties: { name: { type: 'string' }, company: { type: 'string' }, logo: { type: 'integer', minimum: 0, maximum: LOGOS.length - 1 }, cityId: { type: 'string' } } } },
  }, async (r) => {
    const id = await me(r), b = r.body;
    const name = validName(b.name, 2, 20), company = validName(b.company, 2, 24);
    if (!CITIES.find((c) => c.id === b.cityId)?.active) throw new GameError('CITY_CLOSED', 403);
    const g = newAggregate(id, name, company, b.logo, b.cityId, now(), randomUUID);
    await store.create(g);
    return { state: view(g, now()) };
  });

  /** Okuma: yalnız ilerleyecek bir şey varsa yazar. */
  app.get('/api/state', async (r) => {
    const id = await me(r);
    return store.withPlayer(id, (g) => {
      const t = Math.max(now(), g.player.lastSeen);
      if (needsSettle(g, t)) settle(g, t, randomUUID);
      return { state: view(g, t) };
    });
  });
  app.post<{ Params: { name: string }; Body: Record<string, unknown> }>('/api/actions/:name', async (r) => {
    const id = await me(r);
    const key = r.headers['idempotency-key'];
    if (typeof key !== 'string' || !/^[\w-]{8,64}$/.test(key)) throw new GameError('IDEMPOTENCY_KEY_REQUIRED', 400);
    const body = r.body && typeof r.body === 'object' ? r.body : {};
    return store.withPlayer(id, (g) => runAction(g, r.params.name, body, now(), randomUUID), { key, name: r.params.name });
  });
  app.get<{ Querystring: { businessId?: string; days?: number } }>('/api/report', {
    schema: { querystring: { type: 'object', properties: { businessId: { type: 'string', format: 'uuid' }, days: { type: 'integer', minimum: 1, maximum: 90, default: 7 } } } },
  }, async (r) => ({ days: await store.days(await me(r), r.query.businessId ?? null, dayOf(now() - ((r.query.days ?? 7) - 1) * 86_400_000)) }));
  app.get<{ Querystring: { limit?: number } }>('/api/ledger', {
    schema: { querystring: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 } } } },
  }, async (r) => ({ items: await store.ledger(await me(r), r.query.limit ?? 50) }));
  /** Henüz yazılmamış bölümler: seviye yetmezse 403, yeterse açıkça 501. */
  app.get<{ Params: { id: string } }>('/api/features/:id', async (r) => {
    const id = await me(r);
    return store.withPlayer(id, (g) => { requireFeature(g.player, r.params.id); return { ok: true }; });
  });
  return { app, auth, store };
}
