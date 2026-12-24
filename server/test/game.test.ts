import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import * as G from '@ps/game';
import { buildApp } from '../src/app.ts';
import { makePool, migrate } from '../src/db.ts';

const BASE = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/postgres';
const DB = 'ps_test_' + process.pid;
let admin: pg.Pool, pool: pg.Pool;
let app: Awaited<ReturnType<typeof buildApp>>['app'], store: Awaited<ReturnType<typeof buildApp>>['store'];
let clock = Date.UTC(2027, 0, 4, 9);
before(async () => {
  admin = new pg.Pool({ connectionString: BASE });
  await admin.query(`CREATE DATABASE ${DB}`);
  const u = new URL(BASE); u.pathname = '/' + DB;
  pool = makePool(u.href);
  await migrate(pool); await migrate(pool); // ikinci çalıştırma zararsız
  ({ app, store } = await buildApp({ pool, now: () => clock, rateMax: 1e6, authRateMax: 1e6 }));
});
after(async () => { await app.close(); await pool.end(); await new Promise((r) => setTimeout(r, 200)); await admin.query(`DROP DATABASE ${DB}`); await admin.end(); });

type P = { token: string; id: string; biz: string };
type Res = { status: number; body: any };
const call = async (method: 'GET' | 'POST', url: string, token?: string, body?: unknown, key?: string): Promise<Res> => {
  const r = await app.inject({ method, url, payload: body as object, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(key ? { 'idempotency-key': key } : {}) } });
  return { status: r.statusCode, body: r.json() };
};
const act = (p: P, name: string, body: object = {}, key: string = randomUUID()) => call('POST', '/api/actions/' + name, p.token, body, key);
let n = 0;
async function player(): Promise<P> {
  const u = 'oyuncu' + ++n;
  const { token } = (await call('POST', '/api/auth/register', undefined, { username: u, password: 'gizli-parola-1' })).body;
  const c = await call('POST', '/api/company', token, { name: 'Ayşe', company: 'Şirket ' + n, logo: 1, cityId: '34' });
  assert.equal(c.status, 200);
  const p = { token, id: c.body.state.player.id, biz: '' };
  const r = await act(p, 'openBusiness', { sector: 'market', districtId: '34-umraniye', name: 'Köşe Market' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  p.biz = r.body.result.businessId;
  return p;
}
const setLevel = (p: P, lv: number) => { let e = 0; for (let l = 1; l < lv; l++) e += G.expForNext(l); return pool.query('UPDATE player SET bonus_exp=$2 WHERE id=$1', [p.id, e]); };
const grant = (p: P, cents: number) => store.withPlayer(p.id, (g) => { G.settle(g, clock, randomUUID); G.post(g, clock, randomUUID(), 'test_hibe', 'test', null, [['sys:hibe', -cents], [G.acc.usd(p.id), cents]]); });
/** Defter değişmezleri: her kayıt sıfıra denk, bakiyeler kayıtların toplamı. */
async function invariants() {
  assert.equal((await pool.query('SELECT 1 FROM ledger_entry GROUP BY tx_id HAVING sum(amount)<>0')).rowCount, 0);
  assert.equal((await pool.query(`SELECT 1 FROM account a WHERE balance <> COALESCE((SELECT sum(amount) FROM ledger_entry e WHERE e.account=a.id),0)`)).rowCount, 0);
}

test('T1: $1.000 satış → $200 net kâr, $800 rezerv; küçük parçalara bölmek kârı artırmaz', () => {
  for (const s of G.SECTORS) {
    assert.equal(G.COST_KEYS.reduce((a, k) => a + s.shares[k], 0), 800, s.id);
    for (const p of s.products) assert.equal((p.price * s.shares.urun) % 1000, 0, `${p.id} maliyeti tam sent`);
  }
  const { profit, alloc } = G.splitRevenue('market', 0, 1000_00);
  assert.equal(profit, 200_00);
  assert.deepEqual(alloc, { urun: 300_00, personel: 150_00, kira: 100_00, vergi: 100_00, elektrik: 40_00, su: 20_00, dogalgaz: 20_00, lojistik: 30_00, bakim: 20_00, sigorta: 20_00 });
  let cum = 0, sum = 0;
  while (cum < 1000_00) { const r = Math.min(137, 1000_00 - cum); const x = G.splitRevenue('market', cum, r); sum += x.profit; cum += r; assert.ok(sum <= cum * 0.2); }
  assert.equal(sum, 200_00);
  assert.ok(G.PROFIT_PERMILLE <= G.PROFIT_MAX_PERMILLE);
});

test('T1: aynı istek tekrar gönderilirse yeni para oluşmaz', async () => {
  const p = await player();
  const key = randomUUID();
  const a = await act(p, 'serve', { businessId: p.biz }, key);
  const b = await act(p, 'serve', { businessId: p.biz }, key);
  assert.deepEqual(a.body, b.body);
  assert.equal((await act(p, 'shelve', { businessId: p.biz }, key)).body.error, 'IDEMPOTENCY_CONFLICT');
  clock += 9_000;
  const s1 = (await act(p, 'sync')).body.state, s2 = (await act(p, 'sync')).body.state;
  assert.equal(s1.player.salesTotal, a.body.state.jobs[0].revenue);
  assert.equal(s2.player.salesTotal, s1.player.salesTotal);
  await invariants();
});

test('T1: kira ve maaş ödeme gününde kasadan ikinci kez kesilmez', async () => {
  const p = await player();
  await setLevel(p, 3);
  for (const role of ['kasa', 'reyon']) assert.equal((await act(p, 'hire', { businessId: p.biz, role, stars: 2, count: 1 })).status, 200);
  const start = clock;
  while (clock < start + 31 * G.DAY) { clock += 3 * G.HOUR; assert.equal((await act(p, 'sync')).status, 200); }
  const sum = async (reason: string, like: string) => Number((await pool.query('SELECT COALESCE(sum(e.amount),0) s FROM ledger_entry e JOIN ledger_tx t ON t.id=e.tx_id WHERE t.player_id=$1 AND t.reason LIKE $2 AND e.account LIKE $3', [p.id, reason, like])).rows[0].s);
  for (const k of ['kira', 'personel']) {
    assert.ok((await sum('odeme_' + k, 'sys:' + k)) > 0);
    assert.equal(await sum('odeme_' + k, '%:usd'), 0);
  }
  await invariants();
});

test('Canlı işletme: hizmet 1 saniye sürer, işler birbirini kilitlemez, kazanç bir kez ve doğru bölünerek bildirilir', async () => {
  const p = await player();
  const a = (await act(p, 'serve', { businessId: p.biz })).body;
  assert.equal(a.result.endAt - a.state.serverNow, 1_000);
  assert.equal((await act(p, 'shelve', { businessId: p.biz })).status, 200, 'raf, hizmet sürerken başlar');
  assert.equal((await act(p, 'serve', { businessId: p.biz })).body.error, 'JOB_RUNNING');
  assert.equal((await act(p, 'clean', { businessId: p.biz })).body.error, 'ALREADY_CLEAN');
  assert.equal((await call('GET', '/api/state', p.token)).body.state.gains.length, 0, 'iş bitmeden kazanç yok');
  clock += 1_600;
  const s = (await call('GET', '/api/state', p.token)).body.state, g = s.gains.find((x: G.Gain) => x.type === 'serve');
  assert.equal(s.gains.length, 2); assert.equal(s.jobs.length, 0);
  assert.equal(g.id, a.result.jobId); assert.equal(g.revenue, a.state.jobs[0].revenue); assert.equal(g.profit, Math.floor(g.revenue / 5)); assert.equal(g.by, 'sen');
  assert.equal(s.balances.usd - a.state.balances.usd, g.profit);
  assert.equal((await call('GET', '/api/state', p.token)).body.state.gains.length, 0, 'aynı kazanç ikinci kez bildirilmez');
  // Hızlı dokunma: gelen müşteriden fazlasına satış yapılamaz.
  let sold = 0; const t0 = clock;
  for (let i = 0; i < 120; i++) { if ((await act(p, 'serve', { businessId: p.biz })).status === 200) sold++; clock += 1_050; }
  assert.ok(sold <= 10 + (a.state.businesses[0].liveDemand * (clock - t0)) / G.HOUR + 1, `${sold} satış`);
  await invariants();
});

test('Oyun açıkken kasiyer sırayı art arda bitirir; oyun kapalıyken normal hızda çalışır, boş rafta müşteri kaçırmaz', async () => {
  const p = await player(); await setLevel(p, 3);
  assert.equal((await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 2, count: 1 })).status, 200);
  await pool.query('UPDATE business SET queue=9 WHERE id=$1', [p.biz]); clock += 20_000;
  const s = (await call('GET', '/api/state', p.token)).body.state, g = s.gains.find((x: G.Gain) => x.by === 'personel');
  assert.ok(g.customers >= 9 && s.businesses[0].queue < 2, `${g.customers} müşteri`); assert.equal(g.profit, Math.floor(g.revenue / 5));
  await pool.query('UPDATE stock SET shelf=0 WHERE business_id=$1', [p.biz]); await pool.query('UPDATE business SET queue=6 WHERE id=$1', [p.biz]); clock += 20_000;
  assert.ok((await call('GET', '/api/state', p.token)).body.state.businesses[0].queue >= 6, 'boş rafta sıra bekler');
  await pool.query('UPDATE stock SET shelf=1000 WHERE business_id=$1', [p.biz]); clock += G.HOUR;
  const a = (await call('GET', '/api/state', p.token)).body.state.away; assert.ok(a.customers <= s.businesses[0].serveRate + 2, `kapalıyken ${a.customers}`);
  await invariants();
});

