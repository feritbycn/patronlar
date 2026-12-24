import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type pg from 'pg';
import * as G from '@ps/game';
import { buildApp } from '../src/app.ts';
import { makePool, migrate } from '../src/db.ts';
import { ROLES, createAdmin, totp } from '../src/admin/core.ts';
import { BUILTIN, missing, sourceTexts } from '../src/i18n.ts';

const BASE = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/postgres', DB = 'ps_world_' + process.pid;
let root: pg.Pool, pool: pg.Pool, B: Awaited<ReturnType<typeof buildApp>>, clock = Date.now();
before(async () => { root = makePool(BASE); await root.query(`CREATE DATABASE ${DB}`); const u = new URL(BASE); u.pathname = '/' + DB; pool = makePool(u.href); await migrate(pool); B = await buildApp({ pool, now: () => clock, rateMax: 1e6, authRateMax: 1e6, admin: { secret: 'x'.repeat(40), secure: true } }); O = await admin('sahip', 'sahip'); M = await admin('mod', 'moderator'); });
after(async () => { await B.app.close(); await pool.end(); await new Promise((r) => setTimeout(r, 200)); await root.query(`DROP DATABASE ${DB}`); await root.end(); G.setGeo(); });
const http = async (method: 'GET' | 'POST', url: string, h: Record<string, string> = {}, body?: unknown) => { const r = await B.app.inject({ method, url, payload: body as object, headers: h }); let j: any = null; try { j = r.json(); } catch { /* dosya */ } return { status: r.statusCode, body: j, headers: r.headers }; };
type Adm = { get: (p: string) => ReturnType<typeof http>; op: (o: string, b?: object) => ReturnType<typeof http> };
async function admin(name: string, role: string): Promise<Adm> {
  const c = await createAdmin(pool, name, role, ROLES[role].perms, clock), h: Record<string, string> = { 'x-panel': '1' }, ck = (r: { headers: Record<string, unknown> }) => { h.cookie = String(r.headers['set-cookie']).split(';')[0]; };
  const l = await http('POST', '/admin/api/login', h, { username: name, password: c.password }); ck(l); ck(await http('POST', '/admin/api/second', h, { code: totp(l.body.secret, Math.floor(clock / 30_000)), newPassword: 'uzun-yeni-parola-1' }));
  return { get: (p) => http('GET', '/admin/api' + p, h), op: (o, b = {}) => http('POST', '/admin/api/ops/' + o, { ...h, 'idempotency-key': randomUUID() }, { reason: 'Test gerekçesi', ...b }) };
}
let O: Adm, M: Adm, n = 0;
const user = async (lang?: string) => { const u = 'dny' + ++n, r = await http('POST', '/api/auth/register', lang ? { 'x-lang': lang } : {}, { username: u, password: 'parola-12345' }), h = { authorization: 'Bearer ' + r.body.token }; return { u, h, act: (a: string, b: object = {}) => http('POST', '/api/actions/' + a, { ...h, 'idempotency-key': randomUUID() }, b) }; };
const found = async (cityId = '34', countryId?: string) => { const p = await user(), r = await http('POST', '/api/company', p.h, { name: 'Can', company: 'Dünya ' + n, logo: 2, cityId, ...(countryId ? { countryId } : {}) }); assert.equal(r.status, 200, JSON.stringify(r.body)); return { ...p, id: r.body.state.player.id as string, s: r.body.state as G.GameState }; };
const level = (id: string, lv: number) => { let e = 0; for (let l = 1; l < lv; l++) e += G.expForNext(l); return pool.query('UPDATE player SET bonus_exp=$2 WHERE id=$1', [id, e]); };
const rich = (id: string) => O.op('player.adjust', { playerId: id, currency: 'usd', amount: 90_000_00 });
const mapOf = (id: string) => JSON.parse(readFileSync(new URL(`../../client/public/geo/${id}.json`, import.meta.url), 'utf8'));

