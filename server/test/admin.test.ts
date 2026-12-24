import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type pg from 'pg';
import * as G from '@ps/game';
import { buildApp } from '../src/app.ts';
import { makePool, migrate } from '../src/db.ts';
import { ROLES, createAdmin, totp } from '../src/admin/core.ts';
import { scanRisks } from '../src/admin/risk.ts';

const BASE = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/postgres';
const DB = 'ps_admin_' + process.pid;
let root: pg.Pool, pool: pg.Pool, B: Awaited<ReturnType<typeof buildApp>>, url = '', dir = '';
let clock = Date.now();
before(async () => {
  root = makePool(BASE); await root.query(`CREATE DATABASE ${DB}`);
  const u = new URL(BASE); u.pathname = '/' + DB; url = u.href; pool = makePool(url); await migrate(pool);
  dir = await mkdtemp(join(tmpdir(), 'ps-'));
  B = await buildApp({ pool, now: () => clock, rateMax: 1e6, authRateMax: 1e6, version: '9.9.9', admin: { secret: 'x'.repeat(40), secure: true, backupDir: dir, databaseUrl: url, origins: ['https://izinli.example'] } });
});
after(async () => { await B.app.close(); await pool.end(); await new Promise((r) => setTimeout(r, 200)); await root.query(`DROP DATABASE ${DB}`); await root.end(); G.setConfigTimeline([]); G.useConfigAt(0); });

type R = { status: number; body: any; cookie?: string; raw: Buffer; headers: Record<string, unknown> };
async function http(method: 'GET' | 'POST', path: string, h: Record<string, string> = {}, body?: unknown): Promise<R> {
  const r = await B.app.inject({ method, url: path, payload: body as object, headers: h });
  let j: unknown = null; try { j = r.json(); } catch { /* dosya */ }
  return { status: r.statusCode, body: j, cookie: String(r.headers['set-cookie'] ?? '').split(';')[0], raw: r.rawPayload, headers: r.headers };
}
class Adm {
  cookie = ''; secret = ''; name: string; id = '';
  constructor(name: string) { this.name = name; }
  get = (p: string) => http('GET', '/admin/api' + p, { cookie: this.cookie });
  post = (p: string, b: object = {}, h: object = {}) => http('POST', '/admin/api' + p, { cookie: this.cookie, 'x-panel': '1', ...h }, b);
  op = (op: string, b: object = {}, key: string = randomUUID()) => this.post('/ops/' + op, { reason: 'Test gerekçesi', ...b }, { 'idempotency-key': key });
}
async function admin(name: string, role: string) {
  const a = new Adm(name), c = await createAdmin(pool, name, role, ROLES[role].perms, clock); a.id = c.id;
  const l = await a.post('/login', { username: name, password: c.password }); assert.equal(l.body.stage, 'setup'); a.cookie = l.cookie!; a.secret = l.body.secret;
  assert.equal((await a.get('/me')).status, 401, 'ikinci adım bitmeden panel açılmaz');
  const s = await a.post('/second', { code: totp(a.secret, Math.floor(clock / 30_000)), newPassword: 'uzun-yeni-parola-1' }); assert.equal(s.status, 200, JSON.stringify(s.body)); a.cookie = s.cookie!;
  return a;
}
let n = 0;
async function player() {
  const u = 'oyn' + ++n, { token } = (await http('POST', '/api/auth/register', {}, { username: u, password: 'parola-12345' })).body, h = { authorization: 'Bearer ' + token };
  const id = (await http('POST', '/api/company', h, { name: 'Can', company: 'Firma ' + n, logo: 1, cityId: '34' })).body.state.player.id as string;
  const act = (name: string, b: object = {}) => http('POST', '/api/actions/' + name, { ...h, 'idempotency-key': randomUUID() }, b);
  const biz = (await act('openBusiness', { sector: 'market', districtId: '34-umraniye', name: 'Dükkân' })).body.result.businessId as string;
  return { id, h, u, act, biz, state: () => http('GET', '/api/state', h) };
}
let O: Adm, E: Adm, M: Adm;