test('Çoklu kasa: kademe büyüyünce aynı anda birden çok müşteri; fazlası reddedilir', async () => {
  const p = await player();
  await setLevel(p, 10); await pool.query('UPDATE business SET level=11, queue=60 WHERE id=$1', [p.biz]);
  const r = await Promise.all(Array.from({ length: 5 }, () => act(p, 'serve', { businessId: p.biz })));
  assert.equal(r.filter((x) => x.status === 200).length, 2);
  assert.equal((await pool.query('SELECT 1 FROM manual_job WHERE player_id=$1', [p.id])).rowCount, 2);
  clock += 1_100; const s = (await act(p, 'sync')).body.state;
  assert.equal(s.gains.filter((x: G.Gain) => x.by === 'sen').length, 2);
  await invariants();
});

test('Temizlik: müşteriyle kirlenir, elle veya görevliyle temizlenir, memnuniyeti etkiler', async () => {
  const p = await player();
  await setLevel(p, 5); await grant(p, 50_000_00);
  assert.equal((await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 3, count: 1 })).status, 200);
  await pool.query('UPDATE business SET clean=0.4 WHERE id=$1', [p.biz]);
  assert.equal((await act(p, 'clean', { businessId: p.biz })).status, 200);
  clock += 1_600; assert.ok((await act(p, 'sync')).body.state.businesses[0].clean > 0.99);
  const run = (clean: number, cleaner: boolean) => { const b = structuredClone(base); b.clean = clean; if (cleaner) b.staff.push({ role: 'temizlik', stars: 3, count: 1 }); G.simulate(b, 0, 6 * G.HOUR, Infinity, 1e9, randomUUID); return b; };
  let base!: G.Business; await store.withPlayer(p.id, (g) => { base = structuredClone(g.businesses[0]); base.simAt = 0; base.opensAt = 0; for (const l of base.stock) l.shelf = 1e6; });
  assert.ok(run(1, false).clean < 0.95); assert.ok(run(1, true).clean > 0.99); assert.ok(run(0.3, true).satisfaction > run(0.3, false).satisfaction);
});