test('Coğrafya: 81 il eksiksiz, kimlikler benzersiz, her ülkenin haritası kendine ait ve bölgeleri eşleşir', () => {
  assert.deepEqual(G.citiesIn('tr').map((c) => c.id), Array.from({ length: 81 }, (_, i) => String(i + 1).padStart(2, '0')));
  assert.equal(new Set(G.CITIES.map((c) => c.id)).size, G.CITIES.length); assert.equal(new Set(G.COUNTRIES.flatMap((c) => c.regions.map((r) => r.id))).size, G.COUNTRIES.reduce((a, c) => a + c.regions.length, 0));
  assert.deepEqual(G.COUNTRIES.map((c) => [c.id, c.regions.length]), [['tr', 81], ['de', 16], ['us', 51], ['fr', 13], ['it', 20], ['gb', 12]]);
  for (const c of G.COUNTRIES) {
    const m = mapOf(c.id); assert.equal(m.country, c.id); assert.deepEqual(m.regions.map((r: any) => r.id).sort(), c.regions.map((r) => r.id).sort()); assert.ok(existsSync(new URL(`../../client/public/flags/${c.id}.webp`, import.meta.url)));
    for (const r of c.regions) assert.ok(G.citiesIn(c.id).some((x) => x.region === r.id), `${r.id} bölgesinde şehir var`);
    for (const x of G.citiesIn(c.id)) { const r = m.regions.find((q: any) => q.id === x.region); assert.ok(r, x.id); assert.ok(x.x >= r.b[0] - 12 && x.x <= r.b[2] + 12 && x.y >= r.b[1] - 12 && x.y <= r.b[3] + 12, `${x.id} kendi bölgesinde`); }
  }
});
test('Denge: katsayılar sınır içinde, hiçbir ülke ortalaması belirgin üstün değil, kâr oranı şehirden etkilenmez', () => {
  const avg: number[] = [];
  for (const c of G.COUNTRIES) { const l = G.citiesIn(c.id).map((x) => G.placeCoefs(x, { rent: 1, demand: 1 }, '-').demand); avg.push(l.reduce((a, b) => a + b, 0) / l.length); }
  assert.ok(Math.max(...avg) - Math.min(...avg) < 0.02, avg.join());
  for (const c of G.CITIES) for (const d of G.districtsOf(c)) for (const s of G.SECTORS) { const k = G.placeCoefs(c, d, s.id); assert.ok(k.demand >= 0.8 && k.demand <= 1.25 && k.rent >= 0.6 && k.rent <= 1.25 && k.lead >= 0.6 && k.lead <= 1.6); }
  const big = G.cityOf('34')!, small = G.cityOf('69')!; assert.ok(big.customer > small.customer && big.rent > small.rent && big.rival > small.rival);
});
test('Diller: altı dilin hiçbirinde eksik veya bozuk metin yok; telefon dili seçimi', () => {
  const src = sourceTexts(); assert.ok(Object.keys(src).length > 500);
  for (const l of G.LANGS) { assert.deepEqual(missing(l.code, src, {}), [], l.code); if (l.code !== 'tr') assert.deepEqual(Object.keys(BUILTIN[l.code]).filter((k) => !(k in src)), [], l.code + ' fazlalık'); }
  const p = (w: string[]) => G.pickLang(w, G.LANGS, 'en'); assert.deepEqual([p(['tr-TR']), p(['de-AT', 'en']), p(['ar-EG']), p(['ja-JP']), p(['ja-JP', 'fr-CA']), p([])], ['tr', 'de', 'ar', 'en', 'fr', 'en']);
});
test('Şirket kuruluşu: ülke ve şehir eşleşmesi sunucuda denetlenir ve kaydedilir, sonradan değişmez', async () => {
  const p = await user(), go = (b: object) => http('POST', '/api/company', p.h, { name: 'Can', company: 'Kuzey', logo: 0, ...b });
  assert.equal((await go({ cityId: 'de-berlin', countryId: 'tr' })).body.error, 'COUNTRY_MISMATCH'); assert.equal((await go({ cityId: 'yok', countryId: 'tr' })).body.error, 'CITY_CLOSED');
  const r = await go({ cityId: 'de-berlin', countryId: 'de' }); assert.equal(r.status, 200); assert.deepEqual([r.body.state.player.countryId, r.body.state.player.cityId], ['de', 'de-berlin']);
  assert.deepEqual((await pool.query('SELECT country_id, city_id FROM player WHERE id=$1', [r.body.state.player.id])).rows[0], { country_id: 'de', city_id: 'de-berlin' });
  assert.equal((await go({ cityId: '34', countryId: 'tr' })).status, 409); assert.equal((await http('GET', '/api/state', p.h)).body.state.player.cityId, 'de-berlin');
  assert.equal(r.body.state.balances.usd, G.START_CASH, 'her ülkede aynı sermaye');
});
test('Genişleme: başka şehir 15, yurt dışı 50; kilit sunucuda', async () => {
  const p = await found('de-berlin', 'de'), open = (districtId: string) => p.act('openBusiness', { sector: 'market', districtId, name: 'Laden' });
  assert.equal((await open('de-hamburg-merkez')).body.data.key, 'feature.branch_city', 'ilk işletme merkez şehirde');
  const a = await open('de-berlin-merkez'); assert.equal(a.status, 200); const b = a.body.state.businesses[0], c = G.placeCoefs(G.cityOf('de-berlin')!, G.districtsOf(G.cityOf('de-berlin')!)[0], 'market'); assert.deepEqual([b.cityId, b.rentCoef], ['de-berlin', c.rent]);
  const row = (await pool.query('SELECT city_id, demand_coef, lead_coef FROM business WHERE id=$1', [b.id])).rows[0]; assert.deepEqual(row, { city_id: 'de-berlin', demand_coef: c.demand, lead_coef: c.lead });
  await rich(p.id); await level(p.id, 14); assert.deepEqual((await open('de-hamburg-merkez')).body.data.level, 15);
  await level(p.id, 15); assert.equal((await open('de-hamburg-merkez')).status, 200); assert.equal((await open('34-kadikoy')).body.data.level, 50);
  await level(p.id, 50); assert.equal((await open('34-kadikoy')).status, 200); const s = (await http('GET', '/api/state', p.h)).body.state; assert.deepEqual(s.businesses.map((x: any) => x.cityId).sort(), ['34', 'de-berlin', 'de-hamburg']);
});
test('Şehir ve ülke verileri: sayılar gerçek kayıttan, sıralama yasaklı oyuncuyu göstermez', async () => {
  const p = await found('it-pisa', 'it'); await p.act('openBusiness', { sector: 'kafe', districtId: 'it-pisa-mahalle', name: 'Bar' }); clock += 60_000;
  const c = (await http('GET', '/api/geo/city/it-pisa', p.h)).body; assert.deepEqual([c.players, c.sectors, c.top], [1, { kafe: 1 }, []]);
  const k = (await http('GET', '/api/geo/country/it', p.h)).body; assert.deepEqual([k.counts, k.top.length], [{ 'it-pisa': 1 }, 1]);
  await M.op('sanction.add', { playerId: p.id, type: 'siralama', endsAt: null }); clock += 60_000; assert.equal((await http('GET', '/api/geo/country/it', p.h)).body.top.length, 0);
  assert.equal((await http('GET', '/api/geo/city/it-pisa')).status, 401); assert.equal((await http('GET', '/api/geo/city/yok', p.h)).status, 404);
});
test('Dil hesaba kaydedilir; girişte döner; bakım metni ve duyuru oyuncunun dilinde', async () => {
  const p = await user('fr'); const login = () => http('POST', '/api/auth/login', {}, { username: p.u, password: 'parola-12345' }); assert.equal((await login()).body.lang, 'fr');
  assert.equal((await http('POST', '/api/lang', p.h, { lang: 'es' })).status, 200); assert.equal((await login()).body.lang, 'es'); assert.equal((await http('POST', '/api/lang', p.h, { lang: 'xx' })).status, 400);
  await http('POST', '/api/company', p.h, { name: 'Can', company: 'Dil AŞ', logo: 0, cityId: '34', countryId: 'tr' });
  assert.equal((await O.op('notice.send', { title: 'Merhaba', body: 'Türkçe metin', category: 'etkinlik', audience: 'herkes', i18n: { en: { title: 'Hello', body: 'English text' }, de: { title: 'Hallo', body: 'Deutscher Text' } } })).status, 200);
  const t = async (l: string) => (await http('GET', '/api/inbox', { ...p.h, 'x-lang': l })).body.items[0].title; assert.deepEqual([await t('tr'), await t('de'), await t('fr')], ['Merhaba', 'Hallo', 'Hello']);
  const s = (await O.get('/settings')).body.settings; await O.op('settings.save', { ...s, maintenance: { on: true, message: 'Bakım var', until: null, i18n: { de: 'Wartung' } } });
  const g = async (l: string) => (await http('GET', '/api/state', { ...p.h, 'x-lang': l })).body.data.message; assert.deepEqual([await g('de'), await g('fr')], ['Wartung', 'Bakım var']); assert.equal((await http('GET', '/api/i18n')).status, 200, 'dil listesi bakımda da okunur');
  await O.op('settings.save', { ...s, maintenance: { on: false, message: '', until: null, i18n: {} } });
});
test('Dil yönetimi: düzeltme, alan koruması, yeni dil eksikken açılmaz, tamamlanınca açılır, varsayılan', async () => {
  assert.equal((await M.op('lang.texts', { lang: 'en', texts: { 'nav.home': 'X' } })).status, 403);
  assert.equal((await O.op('lang.texts', { lang: 'en', texts: { 'nav.home': 'Start page' } })).status, 200); const l = (await http('GET', '/api/i18n')).body.langs.find((x: any) => x.code === 'en'); assert.ok(l.v > 0); assert.deepEqual((await http('GET', '/api/i18n/en?v=' + l.v)).body.texts, { 'nav.home': 'Start page' });
  assert.equal((await O.op('lang.texts', { lang: 'en', texts: { 'c.levelN': 'Level' } })).status, 400, 'alan silinemez'); assert.equal((await O.op('lang.texts', { lang: 'en', texts: { yok: 'x' } })).status, 400);
  assert.equal((await O.op('lang.save', { create: true, code: 'it', name: 'Italiano', rtl: false, active: false })).status, 200); assert.match((await O.op('lang.save', { code: 'it', name: 'Italiano', active: true })).body.data.message, /Eksik/);
  assert.equal((await http('GET', '/api/i18n/it')).status, 404, 'kapalı dil oyuncuya görünmez');
  const all = (await O.get('/langs/it')).body.rows; assert.equal((await O.op('lang.texts', { lang: 'it', texts: Object.fromEntries(all.map((r: any) => [r.key, 'IT ' + r.tr])) })).status, 200);
  assert.equal((await O.op('lang.save', { code: 'it', name: 'Italiano', active: true })).status, 200); assert.ok((await http('GET', '/api/i18n')).body.langs.some((x: any) => x.code === 'it'));
  assert.equal((await O.op('lang.default', { code: 'de' })).status, 200); assert.equal((await http('GET', '/api/i18n')).body.default, 'de'); assert.equal((await O.op('lang.save', { code: 'de', active: false })).status, 400); await O.op('lang.default', { code: 'en' });
  const i = (await O.get('/langs')).body; assert.equal(i.rows.find((r: any) => r.code === 'es').players, 1); assert.equal(i.rows.find((r: any) => r.code === 'it').missing, 0);
});
const country = { name: 'İspanya', n: { en: 'Spain' }, active: false, startable: true, level: 1, rent: 1, demand: 1, ship: 1, ads: 1 }, coef = { customer: 1, trade: 1, rival: 1, rent: 1, prod: 1, ship: 1 };
test('Ülke ve şehir yönetimi: harita, doğrulama ve yeni ülkede APK güncellemesi olmadan şirket kurma', async () => {
  assert.equal((await O.op('geo.country', { id: 'es', create: true, ...country, active: true })).status, 400, 'şehirsiz ülke açılamaz'); assert.equal((await O.op('geo.country', { id: 'es', create: true, ...country })).status, 200);
  const sq = (id: string, x: number) => ({ id, name: id, d: `M${x} 100L${x + 300} 100L${x + 300} 400L${x} 400Z`, x: x + 150, y: 250 });
  assert.equal((await O.op('geo.map', { country: 'es', h: 500, regions: [{ ...sq('es-md', 100), d: 'M0 0L1 1"><script>Z' }] })).status, 400); assert.equal((await O.op('geo.map', { country: 'es', h: 500, regions: [sq('tr-34', 100)] })).status, 400, 'başka ülkenin bölgesi');
  assert.equal((await O.op('geo.map', { country: 'es', h: 500, regions: [sq('es-md', 100), sq('es-ct', 500)] })).status, 200);
  const city = { country: 'es', create: true, slug: 'madrid', name: 'Madrid', region: 'es-md', x: 200, y: 200, active: true, profile: ['hizmet'], coef, sectors: ['kafe'] };
  assert.equal((await O.op('geo.city', { ...city, region: 'tr-34' })).status, 400); assert.equal((await O.op('geo.city', { ...city, coef: { ...coef, customer: 3 } })).status, 400); assert.equal((await O.op('geo.city', city)).status, 200, 'şehir'); assert.equal((await O.op('geo.country', { id: 'es', ...country, active: true })).status, 200);
  const g = (await http('GET', '/api/geo/data')).body; assert.ok(g.v > 0); const m = await http('GET', `/api/geo/map/es?v=${g.countries[0].map}`); assert.equal(m.body.country, 'es'); assert.match(String(m.headers['cache-control']), /immutable/);
  const p = await found('es-madrid', 'es'); assert.equal((await p.act('openBusiness', { sector: 'market', districtId: 'es-madrid-merkez', name: 'Tienda' })).body.error, 'SECTOR_NOT_HERE'); assert.equal((await p.act('openBusiness', { sector: 'kafe', districtId: 'es-madrid-merkez', name: 'Café' })).status, 200);
  assert.match((await O.op('geo.map', { country: 'es', h: 500, regions: [sq('es-ct', 500)] })).body.data.message, /Madrid/, 'kullanılan bölge silinemez');
  assert.equal((await O.op('geo.city', { ...city, create: false, id: 'es-madrid', districts: [{ id: 'es-madrid-sol', name: 'Sol', rent: 1.1, demand: 1.1 }] })).status, 200);
  assert.equal((await http('GET', '/api/state', p.h)).status, 200, 'eski semtteki işletme çalışır'); assert.equal((await O.op('geo.city', { ...city, create: false, id: 'es-madrid', districts: [] })).status, 400, 'semt silinemez');
  assert.equal((await O.op('geo.country', { id: 'es', ...country, active: false })).status, 200); const q = await user(); assert.equal((await http('POST', '/api/company', q.h, { name: 'Can', company: 'Kapalı', logo: 0, cityId: 'es-madrid', countryId: 'es' })).body.error, 'COUNTRY_CLOSED'); assert.equal((await http('GET', '/api/state', p.h)).status, 200, 'ülke kapansa da oyuncu oynar');
  assert.equal((await O.get('/list/players?filter=k_es')).body.total, 1); assert.equal((await O.get("/list/worth?q=L'Aquila")).status, 200);
});
test('Sponsor: ülke, şehir ve tarih hedefi; süresi gelince kendiliğinden açılır ve kapanır', async () => {
  const p = await found(), at = async (c: string, l = 'tr') => (await http('GET', '/api/sponsors?city=' + c, { ...p.h, 'x-lang': l })).body.items.map((x: any) => x.name + ':' + x.body), base = { body: 'Metin', i18n: { en: 'Text' }, endsAt: null };
  assert.equal((await O.op('sponsor.save', { ...base, name: 'Kötü', url: 'javascript:alert(1)' })).status, 400); assert.equal((await O.op('sponsor.save', { ...base, name: 'Kötü', img: 'data:image/png;base64,aGVsbG8=' })).status, 400);
  await O.op('sponsor.save', { ...base, name: 'TR', countries: ['tr'] }); await O.op('sponsor.save', { ...base, name: 'Köln', cities: ['de-koln'] });
  assert.deepEqual([await at('34'), await at('34', 'fr'), await at('de-koln'), await at('de-berlin')], [['TR:Metin'], ['TR:Text'], ['Köln:Metin'], []]);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await O.op('sponsor.save', { ...base, name: 'Global', img: png, url: 'https://ornek.example/', startsAt: clock + G.HOUR, endsAt: clock + 2 * G.HOUR, priority: 9 });
  assert.deepEqual(await at('de-berlin'), []); clock += G.HOUR + 1000; const s = (await http('GET', '/api/sponsors?city=de-berlin', p.h)).body.items[0]; assert.equal(s.name, 'Global'); assert.equal((await http('GET', '/api/img/' + s.img)).headers['content-type'], 'image/png'); clock += G.HOUR; assert.deepEqual(await at('de-berlin'), []);
});
test('Eski sürümde yayımlanan ekonomi ayarı yeni yapıyla açılır', () => {
  const old = { ...structuredClone(G.DEFAULT_TUNING), cities: [{ id: '34' }], features: G.DEFAULT_TUNING.features.filter((f) => !['branch_city', 'export', 'abroad', 'tender', 'global'].includes(f.id)).map((f) => (f.id === 'branch' ? { ...f, level: 8 } : f)) } as unknown as G.Tuning, t = G.normalizeTuning(old);
  assert.deepEqual(G.validateTuning(t, G.DEFAULT_TUNING), []); assert.equal(t.features.find((f) => f.id === 'branch')!.level, 8); assert.ok(t.features.some((f) => f.id === 'abroad')); assert.ok(!('cities' in t));
});
test('İstek sınırı: aynı adresteki oyuncular birbirini kilitlemez, giriş denemesi uydurma jetonla aşılamaz, dosyalar sayılmaz', async () => {
  const x = await buildApp({ pool, rateMax: 4, authRateMax: 3 }), st = async (url: string, a?: string, n = 6, method: 'GET' | 'POST' = 'GET') => { const o: number[] = []; for (let i = 0; i < n; i++) o.push((await x.app.inject({ method, url, ...(method === 'POST' ? { payload: { username: 'yokyok', password: 'parola-12345' } } : {}), headers: a ? { authorization: a.replace('#', String(i)) } : {} })).statusCode); return o; };
  assert.equal((await st('/api/state', 'Bearer a')).at(-1), 429); assert.equal((await st('/api/state', 'Bearer b', 3)).at(-1), 401); assert.equal((await st('/api/auth/login', 'Bearer #', 5, 'POST')).at(-1), 429); assert.ok(!(await st('/geo/tr.json', undefined, 12)).includes(429));
  await x.app.close();
});