test('Giriş: 2 aşama, kod tekrar kullanılamaz, kilitlenme, oturum süresi', async () => {
  O = await admin('sahip1', 'sahip'); E = await admin('ekonomi1', 'ekonomi'); M = await admin('mod1', 'moderator');
  const x = new Adm('sahip1');
  assert.equal((await x.post('/login', { username: 'sahip1', password: 'yanlis-parola' })).status, 401);
  const l = await x.post('/login', { username: 'sahip1', password: 'uzun-yeni-parola-1' }); x.cookie = l.cookie!; assert.equal(l.body.stage, 'totp'); assert.equal(l.body.secret, undefined);
  assert.equal((await x.post('/second', { code: totp(O.secret, Math.floor(clock / 30_000)) })).status, 401, 'aynı kod ikinci kez geçmez');
  clock += 60_000;
  assert.equal((await x.post('/second', { code: totp(O.secret, Math.floor(clock / 30_000)) })).status, 200);
  const y = await admin('kilit1', 'destek');
  for (let i = 0; i < 5; i++) await y.post('/login', { username: 'kilit1', password: 'yanlis-parola' });
  assert.equal((await y.post('/login', { username: 'kilit1', password: 'uzun-yeni-parola-1' })).body.error, 'ADMIN_LOCKED');
  clock += 31 * 60_000; assert.equal((await y.get('/me')).status, 401, 'boşta kalan oturum kapanır');
  for (const a of [O, E, M]) { const r = await a.post('/login', { username: a.name, password: 'uzun-yeni-parola-1' }); a.cookie = r.cookie!; a.cookie = (await a.post('/second', { code: totp(a.secret, Math.floor(clock / 30_000)) })).cookie!; assert.equal((await a.get('/me')).status, 200); }
  const dump = JSON.stringify((await pool.query('SELECT * FROM admin_user')).rows); assert.ok(!dump.includes(O.secret), 'doğrulama anahtarı şifreli saklanır');
});

test('Vekil arkasında istek sınırı uydurma adresle aşılamaz', async () => {
  const x = await buildApp({ pool, trustProxy: 1, authRateMax: 3 }), st: number[] = [];
  for (let i = 0; i < 5; i++) st.push((await x.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'yokyok', password: 'parola-12345' }, headers: { 'x-forwarded-for': `10.0.0.${i}, 203.0.113.7` } })).statusCode);
  assert.deepEqual(st, [401, 401, 401, 429, 429]);
  await x.app.close();
});

test('İstek güvenliği: çerezsiz, başlıksız ve başka kaynaktan istek reddedilir; oyuncu jetonu işe yaramaz', async () => {
  const p = await player();
  assert.equal((await http('GET', '/admin/api/dashboard', p.h)).status, 401);
  assert.equal((await http('POST', '/admin/api/ops/player.adjust', { cookie: O.cookie }, {})).status, 403);
  assert.equal((await O.post('/ops/notice.cancel', {}, { origin: 'https://kotu.example' })).status, 403);
  assert.equal((await O.post('/ops/notice.cancel', {}, { origin: 'null' })).status, 403);
  assert.notEqual((await O.post('/ops/notice.cancel', {}, { origin: 'https://izinli.example' })).status, 403);
  for (const path of ['/dashboard', '/list/players', '/config', '/system', '/settings', '/admins', '/approvals', '/list/audit', '/players/' + p.id]) assert.equal((await http('GET', '/admin/api' + path)).status, 401, path);
});