test('Görev seviyeleri: kilitli görev alınamaz, önceden alınmış çalışan korunur', async () => {
  const p = await player(); await setLevel(p, 2);
  const r = await act(p, 'hire', { businessId: p.biz, role: 'mudur', stars: 1, count: 1 });
  assert.equal(r.body.error, 'LEVEL_LOCKED'); assert.equal(r.body.data.level, G.roleLevel('mudur'));
  await pool.query("INSERT INTO staff_group VALUES ($1,'mudur',1,1)", [p.biz]);
  clock += G.HOUR; assert.equal((await act(p, 'sync')).body.state.businesses[0].staff.length, 1);
});

test('Dönüş özeti: rakamlar günlük rapor ve defterle aynı, yalnız bir kez gelir', async () => {
  const p = await player(); await setLevel(p, 3); await grant(p, 5_000_00);
  for (const role of ['kasa', 'reyon']) assert.equal((await act(p, 'hire', { businessId: p.biz, role, stars: 2, count: 1 })).status, 200);
  await act(p, 'order', { businessId: p.biz, items: [{ product: 'gida', qty: 100 }] });
  const before = (await act(p, 'sync')).body.state, r0 = (await call('GET', '/api/report?days=2', p.token)).body.days;
  assert.equal(before.away, null);
  clock += 5 * G.HOUR;
  const s = (await call('GET', '/api/state', p.token)).body.state, a = s.away, r1 = (await call('GET', '/api/report?days=2', p.token)).body.days;
  const sum = (d: G.DayStat[], k: 'revenue' | 'profit' | 'customers' | 'extra') => d.reduce((x, y) => x + y[k], 0);
  assert.ok(a.customers > 0); assert.equal(a.ms, 5 * G.HOUR); assert.equal(a.delivered, 1); assert.equal(s.gains.length, 0);
  assert.equal(a.revenue, sum(r1, 'revenue') - sum(r0, 'revenue')); assert.equal(a.customers, sum(r1, 'customers') - sum(r0, 'customers'));
  assert.equal(a.expenses + a.profit + a.extra, a.revenue); assert.equal(a.profit, s.balances.usd - before.balances.usd);
  assert.equal((await call('GET', '/api/state', p.token)).body.state.away, null);
  await invariants();
});

