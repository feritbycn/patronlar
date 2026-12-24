import { createHash, randomUUID } from 'node:crypto';
import Fastify, { type FastifyRequest } from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import type pg from 'pg';
import * as G from '@ps/game';
import { CITIES, GameError, LOGOS, configVersion, dayOf, needsSettle, newAggregate, requireFeature, runAction, settle, useConfigAt, validName, view } from '@ps/game';
import { Auth } from './auth.ts';
import { PgStore, loadPlayer, savePlayer } from './pg-store.ts';
import { Live } from './live.ts';
import { Abuse } from './admin/risk.ts';
import { adminRoutes } from './admin/routes.ts';

export interface AppOpts { pool: pg.Pool; origins?: string[]; now?: () => number; logger?: boolean; rateMax?: number; authRateMax?: number; trustProxy?: number; version?: string;
  /** Yönetim paneli yalnız ADMIN_SECRET tanımlıysa açılır. */
  admin?: { secret: string; secure: boolean; backupDir?: string; databaseUrl?: string; origins?: string[] } }

export async function buildApp(o: AppOpts) {
  const now = o.now ?? Date.now;
  const cleaners: (() => Promise<unknown>)[] = [];
  const store = new PgStore(o.pool), auth = new Auth(o.pool, now), live = new Live(o.pool), abuse = new Abuse(o.pool);
  await live.reload();
  const times: number[] = [], who = new WeakMap<FastifyRequest, string>();
  const app = Fastify({
    bodyLimit: 16 * 1024,
    // Vekil sayısı: yalnız en yakın vekilin eklediği adrese güvenilir, oyuncunun uydurduğu başlığa değil.
    trustProxy: o.trustProxy ? (_adres: string, sira: number) => sira < o.trustProxy! : false,
    logger: o.logger ? { redact: ['req.headers.authorization', 'req.headers.cookie'] } : false,
  });
  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:'], styleSrc: ["'self'", "'unsafe-inline'"], connectSrc: ["'self'"], upgradeInsecureRequests: null } } });
  await app.register(cors, { origin: o.origins ?? [], methods: ['GET', 'POST'], allowedHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-app-version'] });
  await app.register(rateLimit, { max: o.rateMax ?? 240, timeWindow: 60_000,
    // Soketle bağlanan hostinglerde adres boş gelebilir; o zaman oturuma göre say.
    keyGenerator: (r) => r.ip ?? r.headers.authorization ?? 'yerel', errorResponseBuilder: () => Object.assign(new GameError('RATE_LIMITED', 429), { statusCode: 429 }) });

  app.setErrorHandler((e, req, rep) => {
    const pid = who.get(req);
    if (pid && e instanceof GameError && ['IDEMPOTENCY_CONFLICT', 'INVALID_INPUT', 'LEVEL_LOCKED', 'NOT_FOUND'].includes(e.code)) void abuse.hit(pid, 'istek', e.code, now());
    if (e instanceof GameError) return rep.code(e.status).send({ error: e.code, ...(e.data ? { data: e.data } : {}) });
    const x = e as { validation?: unknown; statusCode?: number };
    if (x.validation || (x.statusCode && x.statusCode < 500)) return rep.code(x.statusCode ?? 400).send({ error: 'INVALID_INPUT' });
    req.log.error(e);
    void o.pool.query('INSERT INTO server_error(at,method,route,message) VALUES ($1,$2,$3,$4)', [now(), req.method, req.routeOptions.url ?? '', String((e as Error).message).slice(0, 500)]).catch(() => {});
    return rep.code(500).send({ error: 'SERVER_ERROR' });
  });

  const bearer = (r: FastifyRequest) => /^Bearer (\S+)$/.exec(r.headers.authorization ?? '')?.[1];
  /** Kimlik + tam hesap yasağı. Kısmi cezalar ilgili işlemde denetlenir. */
  const session = async (r: FastifyRequest) => { const s = await auth.userOf(bearer(r)); who.set(r, s.id); return s; };
  const full = async (r: FastifyRequest) => {
    const s = await session(r), b = s.bans.find((x) => x.type === 'hesap');
    if (b) {
      const a = (await o.pool.query('SELECT status, reply FROM appeal WHERE sanction_id=$1', [b.id])).rows[0];
      throw new GameError('BANNED', 403, { id: b.id, reason: b.reason, endsAt: b.endsAt, appeal: a ?? null });
    }
    return s;
  };
  const me = async (r: FastifyRequest) => (await full(r)).id;
  const restrict = (bans: { type: string; reason: string; endsAt: number | null }[], action: string) => {
    const t = ['upgrade', 'openBusiness'].includes(action) ? 'gelistirme' : ['claimQuest', 'promo'].includes(action) ? 'odul' : null, b = t && bans.find((x) => x.type === t);
    if (b) throw new GameError('RESTRICTED', 403, { reason: b.reason, endsAt: b.endsAt });
  };
  // Bağlantı adresi ham saklanmaz; çok hesap işareti için tuzlu özeti tutulur.
  const trace = (r: FastifyRequest) => (o.admin ? createHash('sha256').update(`ip:${o.admin.secret}:${r.ip}`).digest('hex').slice(0, 12) : null);
  const logged = async (r: FastifyRequest, kind: string, x: { token: string; userId: string }) => { await o.pool.query('INSERT INTO login_event(user_id,at,kind,ip_hash) VALUES ($1,$2,$3,$4)', [x.userId, now(), kind, trace(r)]); return { token: x.token }; };

  app.addHook('onRequest', async (r) => {
    if (r.url.startsWith('/api/') && !r.url.startsWith('/api/meta')) live.gate(r.headers['x-app-version'] as string | undefined);
  });
  app.addHook('onResponse', async (r, rep) => { if (r.url.startsWith('/api/')) { times.push(rep.elapsedTime); if (times.length > 1000) times.shift(); } });
  if (o.admin) await app.register(async (sub) => { const a = await adminRoutes(sub, { pool: o.pool, live, now, times, version: o.version ?? '', secret: o.admin!.secret, secure: o.admin!.secure, backupDir: o.admin!.backupDir, databaseUrl: o.admin!.databaseUrl, origins: o.admin!.origins, loginMax: o.authRateMax }); cleaners.push(a.cleanup); }, { prefix: '/admin/api' });

  /** İstemcinin açılışta okuduğu genel bilgiler; gizli veri içermez. */
  app.get('/api/meta', async () => {
    const s = live.settings, r = useConfigAt(now());
    return { version: r.version, data: r.version ? r.data : null, maintenance: s.maintenance, registration: s.registration, minVersion: s.minVersion, latestVersion: s.latestVersion, disabled: s.disabled };
  });

  app.get('/health', async () => ({ ok: true }));
  app.get('/ready', async () => { await o.pool.query('SELECT 1'); return { ok: true, config: configVersion() }; });

  const cred = { type: 'object', required: ['username', 'password'], additionalProperties: false, properties: { username: { type: 'string', pattern: '^[A-Za-z0-9_.]{3,20}$' }, password: { type: 'string', minLength: 8, maxLength: 128 } } };
  const slow = { rateLimit: { max: o.authRateMax ?? 10, timeWindow: 60_000 } };
  type Cred = { username: string; password: string };
  app.post<{ Body: Cred }>('/api/auth/register', { schema: { body: cred }, config: slow }, async (r) => { if (!live.settings.registration) throw new GameError('REGISTRATION_CLOSED', 403); return logged(r, 'kayit', await auth.register(r.body.username, r.body.password)); });
  app.post<{ Body: Cred }>('/api/auth/login', { schema: { body: cred }, config: slow }, async (r) => logged(r, 'giris', await auth.login(r.body.username, r.body.password)));
  app.post('/api/auth/logout', async (r) => { const t = bearer(r); if (t) await auth.logout(t); return { ok: true }; });
  app.post('/api/auth/logout-all', async (r) => { await auth.logoutAll(await me(r)); return { ok: true }; });

  app.post<{ Body: { name: string; company: string; logo: number; cityId: string } }>('/api/company', {
    schema: { body: { type: 'object', required: ['name', 'company', 'logo', 'cityId'], additionalProperties: false, properties: { name: { type: 'string' }, company: { type: 'string' }, logo: { type: 'integer', minimum: 0, maximum: LOGOS.length - 1 }, cityId: { type: 'string' } } } },
  }, async (r) => {
    const id = await me(r), b = r.body;
    const name = validName(b.name, 2, 20), company = validName(b.company, 2, 24);
    if (!CITIES.find((c) => c.id === b.cityId)?.active) throw new GameError('CITY_CLOSED', 403);
    useConfigAt(now());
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
    const { id, bans } = await full(r);
    const key = r.headers['idempotency-key'];
    if (typeof key !== 'string' || !/^[\w-]{8,64}$/.test(key)) throw new GameError('IDEMPOTENCY_KEY_REQUIRED', 400);
    live.checkSwitch(r.params.name);
    restrict(bans, r.params.name);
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
  /* ---- Gelen kutusu, ödül kodu, itiraz ---- */
  app.get('/api/inbox', async (r) => {
    const id = await me(r), t = now();
    const rows = (await o.pool.query(`SELECT n.id, n.title, n.body, n.category, n.starts_at, d.read_at FROM announcement n JOIN player p ON p.id=$1 LEFT JOIN announcement_read d ON d.announcement_id=n.id AND d.player_id=p.id
      WHERE n.cancelled_at IS NULL AND n.starts_at<=$2 AND (n.ends_at IS NULL OR n.ends_at>$2) AND n.starts_at>p.created_at-604800000 AND (n.audience='herkes' OR (n.audience='oyuncu' AND n.player_id=p.id) OR (n.audience='seviye' AND COALESCE(p.level,1) BETWEEN n.min_level AND n.max_level)) ORDER BY n.starts_at DESC LIMIT 50`, [id, t])).rows;
    if (rows.length) await o.pool.query('INSERT INTO announcement_read(announcement_id,player_id,delivered_at) SELECT unnest($1::uuid[]),$2,$3 ON CONFLICT DO NOTHING', [rows.map((x) => x.id), id, t]);
    const warn = (await o.pool.query('SELECT id, type, reason, created_at, ends_at, revoked_at FROM sanction WHERE player_id=$1 ORDER BY created_at DESC LIMIT 20', [id])).rows;
    return { items: rows.map((x) => ({ id: x.id, title: x.title, body: x.body, category: x.category, at: Number(x.starts_at), read: !!x.read_at })), sanctions: warn.map((x) => ({ id: x.id, type: x.type, reason: x.reason, at: Number(x.created_at), endsAt: x.ends_at && Number(x.ends_at), revoked: !!x.revoked_at })) };
  });
  app.post('/api/inbox/read', async (r) => { await o.pool.query('UPDATE announcement_read SET read_at=$2 WHERE player_id=$1 AND read_at IS NULL', [await me(r), now()]); return { ok: true }; });
  app.post<{ Body: { id: string; text: string } }>('/api/appeal', { schema: { body: { type: 'object', required: ['id', 'text'], additionalProperties: false, properties: { id: { type: 'string', format: 'uuid' }, text: { type: 'string', minLength: 10, maxLength: 1000 } } } } }, async (r) => {
    const { id } = await session(r); // yasaklı oyuncu da itiraz edebilir
    const x = await o.pool.query('INSERT INTO appeal(id,sanction_id,player_id,text,at) SELECT $1, s.id, s.player_id, $4, $5 FROM sanction s WHERE s.id=$2 AND s.player_id=$3 AND s.revoked_at IS NULL ON CONFLICT (sanction_id) DO NOTHING', [randomUUID(), r.body.id, id, r.body.text.trim(), now()]);
    if (!x.rowCount) throw new GameError('APPEAL_EXISTS', 409);
    return { ok: true };
  });
  app.post<{ Body: { code: string } }>('/api/promo', { config: { rateLimit: { max: 10, timeWindow: 60_000 } }, schema: { body: { type: 'object', required: ['code'], additionalProperties: false, properties: { code: { type: 'string', maxLength: 40 } } } } }, async (r) => {
    const { id, bans } = await full(r), t = now(), code = r.body.code.trim().toLocaleUpperCase('en').replace(/İ/g, 'I');
    live.checkSwitch('promo'); restrict(bans, 'promo');
    try {
      return await store.tx(async (c) => {
        const g = await loadPlayer(c, id), before = structuredClone(g), at = Math.max(t, g.player.lastSeen);
        const p = (await c.query('SELECT * FROM promo_code WHERE code=$1 FOR UPDATE', [code])).rows[0];
        if (!p || !p.active || Number(p.starts_at) > t || (p.player_id && p.player_id !== id)) throw new GameError('PROMO_INVALID', 404);
        if (p.ends_at && Number(p.ends_at) <= t) throw new GameError('PROMO_EXPIRED', 409);
        settle(g, at, randomUUID);
        const lv = G.playerLevel(g.player);
        if (lv < p.min_level || lv > p.max_level) throw new GameError('PROMO_LEVEL', 403, { min: p.min_level, max: p.max_level });
        const tx = randomUUID();
        if (!(await c.query('INSERT INTO promo_use VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [p.id, id, t, tx])).rowCount) throw new GameError('PROMO_USED', 409);
        if (p.max_uses !== null && p.uses >= p.max_uses) throw new GameError('PROMO_EXPIRED', 409);
        await c.query('UPDATE promo_code SET uses=uses+1 WHERE id=$1', [p.id]);
        const usd = Number(p.usd), gold = Number(p.gold), gem = Number(p.gem);
        G.post(g, at, tx, 'kod_odulu', 'kod', null, [['sys:hibe', -usd], [G.acc.usd(id), usd], ['sys:altin:kod', -gold], [G.acc.gold(id), gold], ['sys:elmas:kod', -gem], [G.acc.gem(id), gem]]);
        g.player.bonusExp += Number(p.exp);
        const state = view(g, at);
        await savePlayer(c, g, before, null);
        return { reward: { usd, gold, gem, exp: Number(p.exp) }, state };
      });
    } catch (e) { if (e instanceof GameError && e.code === 'PROMO_INVALID') void abuse.hit(id, 'kod', e.code, t); throw e; }
  });
  return { app, auth, store, live, cleanAdmin: () => Promise.all(cleaners.map((f) => f())) };
}