test('Yetki sınırları sunucuda: moderatör ceza verir, para veremez; ekonomi yetki değiştiremez', async () => {
  const p = await player();
  assert.equal((await M.op('player.adjust', { playerId: p.id, currency: 'usd', amount: 100 })).status, 403);
  assert.equal((await M.op('sanction.add', { playerId: p.id, type: 'uyari' })).status, 200);
  assert.equal((await E.op('admin.update', { id: O.id, role: 'izleyici' })).status, 403);
  assert.equal((await E.op('sanction.add', { playerId: p.id, type: 'hesap' })).status, 403);
  assert.equal((await M.get('/list/audit')).status, 403); assert.equal((await M.get('/export/players')).status, 403);
  const all = Object.keys((await import('../src/admin/ops.ts')).OPS);
  const v = await admin('izle1', 'izleyici');
  for (const k of all) assert.equal((await v.op(k, {})).status, 403, k);
  assert.ok((await O.get('/list/audit?filter=basarisiz')).body.total >= all.length, 'yetkisiz denemeler kayda geçer');
});

test('Bakiye: defterden ekleme ve çıkarma, gerekçe, tekrar koruması, eksiye düşmeme; ciro ve deneyim sayılmaz', async () => {
  const p = await player(), s0 = (await p.state()).body.state;
  const key = randomUUID(), r = await E.op('player.adjust', { playerId: p.id, currency: 'usd', amount: 10_000_00 }, key);
  assert.deepEqual([r.status, r.body.result.after - r.body.result.before], [200, 10_000_00]);
  assert.equal((await E.op('player.adjust', { playerId: p.id, currency: 'usd', amount: 10_000_00 }, key)).body.error, 'ALREADY_DONE');
  assert.equal((await E.op('player.adjust', { playerId: p.id, currency: 'usd', amount: 5, reason: '' })).status, 400);
  assert.equal((await E.op('player.adjust', { playerId: p.id, currency: 'usd', amount: -90_000_00 })).status, 400);
  for (const [c, a] of [['gold', 50], ['gem', 5], ['usd', -500_00]] as const) assert.equal((await E.op('player.adjust', { playerId: p.id, currency: c, amount: a })).status, 200);
  const s = (await p.state()).body.state;
  assert.deepEqual([s.balances.usd - s0.balances.usd, s.balances.gold, s.balances.gem], [9_500_00, 50, 5]);
  assert.deepEqual([s.player.salesTotal, s.player.level], [s0.player.salesTotal, s0.player.level]);
  const same = randomUUID(), rs = await Promise.all([1, 2, 3, 4].map(() => E.op('player.adjust', { playerId: p.id, currency: 'gold', amount: 7 }, same)));
  assert.equal(rs.filter((x) => x.status === 200).length, 1); assert.equal((await p.state()).body.state.balances.gold, 57);
  const tx = (await O.get(`/list/ledger?player=${p.id}&filter=yonetici&size=50`)).body.rows.find((x: any) => x.amount === 50);
  assert.equal((await E.op('player.reverseTx', { txId: tx.id })).status, 200);
  assert.equal((await E.op('player.reverseTx', { txId: tx.id })).status, 400, 'iki kez geri alınmaz');
  assert.equal((await p.state()).body.state.balances.gold, 7);
  const log = (await O.get(`/list/audit?player=${p.id}&filter=bakiye&size=50`)).body.rows.find((x: any) => x.id === key);
  assert.deepEqual([log.admin_name, log.reason, log.after.usd - log.before.usd], ['ekonomi1', 'Test gerekçesi', 10_000_00]);
});

test('Büyük tutar ikinci yöneticinin onayını bekler; kendi isteğini onaylayamaz', async () => {
  const p = await player(), big = { playerId: p.id, currency: 'usd', amount: 200_000_00 };
  const r = await E.op('player.adjust', big); assert.equal(r.body.pending, true);
  assert.equal((await p.state()).body.state.balances.usd < 10_000_00, true);
  assert.equal((await E.post('/approvals/' + r.body.id, { accept: true })).status, 403);
  assert.equal((await M.post('/approvals/' + r.body.id, { accept: true })).status, 403);
  const two = await Promise.all([1, 2, 3].map(() => O.post('/approvals/' + r.body.id, { accept: true })));
  assert.equal(two.filter((x) => x.status === 200).length, 1, JSON.stringify(two.map((x) => x.body)));
  assert.ok((await p.state()).body.state.balances.usd > 200_000_00 && (await p.state()).body.state.balances.usd < 210_000_00);
  assert.equal((await O.get('/list/audit?q=' + r.body.id)).body.rows[0].approved_by, 'sahip1');
  const r2 = await E.op('player.adjust', big); await O.post('/approvals/' + r2.body.id, { accept: false });
  assert.equal((await O.post('/approvals/' + r2.body.id, { accept: true })).status, 409);
});