test('T2: eşzamanlı istekler: tek iş başlar, bakiye ve stok eksiye düşmez', async () => {
  const p = await player();
  const r = await Promise.all(Array.from({ length: 12 }, () => act(p, 'serve', { businessId: p.biz })));
  assert.equal(r.filter((x) => x.status === 200).length, 1);
  const key = randomUUID();
  const same = await Promise.all(Array.from({ length: 6 }, () => act(p, 'order', { businessId: p.biz, items: [{ product: 'gida', qty: 100 }] }, key)));
  assert.ok(same.every((x) => x.status === 200));
  assert.equal((await pool.query('SELECT 1 FROM stock_order WHERE business_id=$1', [p.biz])).rowCount, 1);
  const st = (await call('GET', '/api/state', p.token)).body.state;
  const all = await Promise.all(Array.from({ length: 10 }, () => act(p, 'order', { businessId: p.biz, items: [{ product: 'gida', qty: 400 }] })));
  const paid = all.filter((x) => x.status === 200).length * 400 * 180;
  const after = (await call('GET', '/api/state', p.token)).body.state;
  assert.ok(all.some((x) => x.status === 409));
  assert.equal(st.balances.usd - after.balances.usd, paid);
  assert.ok(after.balances.usd >= 0);
  await invariants();
});

test('T4: seviye kilidi API düzeyinde geçilemez; yazılmamış bölüm açıkça bildirilir', async () => {
  const p = await player();
  const hire = await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 1, count: 1 });
  assert.deepEqual([hire.status, hire.body.error, hire.body.data.level], [403, 'LEVEL_LOCKED', 2]);
  assert.equal((await act(p, 'upgrade', { businessId: p.biz })).status, 403);
  await setLevel(p, 8);
  const c8 = await call('GET', '/api/features/clan', p.token);
  assert.deepEqual([c8.status, c8.body.data.level], [403, 10]);
  await setLevel(p, 10);
  assert.equal((await call('GET', '/api/features/clan', p.token)).status, 501);
  assert.equal((await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 5, count: 1 })).body.data.level, 20);
  assert.equal((await act(p, 'constructor')).status, 404);
});

test('T5: kasiyer yokken otomatik satış yok; personel yalnız kendi işini yapar', async () => {
  const p = await player();
  const before = (await act(p, 'sync')).body.state.player.salesTotal;
  clock += 20 * G.HOUR;
  const s = (await act(p, 'sync')).body.state;
  assert.equal(s.player.salesTotal, before);
  await setLevel(p, 2);
  assert.equal((await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 1, count: 3 })).body.error, 'NO_SLOT');
  assert.equal((await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 2, count: 1 })).status, 200);
  clock += 12 * G.HOUR;
  const c = (await act(p, 'sync')).body.state;
  assert.ok(c.player.salesTotal > 0);
  const b = c.businesses[0];
  assert.ok(b.stock.every((l: any) => l.shelf < 3), 'reyon görevlisi yoksa raf boşalır');
  assert.ok(b.stock.some((l: any) => l.depot > 0));
});

test('T5: çevrimdışı kazanç süreyle sınırlı ve tekrar alınamaz', async () => {
  const run = async (hours: number) => {
    const p = await player();
    await setLevel(p, 2);
    await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 2, count: 1 });
    await act(p, 'hire', { businessId: p.biz, role: 'reyon', stars: 2, count: 1 });
    clock += hours * G.HOUR;
    const a = (await act(p, 'sync')).body.state.player.salesTotal;
    assert.equal((await act(p, 'sync')).body.state.player.salesTotal, a);
    return a;
  };
  const four = await run(4), day = await run(24);
  assert.ok(four > 0);
  assert.ok(Math.abs(day - four) / four < 0.05, `${four} ${day}`);
});