test('Seviye yükseltme ve düşürme; uyumsuzluk uyarısı', async () => {
  const p = await player();
  await E.op('player.setLevel', { playerId: p.id, level: 12 }); assert.equal((await p.state()).body.state.player.level, 12);
  await E.op('player.adjust', { playerId: p.id, currency: 'usd', amount: 50_000_00 });
  assert.equal((await p.act('openBusiness', { sector: 'kafe', districtId: '34-kadikoy', name: 'İki' })).status, 200);
  assert.ok((await E.get(`/players/${p.id}/level-check?level=3`)).body.warnings.length >= 1);
  const r = await E.op('player.setLevel', { playerId: p.id, level: 3 }); assert.ok(r.body.result.warnings.length);
  const s = (await p.state()).body.state; assert.deepEqual([s.player.level, s.businesses.length], [3, 2]);
});

test('Ceza: tam yasak, itiraz, kısmi yasak, süre dolunca kendiliğinden kalkma, kaldırma; kayıt silinmez', async () => {
  const p = await player();
  const b = await M.op('sanction.add', { playerId: p.id, type: 'hesap', endsAt: clock + G.HOUR, reason: 'Sahte işlem' }); assert.equal(b.status, 200);
  const s = await p.state(); assert.deepEqual([s.status, s.body.error, s.body.data?.reason], [403, 'BANNED', 'Sahte işlem']);
  assert.equal((await M.op('sanction.add', { playerId: p.id, type: 'hesap' })).status, 400, 'aynı türde ikinci ceza yok');
  assert.equal((await http('POST', '/api/appeal', p.h, { id: s.body.data.id, text: 'Ben bir şey yapmadım.' })).status, 200);
  assert.equal((await http('POST', '/api/appeal', p.h, { id: s.body.data.id, text: 'Ben bir şey yapmadım.' })).status, 409);
  clock += G.HOUR + 1000; for (const a of [O, E, M]) { const r = await a.post('/login', { username: a.name, password: 'uzun-yeni-parola-1' }); a.cookie = r.cookie!; a.cookie = (await a.post('/second', { code: totp(a.secret, Math.floor(clock / 30_000)) })).cookie!; }
  assert.equal((await p.state()).status, 200, 'süre dolunca kalkar');
  await E.op('player.setLevel', { playerId: p.id, level: 5 });
  const k = await M.op('sanction.add', { playerId: p.id, type: 'gelistirme' }); assert.equal(k.status, 200);
  assert.equal((await p.act('upgrade', { businessId: p.biz })).body.error, 'RESTRICTED');
  assert.equal((await p.act('serve', { businessId: p.biz })).status, 200, 'diğer özellikler açık');
  const id = (await M.get(`/list/sanctions?player=${p.id}&filter=etkin`)).body.rows[0].id;
  await M.op('sanction.revoke', { id }); assert.equal((await p.act('upgrade', { businessId: p.biz })).status, 200);
  assert.equal((await M.get(`/list/sanctions?player=${p.id}`)).body.total, 2);
  const q = await player(); await M.op('sanction.add', { playerId: q.id, type: 'hesap' }); const e = await q.state();
  await http('POST', '/api/appeal', q.h, { id: e.body.data.id, text: 'Yanlış anlaşılma oldu.' });
  const ap = (await M.get('/list/appeals?filter=bekliyor')).body.rows.find((x: any) => x.player_id === q.id);
  assert.equal((await M.op('appeal.decide', { id: ap.id, accept: true })).status, 200); assert.equal((await q.state()).status, 200);
});

test('Ekonomi: denetim, önizleme, yayım, geriye dönük işlemez, iptal', async () => {
  const p = await player(), q = await player();
  for (const x of [p, q]) { await E.op('player.setLevel', { playerId: x.id, level: 5 }); for (const role of ['kasa', 'reyon']) assert.equal((await x.act('hire', { businessId: x.biz, role, stars: 3, count: 1 })).status, 200); }
  const c = (await E.get('/config')).body, d = structuredClone(c.data) as G.Tuning;
  d.profitPermille = 350; assert.equal((await E.op('config.publish', { data: d, base: c.base })).status, 400, '%30 üstü reddedilir');
  d.profitPermille = 250; assert.match((await E.op('config.publish', { data: d, base: c.base })).body.data.message, /toplamı %75/);
  for (const s of d.sectors) s.shares.vergi -= 50;
  d.sectors[0].products.push({ id: 'dondurma', name: 'Dondurma', price: 300, qty: 1, weight: 0.05 }); d.sectors[0].products[0].weight = 0.4;
  d.features.find((f) => f.id === 'upgrade')!.level = 7;
  const pv = (await E.post('/config/preview', { data: d, days: 3 })).body; assert.deepEqual(pv.errors, []); const rate = (x: any[]) => x.at(-1).net / x.at(-1).revenue; assert.ok(rate(pv.sim.next) > rate(pv.sim.old)); assert.ok(pv.diff.length > 5);
  assert.equal(G.PROFIT_PERMILLE, 200, 'önizleme canlı ayarı etkilemez');
  const eff = clock + 2 * G.HOUR, bad = structuredClone(d); bad.sectors.splice(3, 1); assert.equal((await E.op('config.publish', { data: bad, base: c.base })).status, 400, 'kullanılan sektör silinemez');
  const r = await E.op('config.publish', { data: d, base: c.base, effectiveAt: eff, announce: true }); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await E.op('config.publish', { data: c.data, base: c.base })).status, 409, 'eski tabana yayım yapılmaz');
  const sum = async (id: string) => (await pool.query('SELECT sum(revenue)::float8 r, sum(profit)::float8 p FROM business_day d JOIN business b ON b.id=d.business_id WHERE b.player_id=$1', [id])).rows[0];
  clock = eff - 1; await p.act('sync'); const a = await sum(p.id); assert.ok(Math.abs(a.p / a.r - 0.2) < 0.001);
  clock = eff + 1.5 * G.HOUR; await p.act('sync'); await q.act('sync'); // q arada hiç girmedi: süre iki ayara bölünür
  const b = await sum(p.id), m = (b.p - a.p) / (b.r - a.r); assert.ok(Math.abs(m - 0.25) < 0.001, String(m));
  const z = await sum(q.id); assert.ok(z.p / z.r > 0.205 && z.p / z.r < 0.245, String(z.p / z.r));
  assert.equal((await p.act('upgrade', { businessId: p.biz })).body.data.level, 7);
  assert.equal((await p.act('order', { businessId: p.biz, items: [{ product: 'dondurma', qty: 5 }] })).status, 200);
  assert.ok((await http('GET', '/api/meta')).body.version > 0);
  for (const x of [O, E, M]) { const l = await x.post('/login', { username: x.name, password: 'uzun-yeni-parola-1' }); x.cookie = l.cookie!; x.cookie = (await x.post('/second', { code: totp(x.secret, Math.floor(clock / 30_000)) })).cookie!; }
  const c2 = (await E.get('/config')).body; const back = structuredClone(c2.data) as G.Tuning; back.startCash += 100;
  const f = await E.op('config.publish', { data: back, base: c2.base, effectiveAt: clock + G.HOUR }); assert.equal((await E.op('config.cancel', { id: f.body.result.version })).status, 200);
  assert.equal((await E.get('/config')).body.base, c2.base);
});