test('T5: fazla ve verimsiz kadro net kârı %20 altına indirir', () => {
  let i = 0; const id = () => 'x' + i++;
  let t = Date.UTC(2027, 0, 4);
  const g = G.newAggregate('p', 'Al', 'Al', 0, '34', t, id);
  G.runAction(g, 'openBusiness', { sector: 'market', districtId: '34-umraniye', name: 'Dükkân' }, t, id);
  const b = g.businesses[0];
  b.level = 6;
  G.addStaff(b, 'kasa', 1, 1); G.addStaff(b, 'mudur', 5, 4);
  for (let h = 0; h < 72; h++) { t += G.HOUR; G.settle(g, t, id); }
  const sum = (k: 'revenue' | 'profit' | 'extra') => g.dayDelta.reduce((a, d) => a + d[k], 0);
  assert.ok(sum('extra') > 0);
  assert.ok((sum('profit') - sum('extra')) / sum('revenue') < 0.15);
});

test('Kapalı kalan işletme sınırsız borç biriktirmez', async () => {
  const p = await player();
  await setLevel(p, 2);
  await act(p, 'hire', { businessId: p.biz, role: 'kasa', stars: 1, count: 1 });
  clock += 120 * G.DAY;
  await pool.query('UPDATE session SET expires_at=$1', [clock + G.DAY]); // 30 günde oturum düşer; burada yalnız ekonomi sınanıyor
  const s = (await act(p, 'sync')).body.state;
  assert.ok(s.balances.usd > 2000_00, 'dört ay sonra kasa korunur');
  assert.equal(s.businesses[0].gap, 0);
  await invariants();
});

test('Geliştirme: sunucu süresi, iptal iadesi, kapasite artışı %15–30, anında ciro patlaması yok', async () => {
  for (let l = 1; l < G.CAPACITY.length; l++) { const r = G.CAPACITY[l] / G.CAPACITY[l - 1]; assert.ok(r > 1.149 && r < 1.301); }
  const p = await player();
  await setLevel(p, 3);
  const a = (await act(p, 'sync')).body.state.balances.usd;
  assert.equal((await act(p, 'upgrade', { businessId: p.biz })).status, 200);
  assert.equal((await act(p, 'upgrade', { businessId: p.biz })).body.error, 'UPGRADE_RUNNING');
  const cost = G.upgradeInfo(G.sectorOf('market'), 1)!.cost;
  const c = (await act(p, 'cancelUpgrade', { businessId: p.biz })).body.state.balances.usd;
  assert.equal(a - c, cost - Math.floor(cost * 0.9));
  const up = (await act(p, 'upgrade', { businessId: p.biz })).body.state;
  clock = up.businesses[0].upgrade.endAt - 1;
  assert.equal((await call('GET', '/api/state', p.token)).body.state.businesses[0].level, 1);
  const d0 = (await act(p, 'sync')).body.state.businesses[0].demandRate;
  clock += 2;
  const b = (await call('GET', '/api/state', p.token)).body.state.businesses[0];
  assert.equal(b.level, 2);
  assert.ok(b.demandRate <= d0 * 1.02, 'talep geliştirme anında sıçramaz');
});

test('Şube: seviye 6, artan maliyet, açılış süresi', async () => {
  const p = await player();
  const body = { sector: 'kafe', districtId: '34-kadikoy', name: 'İkinci' };
  assert.equal((await act(p, 'openBusiness', body)).status, 403);
  await setLevel(p, 6); await grant(p, 50_000_00);
  const r = await act(p, 'openBusiness', body);
  assert.equal(r.status, 200);
  assert.equal((await act(p, 'serve', { businessId: r.body.result.businessId })).body.error, 'NOT_OPEN_YET');
  assert.equal((await act(p, 'openBusiness', body)).body.error, 'BUSINESS_LIMIT');
  await invariants();
});