test('Ödül kodu: tek kullanım, sınır, eşzamanlılık, seviye, süre', async () => {
  const ps = [await player(), await player(), await player()];
  const c = (await O.op('promo.save', { code: 'ACILIS26', usd: 500_00, gold: 20, exp: 10, maxUses: 2 })); assert.equal(c.status, 200, JSON.stringify(c.body));
  const use = (p: { h: Record<string, string> }, code = 'acilis26') => http('POST', '/api/promo', p.h, { code });
  const r = await Promise.all(ps.flatMap((p) => [use(p), use(p)])); assert.equal(r.filter((x) => x.status === 200).length, 2);
  const ok = r.find((x) => x.status === 200)!; assert.equal(ok.body.state.balances.gold, 20); assert.equal(ok.body.state.player.salesTotal, 0);
  await O.op('promo.save', { code: 'USTDUZEY', usd: 1, minLevel: 50 }); assert.equal((await use(ps[0], 'USTDUZEY')).status, 403);
  await O.op('promo.save', { code: 'OZELKOD', usd: 1, playerId: ps[1].id }); assert.equal((await use(ps[0], 'OZELKOD')).status, 404); assert.equal((await use(ps[1], 'OZELKOD')).status, 200);
  assert.equal((await O.op('promo.save', { code: 'ACILIS26', usd: 1 })).status, 400);
  assert.match((await O.op('promo.save', { gem: 1 })).body.result.code, /^[A-Z2-9]{10}$/);
});

test('Duyuru: hedefleme, ileri tarih, ulaşma ve okunma sayısı', async () => {
  const p = await player(), q = await player();
  await O.op('notice.send', { title: 'Herkese', body: 'Merhaba', category: 'duyuru', audience: 'herkes' });
  await O.op('notice.send', { title: 'Özel', body: 'Merhaba', category: 'duyuru', audience: 'oyuncu', playerId: p.id });
  await O.op('notice.send', { title: 'Yarın', body: 'Merhaba', category: 'duyuru', audience: 'herkes', startsAt: clock + G.DAY });
  const t = async (x: typeof p) => (await http('GET', '/api/inbox', x.h)).body.items.map((i: any) => i.title);
  assert.ok((await t(p)).includes('Özel')); assert.ok(!(await t(q)).includes('Özel')); assert.ok(!(await t(p)).includes('Yarın'));
  await http('POST', '/api/inbox/read', p.h, {});
  const row = (await O.get('/list/notices?q=Herkese')).body.rows[0]; assert.deepEqual([row.delivered, row.opened], [2, 1]);
});

test('Bakım, sürüm, kayıt ve özellik anahtarları', async () => {
  const p = await player(), base = (await O.get('/settings')).body.settings;
  await O.op('settings.save', { ...base, disabled: ['siparis'] });
  assert.equal((await p.act('order', { businessId: p.biz, items: [{ product: 'gida', qty: 1 }] })).body.error, 'SWITCHED_OFF'); assert.equal((await p.act('serve', { businessId: p.biz })).status, 200);
  await O.op('settings.save', { ...base, maintenance: { on: true, message: 'Kısa bakım', until: clock + G.HOUR } });
  const m = await p.state(); assert.deepEqual([m.status, m.body.data.message], [503, 'Kısa bakım']); assert.equal((await O.get('/me')).status, 200);
  await O.op('settings.save', { ...base, minVersion: '0.2.0', latestVersion: '0.3.0', registration: false });
  assert.equal((await http('GET', '/api/state', { ...p.h, 'x-app-version': '0.1.9' })).status, 426); assert.equal((await http('GET', '/api/state', { ...p.h, 'x-app-version': '0.2.0' })).status, 200);
  assert.equal((await http('POST', '/api/auth/register', {}, { username: 'yeni99', password: 'parola-12345' })).body.error, 'REGISTRATION_CLOSED');
  await O.op('settings.save', base);
  const g = await admin('genel1', 'genel'); assert.equal((await g.op('settings.save', { ...base, approval: { ...base.approval, usd: 0 } })).status, 403, 'onay sınırını yalnız sahip değiştirir');
});

test('Hesap erişimi: parola sıfırlama eski oturumları kapatır; gizli değer kayda yazılmaz', async () => {
  const p = await player(), r = await O.op('player.resetPassword', { playerId: p.id }), pw = r.body.result.secret as string;
  assert.equal((await p.state()).status, 401);
  assert.equal((await http('POST', '/api/auth/login', {}, { username: p.u, password: pw })).status, 200);
  assert.ok(!JSON.stringify((await pool.query('SELECT * FROM admin_audit')).rows).includes(pw));
  const d = JSON.stringify((await O.get('/players/' + p.id)).body); assert.ok(!/password|token|hash":"[A-Za-z0-9+/=]{30}/.test(d));
  assert.equal((await O.op('player.rename', { playerId: p.id, name: 'Yeni', company: 'Yeni Firma', logo: 5, cityId: '06' })).status, 200);
  const q = await player(); assert.equal((await O.op('player.rename', { playerId: q.id, name: 'Yeni', company: 'YENİ FİRMA', logo: 5, cityId: '06' })).body.error, 'COMPANY_TAKEN');
});

test('İşletme: takılı geliştirmeyi bitirme, tam iadeyle iptal, adım düzeltme', async () => {
  const p = await player(); await E.op('player.setLevel', { playerId: p.id, level: 8 }); await E.op('player.adjust', { playerId: p.id, currency: 'usd', amount: 5_000_00 });
  await p.act('upgrade', { businessId: p.biz }); assert.equal((await E.op('business.finishUpgrade', { playerId: p.id, businessId: p.biz })).status, 200);
  let s = (await p.state()).body.state; assert.equal(s.businesses[0].level, 2);
  const cash = s.balances.usd; await p.act('upgrade', { businessId: p.biz }); await E.op('business.cancelUpgrade', { playerId: p.id, businessId: p.biz });
  s = (await p.state()).body.state; assert.ok(Math.abs(s.balances.usd - cash) < 100); assert.equal(s.businesses[0].upgrade, null);
  assert.equal((await E.op('business.setLevel', { playerId: p.id, businessId: p.biz, level: 1 })).status, 200); assert.equal((await p.state()).body.state.businesses[0].level, 1);
});

test('Risk: bozulan bakiye yakalanır, ceza vermez, inceleme puanı düşürür', async () => {
  const p = await player();
  await pool.query("UPDATE account SET balance=balance+777 WHERE id=$1", [`p:${p.id}:usd`]);
  assert.ok((await scanRisks(pool, clock)) >= 1); await scanRisks(pool, clock);
  const rows = (await M.get(`/list/risks?player=${p.id}`)).body.rows.filter((x: any) => x.rule === 'defter'); assert.equal(rows.length, 1); assert.ok(rows[0].total >= 80);
  assert.equal((await p.state()).status, 200);
  await M.op('risk.review', { id: rows[0].id, status: 'temiz' }); assert.equal((await M.get('/players/' + p.id)).body.risk <= 20, true);
  await pool.query("UPDATE account SET balance=balance-777 WHERE id=$1", [`p:${p.id}:usd`]);
});