test('Görev ödülü bir kez alınır; sahte ilerleme kabul edilmez', async () => {
  const p = await player();
  assert.equal((await act(p, 'claimQuest', { questId: 'q1' })).body.error, 'QUEST_INCOMPLETE');
  for (let i = 0; i < 3; i++) { assert.equal((await act(p, 'serve', { businessId: p.biz })).status, 200); clock += 9_000; }
  const r = await Promise.all([1, 2, 3].map(() => act(p, 'claimQuest', { questId: 'q1' })));
  assert.deepEqual(r.map((x) => x.body.error ?? "ok").sort(), ["ALREADY_CLAIMED", "ALREADY_CLAIMED", "ok"]);
});

test('Yetki: başka oyuncunun işletmesine erişilemez; oturum iptali çalışır', async () => {
  const a = await player(), b = await player();
  assert.equal((await act(b, 'order', { businessId: a.biz, items: [{ product: 'gida', qty: 1 }] })).status, 404);
  assert.equal((await call('GET', `/api/report?businessId=${a.biz}`, b.token)).body.days.length, 0);
  assert.equal((await call('GET', '/api/state')).status, 401);
  assert.equal((await call('POST', '/api/auth/login', undefined, { username: 'oyuncu1', password: 'yanlis-parola' })).status, 401);
  await call('POST', '/api/auth/logout', b.token);
  assert.equal((await call('GET', '/api/state', b.token)).status, 401);
  const db = JSON.stringify((await pool.query('SELECT password_hash FROM app_user LIMIT 1')).rows[0]);
  assert.ok(!db.includes('gizli'));
});

test('Geçersiz girdi: eksi, kesirli, emoji ve HTML reddedilir', async () => {
  const p = await player();
  for (const qty of [-5, 0, 1.5, '3', null, 1e300]) assert.equal((await act(p, 'order', { businessId: p.biz, items: [{ product: 'gida', qty }] })).status, 400, String(qty));
  assert.equal((await act(p, 'fire', { businessId: p.biz, role: 'kasa', stars: 1, count: -1 })).status, 400);
  for (const name of ['<b>x</b>', 'Süper 🏆', 'a']) {
    const { token } = (await call('POST', '/api/auth/register', undefined, { username: 'u' + ++n, password: 'gizli-parola-1' })).body;
    assert.equal((await call('POST', '/api/company', token, { name: 'Ali', company: name, logo: 1, cityId: '34' })).status, 400);
  }
  assert.equal((await call('POST', '/api/actions/sync', p.token, {})).body.error, 'IDEMPOTENCY_KEY_REQUIRED');
});

test('Defter değiştirilemez; saat geri alınması gelir üretmez', async () => {
  await assert.rejects(pool.query('UPDATE ledger_entry SET amount = 1'), /append-only/);
  const p = await player();
  const a = (await act(p, 'sync')).body.state;
  clock -= 5 * G.HOUR;
  const b = (await act(p, 'sync')).body.state;
  assert.equal(b.balances.usd, a.balances.usd);
  assert.ok(b.serverNow >= a.serverNow);
  clock += 5 * G.HOUR;
});

test('Rastgele oyun: 400 işlem boyunca defter, stok ve kâr tavanı tutarlı', async () => {
  const p = await player();
  await setLevel(p, 12); await grant(p, 40_000_00);
  let seed = 7; const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
  let ok = 0;
  for (let i = 0; i < 400; i++) {
    clock += [2_000, 9_000, 60_000, 1_800_000, 5 * G.HOUR][rnd(5)];
    const role = G.ROLES[rnd(4)], stars = 1 + rnd(4);
    const [name, body] = ([
      ['serve', {}], ['shelve', {}], ['order', { items: [{ product: ['gida', 'icecek', 'atistirma'][rnd(3)], qty: 1 + rnd(300) }] }],
      ['hire', { role, stars, count: 1 }], ['fire', { role, stars, count: 1 }], ['train', { role, stars, count: 1 }], ['upgrade', {}], ['sync', {}],
    ] as [string, object][])[rnd(8)];
    const r = await act(p, name, { businessId: p.biz, ...body });
    assert.ok(r.status < 500, JSON.stringify(r.body));
    if (r.status === 200) ok++;
  }
  assert.ok(ok > 150, String(ok));
  await invariants();
  const d = (await pool.query('SELECT sum(revenue) r, sum(profit) p FROM business_day WHERE business_id=$1', [p.biz])).rows[0];
  assert.ok(Number(d.p) <= Number(d.r) * 0.2);
  const cum = (await pool.query('SELECT cum_revenue c FROM business WHERE id=$1', [p.biz])).rows[0].c;
  assert.equal(cum, d.r);
});