test('Listeler: arama, süzme, sıralama, kötü girdi; dışa aktarma', async () => {
  const keys = Object.keys((await import('../src/admin/routes.ts')).LISTS), L = (await import('../src/admin/routes.ts')).LISTS;
  for (const k of keys) {
    const base = await O.get('/list/' + k); assert.equal(base.status, 200, k + JSON.stringify(base.body));
    for (const c of L[k].cols) assert.equal((await O.get(`/list/${k}?sort=${c.key}&dir=asc&size=5`)).status, 200, `${k} ${c.key}`);
    for (const f of Object.keys(L[k].filters ?? {})) assert.equal((await O.get(`/list/${k}?filter=${f}&from=1&to=${clock}`)).status, 200, `${k} ${f}`);
    for (const q of ["'; DROP TABLE player;--", '%', '_', '\\']) assert.equal((await O.get(`/list/${k}?q=${encodeURIComponent(q)}&sort=${encodeURIComponent('1;x')}&filter=constructor&page=-3`)).status, 200);
  }
  assert.equal((await O.get('/list/players?q=firma%201')).body.rows.length > 0, true); assert.equal((await O.get('/list/__proto__')).status, 404);
  await pool.query("UPDATE player SET name='=1+1', company='=CMD()' WHERE company='Firma 1'");
  const csv = await O.get('/export/players'); assert.match(csv.raw.toString('utf8'), /"'=CMD\(\)"/);
  const x = await O.get('/export/players?format=xlsx'), f = join(dir, 'r.xlsx'); (await import('node:fs')).writeFileSync(f, x.raw); assert.match(execFileSync('unzip', ['-t', f]).toString(), /No errors/);
});

test('Pano, sistem, yedek alma ve geri yükleme', async () => {
  const d = (await O.get('/dashboard')).body; assert.ok(d.players.total > 5 && d.balances.usd > 0 && d.charts.made.some((x: number) => x > 0));
  assert.equal(d.players.total, Number((await pool.query('SELECT count(*) n FROM player')).rows[0].n));
  const b = await O.post('/backup'); assert.equal(b.status, 200, JSON.stringify(b.body)); const file = (await readdir(dir)).find((f) => f.endsWith('.dump'))!;
  const y = (await O.get('/system')).body; assert.equal(y.backups.length, 1); assert.equal(y.version, '9.9.9'); assert.ok(y.db.size > 1e6);
  await root.query(`CREATE DATABASE ${DB}_r`); const u = new URL(BASE); u.pathname = `/${DB}_r`;
  // İstemci sunucudan yeniyse zararsız bir SET uyarısı verir; ölçüt, geri yüklenen verinin eşitliğidir.
  spawnSync('pg_restore', ['--no-owner', '-d', u.href, join(dir, file)]);
  const c = makePool(u.href); assert.equal((await c.query('SELECT count(*) n FROM ledger_entry')).rows[0].n, (await pool.query('SELECT count(*) n FROM ledger_entry')).rows[0].n); await c.end(); await new Promise((r) => setTimeout(r, 200)); await root.query(`DROP DATABASE ${DB}_r`);
});

test('Yönetici hesapları: son sahip korunur, kapatılan hesap anında düşer; kayıt silinemez', async () => {
  const c = await O.op('admin.create', { username: 'destek2', role: 'destek' }); assert.equal(c.status, 200); assert.ok(c.body.result.secret.length >= 16);
  assert.equal((await O.op('admin.create', { username: 'test2', role: 'test' })).status, 400);
  assert.equal((await O.op('admin.update', { id: O.id, role: 'izleyici' })).status, 400);
  await O.op('admin.update', { id: M.id, role: 'moderator', perms: ['player.view', 'admin.manage', 'uydurma'], disabled: false });
  assert.deepEqual((await pool.query('SELECT perms FROM admin_user WHERE id=$1', [M.id])).rows[0].perms, ['player.view']); assert.equal((await M.get('/me')).status, 401);
  for (const s of ['DELETE FROM admin_audit', "UPDATE admin_audit SET reason='x'", 'TRUNCATE admin_audit']) await assert.rejects(pool.query(s), /append-only/);
  assert.equal((await pool.query('SELECT 1 FROM ledger_entry GROUP BY tx_id HAVING sum(amount)<>0')).rowCount, 0);
  assert.equal((await pool.query('SELECT 1 FROM account a WHERE balance <> COALESCE((SELECT sum(amount) FROM ledger_entry e WHERE e.account=a.id),0)')).rowCount, 0);
  assert.deepEqual((await pool.query('SELECT message FROM server_error')).rows, []);
});
