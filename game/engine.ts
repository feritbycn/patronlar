import {
  BILL_KEYS, COST_KEYS, DEFAULT_TUNING, applyTuning, configVersion, DAY, DEPOSIT, EXP_PER_CENTS, FEATURES, HOUR, LIVE_DEMAND, MANUAL_MS, MAX_BIZ_LEVEL,
  OPENING_STOCK_H, PERIOD, PRESENCE_MS, PROFIT_MAX_PERMILLE, PROFIT_PERMILLE, QUESTS, ROLES, SLOTS, START_CASH, STAR_LEVEL, TRAIN_H,
  UPGRADE_CANCEL_REFUND, branchCost, branchMs, customersCap, depotCap, hireCost, leadMs, levelFromExp, manualBatch,
  maxBusinesses, productCost, queueCap, registers, roleLevel, revenueCap, sectorOf, shelfCap, titleOf, trainCost, upgradeInfo,
  type CostKey, type JobType, type QuestCfg, type Role, type Tuning,
} from './config.ts';
import { cityLock, cityOf, districtOf, placeCoefs, sectorAllowed } from './geo.ts';
import { addStaff, applyEvents, demandRate, emptyResult, liveRate, offlineCapMs, rentRate, serveRate, simulate, totalHeads, wageRate } from './sim.ts';
import { GameError, type Aggregate, type Business, type DayStat, type Player } from './types.ts';

export type NewId = () => string;
export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10); // UTC takvim günü
const nextMidnight = (ms: number) => (Math.floor(ms / DAY) + 1) * DAY;

/* ---------------- Ayar sürümleri ---------------- */
export interface ConfigRelease { version: number; at: number; data: Tuning }
let timeline: ConfigRelease[] = [];
/** Yayımlanan ayarlar, yürürlük anına göre. Motor tamamen senkron çalıştığı için geçici geçiş güvenlidir. */
export function setConfigTimeline(list: ConfigRelease[]) { timeline = [...list].sort((a, b) => a.at - b.at || a.version - b.version); }
export function releaseAt(t: number): ConfigRelease {
  let r: ConfigRelease = { version: 0, at: 0, data: DEFAULT_TUNING };
  for (const x of timeline) if (x.at <= t) r = x;
  return r;
}
export function useConfigAt(t: number) { const r = releaseAt(t); applyTuning(r.data, r.version); return r; }

/* ---------------- Defter ---------------- */
export const acc = {
  usd: (p: string) => `p:${p}:usd`,
  gold: (p: string) => `p:${p}:gold`,
  gem: (p: string) => `p:${p}:gem`,
  reserve: (b: string, k: CostKey) => `b:${b}:rezerv:${k}`,
  fund: (b: string) => `b:${b}:fon`,
  payable: (b: string, k: 'kira' | 'personel') => `b:${b}:borc:${k}`, // ayrılmış, ödeme günü bekleyen
  gap: (b: string, k: 'kira' | 'personel') => `b:${b}:acik:${k}`, // karşılanmamış tahakkuk (<= 0)
  deposit: (b: string) => `b:${b}:depozito`,
};
const MAX_BALANCE = 9_000_000_000_000_000;
export const isSystem = (a: string) => a.startsWith('sys:');
export const mayBeNegative = (a: string) => a.includes(':acik:');
export const bal = (g: Aggregate, a: string) => g.accounts[a] ?? 0;

/** Tek para giriş noktası: toplamı sıfır olmayan veya bakiyeyi eksiye düşüren kayıt reddedilir. */
export function post(g: Aggregate, now: number, id: string, reason: string, source: string, businessId: string | null, moves: [string, number][]) {
  const net = new Map<string, number>();
  for (const [a, v] of moves) {
    if (!Number.isSafeInteger(v)) throw new Error(`non-integer amount ${a} ${v}`);
    net.set(a, (net.get(a) ?? 0) + v);
  }
  const entries = [...net].filter(([, v]) => v !== 0).map(([account, amount]) => ({ account, amount }));
  if (!entries.length) return;
  if (entries.reduce((a, e) => a + e.amount, 0) !== 0) throw new Error(`unbalanced ledger entry: ${reason}`);
  for (const e of entries) {
    if (isSystem(e.account)) continue;
    const v = bal(g, e.account) + e.amount;
    if (v < 0 && !mayBeNegative(e.account)) {
      if (e.account === acc.usd(g.player.id)) throw new GameError('INSUFFICIENT_FUNDS', 409, { missing: -v });
      throw new Error(`negative balance ${e.account} ${v}`);
    }
    if (v > MAX_BALANCE) throw new GameError('BALANCE_LIMIT', 409);
  }
  for (const e of entries) if (!isSystem(e.account)) g.accounts[e.account] = bal(g, e.account) + e.amount;
  g.newTx.push({ id, at: now, reason, source, businessId, configVersion: configVersion(), entries });
}

/* ---------------- Oyuncu ---------------- */
export const expOf = (p: Player) => Math.max(0, p.bonusExp + (p.adminExp ?? 0) + Math.floor(p.salesTotal / EXP_PER_CENTS));
export const playerLevel = (p: Player) => levelFromExp(expOf(p)).level;
export const countryIdOf = (p: Player) => p.countryId ?? cityOf(p.cityId)?.country ?? 'tr'; // eski deneme kayıtlarında ülke yok
export const featureLevel = (id: string) => FEATURES.find((f) => f.id === id)?.level ?? 1;
export const lockOf = (c: Parameters<typeof cityLock>[0], p: { cityId: string; countryId: string }, level: number) => cityLock(c, p, level, { branch: featureLevel('branch_city'), abroad: featureLevel('abroad') });
export function requireFeature(p: Player, id: string) {
  const f = FEATURES.find((x) => x.id === id);
  if (!f) throw new GameError('NOT_FOUND', 404);
  if (playerLevel(p) < f.level) throw new GameError('LEVEL_LOCKED', 403, { level: f.level, feature: f.name, key: `feature.${id}` });
  if (!f.ready) throw new GameError('NOT_AVAILABLE', 501, { feature: f.name, key: `feature.${id}` });
}

export function newAggregate(id: string, name: string, company: string, logo: number, cityId: string, now: number, newId: NewId): Aggregate {
  const g: Aggregate = {
    player: { id, name, company, logo, cityId, countryId: cityOf(cityId)?.country ?? 'tr', createdAt: now, lastSeen: now, salesTotal: 0, bonusExp: 0, adminExp: 0, playMs: 0, served: 0, shelved: 0, ordered: 0, hired: 0, upgraded: 0, claimed: [] },
    businesses: [], jobs: [], accounts: {}, newTx: [], dayDelta: [],
  };
  post(g, now, newId(), 'baslangic_sermayesi', 'sistem', null, [['sys:hibe', -START_CASH], [acc.usd(id), START_CASH]]);
  return g;
}

/* ---------------- Satış ve gider ---------------- */
function addDay(g: Aggregate, b: Business, at: number, d: Partial<DayStat>) {
  const day = dayOf(at);
  let row = g.dayDelta.find((x) => x.businessId === b.id && x.day === day);
  if (!row) g.dayDelta.push((row = { businessId: b.id, day, revenue: 0, profit: 0, rent: 0, wages: 0, extra: 0, fund: 0, customers: 0, lost: 0 }));
  for (const k of ['revenue', 'profit', 'rent', 'wages', 'extra', 'fund', 'customers', 'lost'] as const) row[k] += d[k] ?? 0;
}

/**
 * Ciroyu %20 net kâr ve %80 gider rezervi olarak böler. Paylar birikimli ciro üzerinden
 * aşağı yuvarlanır; böylece satışı küçük parçalara bölmek fazladan kâr üretmez.
 */
export function splitRevenue(sector: string, cumBefore: number, revenue: number) {
  const s = sectorOf(sector);
  if (PROFIT_PERMILLE > PROFIT_MAX_PERMILLE) throw new Error('profit cap exceeded');
  const part = (permille: number) => Math.floor(((cumBefore + revenue) * permille) / 1000) - Math.floor((cumBefore * permille) / 1000);
  const profit = part(PROFIT_PERMILLE);
  const alloc = {} as Record<CostKey, number>;
  let rest = revenue - profit;
  for (const k of COST_KEYS) if (k !== 'urun') { alloc[k] = part(s.shares[k]); rest -= alloc[k]; }
  alloc.urun = rest;
  return { profit, alloc };
}
export function postSale(g: Aggregate, b: Business, revenue: number, at: number, newId: NewId) {
  if (revenue <= 0) return { profit: 0, exp: 0 };
  const before = Math.floor(g.player.salesTotal / EXP_PER_CENTS);
  const { profit, alloc } = splitRevenue(b.sector, b.cumRevenue, revenue);
  post(g, at, newId(), 'satis', 'normal_oyun', b.id, [
    ['sys:musteriler', -revenue], [acc.usd(g.player.id), profit],
    ...COST_KEYS.map((k) => [acc.reserve(b.id, k), alloc[k]] as [string, number]),
  ]);
  b.cumRevenue += revenue;
  g.player.salesTotal += revenue;
  addDay(g, b, at, { revenue, profit });
  return { profit, exp: Math.floor(g.player.salesTotal / EXP_PER_CENTS) - before };
}

/** Tahakkuku ilgili rezervden ayırır; yetmeyen kısım gün sonuna kadar açık kalır. */
function accrue(g: Aggregate, b: Business, k: 'kira' | 'personel', amount: number, at: number, newId: NewId) {
  const res = acc.reserve(b.id, k), gap = acc.gap(b.id, k);
  const owed = amount - bal(g, gap); // önceki açık dahil
  const pay = Math.min(owed, bal(g, res));
  post(g, at, newId(), `tahakkuk_${k}`, 'normal_oyun', b.id, [[res, -pay], [gap, pay - amount], [acc.payable(b.id, k), amount]]);
  if (amount) addDay(g, b, at, k === 'kira' ? { rent: amount } : { wages: amount });
}
export const gapTotal = (g: Aggregate, b: Business) => -(bal(g, acc.gap(b.id, 'kira')) + bal(g, acc.gap(b.id, 'personel')));
const gapLimit = (b: Business) => (rentRate(b) + wageRate(b)) * 72;
export const isSuspended = (g: Aggregate, b: Business) => gapTotal(g, b) > gapLimit(b);

/** Gün kapanışı: açık fondan, sonra kasadan kapanır; faturalar ödenir; fazla rezerv fona geçer. */
export function closeDay(g: Aggregate, b: Business, at: number, newId: NewId) {
  const usd = acc.usd(g.player.id), fund = acc.fund(b.id);
  for (const k of ['kira', 'personel'] as const) {
    const gap = acc.gap(b.id, k), res = acc.reserve(b.id, k);
    let owed = -bal(g, gap);
    if (owed > 0) {
      const f = Math.min(owed, bal(g, fund)); owed -= f;
      const c = Math.min(owed, bal(g, usd));
      post(g, at, newId(), `gider_acigi_${k}`, 'normal_oyun', b.id, [[fund, -f], [usd, -c], [gap, f + c]]);
      addDay(g, b, at, { extra: c, fund: f });
    }
    const extra = bal(g, res);
    post(g, at, newId(), 'rezerv_fazlasi_fona', 'normal_oyun', b.id, [[res, -extra], [fund, extra]]);
  }
  const bills = BILL_KEYS.map((k) => [acc.reserve(b.id, k), -bal(g, acc.reserve(b.id, k))] as [string, number]);
  post(g, at, newId(), 'faturalar', 'normal_oyun', b.id, [...bills, ['sys:faturalar', -bills.reduce((a, x) => a + x[1], 0)]]);
}
/** 30 günlük kira/maaş, ayrılmış rezervden ödenir; kasadan ikinci kez kesilmez. */
function payDue(g: Aggregate, b: Business, now: number, newId: NewId) {
  for (const [k, field] of [['kira', 'rentDueAt'], ['personel', 'wageDueAt']] as const) {
    if (b[field] > now) continue;
    const a = acc.payable(b.id, k), v = bal(g, a);
    post(g, now, newId(), `odeme_${k}`, 'normal_oyun', b.id, [[a, -v], [`sys:${k}`, v]]);
    while (b[field] <= now) b[field] += PERIOD;
  }
}

/** Tüm işletmeleri şimdiye getirir. Her yazma işleminden önce çağrılır; tekrar çağrısı yeni gelir üretmez. */
export function settle(g: Aggregate, now: number, newId: NewId, present = true) {
  // Arada yürürlüğe giren ayar varsa önceki süre eski ayarla kapatılır; değişiklik geriye dönük işlemez.
  const from = Math.min(now, ...g.businesses.map((b) => b.simAt)), gone = now - g.player.lastSeen;
  const sum = () => g.dayDelta.reduce((a, d) => ({ customers: a.customers + d.customers, lost: a.lost + d.lost, revenue: a.revenue + d.revenue, profit: a.profit + d.profit, extra: a.extra + d.extra }), { customers: 0, lost: 0, revenue: 0, profit: 0, extra: 0 });
  const was = sum(); g.gains = []; g.away = null; g.events = { delivered: 0, upgraded: 0 };
  for (const r of timeline) if (r.at > from && r.at < now) { useConfigAt(r.at - 1); settleSegment(g, r.at, newId, false); }
  useConfigAt(now);
  settleSegment(g, now, newId, present);
  if (present && gone >= AWAY_MS && g.businesses.length) {
    const d = sum(), revenue = d.revenue - was.revenue, profit = d.profit - was.profit, extra = d.extra - was.extra;
    g.away = { ms: gone, customers: d.customers - was.customers, lost: d.lost - was.lost, revenue, expenses: revenue - profit, extra, profit: profit - extra, ...g.events,
      empty: g.businesses.flatMap((b) => b.stock.filter((l) => l.shelf + l.depot < (sectorOf(b.sector).products.find((x) => x.id === l.product)?.qty ?? 1)).map((l) => ({ businessId: b.id, product: l.product }))) };
    g.gains = []; // uzun aradan sonra tek tek kazanç yerine özet gösterilir
  }
  delete g.events;
}
/** Bu kadar aradan sonra dönüş özeti gösterilir. */
const AWAY_MS = 15 * 60_000;
/** present=false: yönetici işlemi; oyuncu çevrimiçi sayılmaz. */
function settleSegment(g: Aggregate, now: number, newId: NewId, present: boolean) {
  const p = g.player;
  if (present && now < p.lastSeen) now = p.lastSeen; // sunucu saati geri gitse bile zaman geri sarılmaz
  const done = g.jobs.filter((j) => j.endAt <= now), live = present && now - p.lastSeen <= PRESENCE_MS;
  for (const b of g.businesses) {
    const openUntil = isSuspended(g, b) ? b.simAt : p.lastSeen + Math.max(PRESENCE_MS, offlineCapMs(b));
    const mine = done.filter((j) => j.businessId === b.id), staff = { customers: 0, revenue: 0, profit: 0, exp: 0 };
    for (const j of mine) { if (j.type === 'shelve') for (const it of j.items) b.stock.find((x) => x.product === it.product)!.shelf += it.qty; if (j.type === 'clean') b.clean = 1; }
    // Sonradan eklenen ürünler için boş stok satırı aç.
    for (const x of sectorOf(b.sector).products) if (!b.stock.some((l) => l.product === x.id)) b.stock.push({ product: x.id, shelf: 0, depot: 0, carry: 0 });
    let t = b.simAt;
    while (t < now) {
      const mid = nextMidnight(t);
      // Kapanıştan sonra günleri tek tek dolaşmadan atla.
      const end = t >= openUntil ? now : Math.min(mid, now);
      const r = simulate(b, t, end, openUntil, bal(g, acc.reserve(b.id, 'urun')), newId, live);
      const got = postSale(g, b, r.revenue, end - 1, newId);
      staff.customers += r.customers; staff.revenue += r.revenue; staff.profit += got.profit; staff.exp += got.exp;
      if (g.events) { g.events.delivered += r.delivered; g.events.upgraded += r.upgraded; }
      if (r.purchases) post(g, end - 1, newId(), 'urun_alimi', 'normal_oyun', b.id, [[acc.reserve(b.id, 'urun'), -r.purchases], ['sys:tedarikci', r.purchases]]);
      accrue(g, b, 'kira', r.rent, end - 1, newId);
      accrue(g, b, 'personel', r.wages, end - 1, newId);
      addDay(g, b, end - 1, { customers: r.customers, lost: Math.round(r.lost) });
      p.upgraded += r.upgraded;
      if (end >= mid) closeDay(g, b, mid - 1, newId);
      t = end;
    }
    if (staff.revenue) g.gains?.push({ id: newId(), businessId: b.id, by: 'personel', type: 'serve', ...staff });
    for (const j of mine) {
      const got = j.type === 'serve' ? postSale(g, b, j.revenue, now, newId) : { profit: 0, exp: 0 };
      if (j.type === 'serve') { addDay(g, b, now, { customers: j.customers }); b.service += (1 - b.service) * 0.01 * j.customers; p.served += j.customers; }
      if (j.type === 'shelve') p.shelved++;
      g.gains?.push({ id: j.id, businessId: b.id, by: 'sen', type: j.type, customers: j.customers, revenue: j.revenue, ...got });
    }
    payDue(g, b, now, newId);
  }
  if (done.length) g.jobs = g.jobs.filter((j) => j.endAt > now);
  if (present) {
    if (now - p.lastSeen <= PRESENCE_MS) p.playMs = (p.playMs ?? 0) + now - p.lastSeen;
    p.lastSeen = now;
  }
}

/* ---------------- Eylemler ---------------- */
const biz = (g: Aggregate, id: string) => {
  const b = g.businesses.find((x) => x.id === id);
  if (!b) throw new GameError('NOT_FOUND', 404);
  return b;
};
const openBiz = (g: Aggregate, id: string, now: number) => {
  const b = biz(g, id);
  if (b.opensAt > now) throw new GameError('NOT_OPEN_YET', 409);
  return b;
};
const notInArrears = (g: Aggregate, b: Business) => {
  if (bal(g, acc.usd(g.player.id)) === 0 && gapTotal(g, b) > 0) throw new GameError('IN_ARREARS', 409);
};
const int = (v: unknown, min: number, max: number) => {
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw new GameError('INVALID_INPUT', 400);
  return v as number;
};
const text = (v: unknown, min: number, max: number) => {
  const s = typeof v === 'string' ? v.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (s.length < min || s.length > max || /[<>\p{C}]/u.test(s) || /\p{Extended_Pictographic}/u.test(s)) throw new GameError('INVALID_NAME', 400);
  return s;
};
const roleOf = (v: unknown) => {
  if (!ROLES.includes(v as Role)) throw new GameError('INVALID_INPUT', 400);
  return v as Role;
};
export const validName = text;

/** İşler birbirini kilitlemez: satış kasa sayısı kadar, raf ve temizlik işletme başına birer tane. */
const startJob = (g: Aggregate, b: Business, type: JobType, now: number, newId: NewId, j: { customers?: number; revenue?: number; items?: { product: string; qty: number }[] } = {}) => {
  const job = { id: newId(), businessId: b.id, type, startAt: now, endAt: now + MANUAL_MS[type], customers: 0, revenue: 0, items: [], ...j };
  g.jobs.push(job);
  return { jobId: job.id, endAt: job.endAt };
};
const freeFor = (g: Aggregate, b: Business, type: JobType) => {
  if (g.jobs.filter((j) => j.businessId === b.id && j.type === type).length >= (type === 'serve' ? registers(b.level) : 1)) throw new GameError('JOB_RUNNING', 409);
};
type Args = Record<string, unknown>;
type Action = (g: Aggregate, a: Args, now: number, newId: NewId) => unknown;

export const ACTIONS: Record<string, Action> = {
  openBusiness(g, a, now, newId) {
    const p = g.player, n = g.businesses.length;
    if (n > 0) requireFeature(p, 'branch');
    if (n >= maxBusinesses(playerLevel(p))) throw new GameError('BUSINESS_LIMIT', 403);
    let s, loc;
    try { s = sectorOf(String(a.sector)); loc = districtOf(String(a.districtId)); } catch { throw new GameError('INVALID_INPUT', 400); }
    if (!s.active) throw new GameError('NOT_AVAILABLE', 403, { feature: s.name, key: `sector.${s.id}` });
    if (playerLevel(p) < s.minLevel) throw new GameError('LEVEL_LOCKED', 403, { level: s.minLevel, feature: s.name, key: `sector.${s.id}` });
    const lock = lockOf(loc.city, { cityId: p.cityId, countryId: countryIdOf(p) }, playerLevel(p));
    if (lock?.code === 'closed') throw new GameError('CITY_CLOSED', 403);
    if (lock) throw new GameError('LEVEL_LOCKED', 403, lock.code === 'country' ? { level: lock.level, feature: loc.city.name, city: loc.city.id } : { level: lock.level, feature: loc.city.name, key: `feature.${lock.code}` });
    if (!sectorAllowed(loc.city, s.id)) throw new GameError('SECTOR_NOT_HERE', 403);
    const name = text(a.name, 2, 24);
    const total = branchCost(s, n);
    const id = newId();
    const opensAt = now + branchMs(n);
    const stock = s.products.map((x) => ({
      product: x.id, carry: 0,
      shelf: Math.min(shelfCap(s, 1, x), 12),
      depot: Math.ceil(customersCap(s, 1) * x.weight * x.qty * OPENING_STOCK_H),
    }));
    const stockCost = stock.reduce((sum, l) => sum + (l.shelf + l.depot) * productCost(s, s.products.find((x) => x.id === l.product)!), 0);
    post(g, now, newId(), 'isletme_kurulus', 'yatirim', id, [
      [acc.usd(p.id), -total], [acc.deposit(id), DEPOSIT], ['sys:tedarikci', stockCost], ['sys:kurulus', total - DEPOSIT - stockCost],
    ]);
    const co = placeCoefs(loc.city, loc.district, s.id);
    g.businesses.push({
      id, name, sector: s.id, districtId: loc.district.id, level: 1, createdAt: now, opensAt,
      upgradeTo: null, upgradeStartAt: null, upgradeEndAt: null, upgradeCost: 0, simAt: now,
      rentCoef: co.rent, demandCoef: co.demand, leadCoef: co.lead, cityId: loc.city.id,
      clean: 1, queue: 8, satisfaction: 3.5, service: 0.8, demandLevel: n === 0 ? 2.2 : 0.8, serveCarry: 0, shelveCarry: 0, rentRem: 0, wageRem: 0,
      cumRevenue: 0, invested: total - DEPOSIT - stockCost, autoOrder: true, rentDueAt: opensAt + PERIOD, wageDueAt: opensAt + PERIOD,
      staff: [], trainings: [], stock, orders: [],
    });
    return { businessId: id };
  },

  serve(g, a, now, newId) {
    const b = openBiz(g, String(a.businessId), now);
    freeFor(g, b, 'serve');
    const s = sectorOf(b.sector);
    const n = Math.min(manualBatch(b.level), Math.floor(b.queue));
    if (n < 1) throw new GameError('NO_CUSTOMER', 409);
    // Müşteriler, rafta ürünü olan kalemlerden ağırlığa göre alışveriş yapar.
    const items: { product: string; qty: number }[] = [];
    let revenue = 0, served = 0;
    for (let i = 0; i < n; i++) {
      const can = s.products.filter((x) => b.stock.find((l) => l.product === x.id)!.shelf >= x.qty);
      if (!can.length) break;
      for (const x of s.products) b.stock.find((l) => l.product === x.id)!.carry += x.weight;
      const x = can.sort((q, w) => b.stock.find((l) => l.product === w.id)!.carry - b.stock.find((l) => l.product === q.id)!.carry)[0];
      const l = b.stock.find((y) => y.product === x.id)!;
      l.carry = Math.max(0, l.carry - 1);
      l.shelf -= x.qty; revenue += x.qty * x.price; served++;
      const it = items.find((y) => y.product === x.id);
      if (it) it.qty += x.qty; else items.push({ product: x.id, qty: x.qty });
    }
    if (!served) throw new GameError('SHELF_EMPTY', 409);
    for (const l of b.stock) l.carry = Math.min(l.carry, 1);
    b.queue -= served;
    return startJob(g, b, 'serve', now, newId, { customers: served, revenue, items });
  },

  shelve(g, a, now, newId) {
    const b = openBiz(g, String(a.businessId), now);
    freeFor(g, b, 'shelve');
    const s = sectorOf(b.sector);
    const items = [];
    for (const x of s.products) {
      const l = b.stock.find((y) => y.product === x.id)!;
      const qty = Math.min(l.depot, Math.max(0, shelfCap(s, b.level, x) - l.shelf));
      if (qty > 0) { l.depot -= qty; items.push({ product: x.id, qty }); }
    }
    if (!items.length) throw new GameError(b.stock.some((l) => l.depot > 0) ? 'SHELF_FULL' : 'DEPOT_EMPTY', 409);
    return startJob(g, b, 'shelve', now, newId, { items });
  },

  /** Temizlik para kazandırmaz; memnuniyeti ve gelecek müşteriyi etkiler. */
  clean(g, a, now, newId) {
    const b = openBiz(g, String(a.businessId), now);
    freeFor(g, b, 'clean');
    if (b.clean > 0.95) throw new GameError('ALREADY_CLEAN', 409);
    return startJob(g, b, 'clean', now, newId);
  },

  /** Ürün siparişi: önce ürün rezervi, yetmezse kasa (stok sermayesi). */
  order(g, a, now, newId) {
    const b = biz(g, String(a.businessId));
    const s = sectorOf(b.sector);
    const lines = Array.isArray(a.items) ? a.items : [];
    if (!lines.length || lines.length > s.products.length) throw new GameError('INVALID_INPUT', 400);
    let total = 0;
    const fresh = [];
    const seen = new Set<string>();
    for (const it of lines as { product?: unknown; qty?: unknown }[]) {
      const x = s.products.find((y) => y.id === it?.product);
      if (!x || seen.has(x.id)) throw new GameError('INVALID_INPUT', 400);
      seen.add(x.id);
      const l = b.stock.find((y) => y.product === x.id)!;
      const room = depotCap(s, b.level, x) - l.depot - b.orders.reduce((q, o) => q + (o.product === x.id ? o.qty : 0), 0);
      const qty = int(it.qty, 1, 1_000_000_000);
      if (qty > room) throw new GameError('DEPOT_FULL', 409, { room: Math.max(0, room) });
      const cost = qty * productCost(s, x);
      total += cost;
      fresh.push({ id: newId(), product: x.id, qty, cost, arriveAt: now + leadMs(b.level, b.leadCoef) });
    }
    const fromReserve = Math.min(total, bal(g, acc.reserve(b.id, 'urun')));
    post(g, now, newId(), 'urun_alimi', 'normal_oyun', b.id, [
      [acc.reserve(b.id, 'urun'), -fromReserve], [acc.usd(g.player.id), fromReserve - total], ['sys:tedarikci', total],
    ]);
    b.orders.push(...fresh);
    g.player.ordered++;
    return { total, fromReserve };
  },

  setAutoOrder(g, a) {
    biz(g, String(a.businessId)).autoOrder = a.on === true;
  },

  hire(g, a, now, newId) {
    requireFeature(g.player, 'staff');
    const b = openBiz(g, String(a.businessId), now);
    notInArrears(g, b);
    const role = roleOf(a.role), stars = int(a.stars, 1, 5), count = int(a.count, 1, 500);
    if (playerLevel(g.player) < roleLevel(role)) throw new GameError('LEVEL_LOCKED', 403, { level: roleLevel(role), feature: role, key: `role.${role}` });
    if (playerLevel(g.player) < STAR_LEVEL[stars]) throw new GameError('LEVEL_LOCKED', 403, { level: STAR_LEVEL[stars], feature: `${stars} yıldızlı personel`, key: 'err.starStaff', n: stars });
    if (totalHeads(b) + count > SLOTS[b.level - 1]) throw new GameError('NO_SLOT', 409);
    const cost = hireCost(sectorOf(b.sector), b.level, role, stars) * count;
    post(g, now, newId(), 'ise_alim', 'yatirim', b.id, [[acc.usd(g.player.id), -cost], ['sys:ik', cost]]);
    addStaff(b, role, stars, count);
    g.player.hired += count;
  },

  fire(g, a) {
    const b = biz(g, String(a.businessId));
    const role = roleOf(a.role), stars = int(a.stars, 1, 5), count = int(a.count, 1, 500);
    const grp = b.staff.find((x) => x.role === role && x.stars === stars);
    if (!grp || grp.count < count) throw new GameError('INVALID_INPUT', 400);
    addStaff(b, role, stars, -count);
  },

  /** Eğitim önce işletme fonundan, kalan kısım kasadan ödenir. */
  train(g, a, now, newId) {
    requireFeature(g.player, 'staff');
    const b = openBiz(g, String(a.businessId), now);
    notInArrears(g, b);
    const role = roleOf(a.role), stars = int(a.stars, 1, 4), count = int(a.count, 1, 500);
    const grp = b.staff.find((x) => x.role === role && x.stars === stars);
    if (!grp || grp.count < count) throw new GameError('INVALID_INPUT', 400);
    const cost = trainCost(sectorOf(b.sector), b.level, role, stars) * count;
    const f = Math.min(cost, bal(g, acc.fund(b.id)));
    post(g, now, newId(), 'egitim', 'yatirim', b.id, [[acc.fund(b.id), -f], [acc.usd(g.player.id), f - cost], ['sys:egitim', cost]]);
    addStaff(b, role, stars, -count);
    b.trainings.push({ id: newId(), role, toStars: stars + 1, count, endAt: now + TRAIN_H[stars] * HOUR });
  },

  upgrade(g, a, now, newId) {
    requireFeature(g.player, 'upgrade');
    const b = openBiz(g, String(a.businessId), now);
    notInArrears(g, b);
    if (b.upgradeEndAt !== null) throw new GameError('UPGRADE_RUNNING', 409);
    if (b.level >= MAX_BIZ_LEVEL) throw new GameError('MAX_LEVEL', 409);
    const u = upgradeInfo(sectorOf(b.sector), b.level)!;
    if (playerLevel(g.player) < u.playerLevel) throw new GameError('LEVEL_LOCKED', 403, { level: u.playerLevel, feature: 'Bu geliştirme', key: 'err.thisUpgrade' });
    post(g, now, newId(), 'gelistirme', 'yatirim', b.id, [[acc.usd(g.player.id), -u.cost], ['sys:insaat', u.cost]]);
    b.upgradeTo = u.to; b.upgradeStartAt = now; b.upgradeEndAt = now + u.ms; b.upgradeCost = u.cost;
  },

  cancelUpgrade(g, a, now, newId) {
    const b = biz(g, String(a.businessId));
    if (b.upgradeEndAt === null) throw new GameError('NO_UPGRADE', 409);
    const refund = Math.floor(b.upgradeCost * UPGRADE_CANCEL_REFUND);
    post(g, now, newId(), 'gelistirme_iptal', 'yatirim', b.id, [['sys:insaat', -refund], [acc.usd(g.player.id), refund]]);
    b.upgradeTo = b.upgradeStartAt = b.upgradeEndAt = null; b.upgradeCost = 0;
    return { refund };
  },

  claimQuest(g, a, now, newId) {
    const q = QUESTS.find((x) => x.id === a.questId);
    if (!q) throw new GameError('NOT_FOUND', 404);
    if (g.player.claimed.includes(q.id)) throw new GameError('ALREADY_CLAIMED', 409);
    if (questProgress(g, q) < q.target) throw new GameError('QUEST_INCOMPLETE', 409);
    g.player.claimed.push(q.id);
    g.player.bonusExp += q.exp;
    post(g, now, newId(), 'gorev_odulu', 'gorev', null, [['sys:hibe', -q.cash], [acc.usd(g.player.id), q.cash]]);
    return { cash: q.cash, exp: q.exp };
  },

  sync() {},
};

export function runAction(g: Aggregate, name: string, args: Args, now: number, newId: NewId) {
  const fn = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined;
  if (!fn) throw new GameError('NOT_FOUND', 404);
  settle(g, now, newId);
  const at = g.player.lastSeen;
  useConfigAt(at);
  const result = fn(g, args ?? {}, at, newId) ?? null;
  return { result, state: view(g, at) };
}

/** Önizleme için: zaman çizelgesine bakmadan, o an uygulanan ayarla çalışır. */
export function runActionRaw(g: Aggregate, name: string, args: Args, now: number, newId: NewId) {
  settleSegment(g, now, newId, true);
  return ACTIONS[name](g, args, g.player.lastSeen, newId);
}

export function questProgress(g: Aggregate, q: QuestCfg) {
  const p = g.player;
  const v = { served: p.served, shelved: p.shelved, ordered: p.ordered, sales: p.salesTotal, hired: p.hired, upgraded: p.upgraded, businesses: g.businesses.length }[q.counter];
  return Math.min(v, q.target);
}

/* ---------------- Görünüm ---------------- */
export function businessWorth(g: Aggregate, b: Business) {
  const s = sectorOf(b.sector);
  const cost = (id: string) => productCost(s, s.products.find((x) => x.id === id)!);
  const stock = b.stock.reduce((a, l) => a + (l.shelf + l.depot) * cost(l.product), 0) + b.orders.reduce((a, o) => a + o.cost, 0);
  // Kiralık bina mülk sayılmaz; yalnız depozito, stok ve yatırımın yarısı.
  return bal(g, acc.deposit(b.id)) + stock + Math.floor(b.invested / 2) - gapTotal(g, b);
}

export function view(g: Aggregate, now: number, live = true) {
  const release = live ? useConfigAt(now) : releaseAt(now);
  const p = g.player;
  const exp = levelFromExp(expOf(p));
  const [, title, badge] = titleOf(exp.level);
  return {
    serverNow: now, config: release.version,
    player: {
      id: p.id, name: p.name, company: p.company, logo: p.logo, cityId: p.cityId, countryId: countryIdOf(p), createdAt: p.createdAt,
      level: exp.level, expInto: exp.into, expNeed: exp.need, title, badge, salesTotal: p.salesTotal,
      netWorth: bal(g, acc.usd(p.id)) + g.businesses.reduce((a, b) => a + businessWorth(g, b), 0),
      maxBusinesses: maxBusinesses(exp.level),
    },
    balances: { usd: bal(g, acc.usd(p.id)), gold: bal(g, acc.gold(p.id)), gem: bal(g, acc.gem(p.id)) },
    jobs: g.jobs, gains: g.gains ?? [], away: g.away ?? null,
    quests: QUESTS.filter((q) => !p.claimed.includes(q.id)).map((q) => ({ ...q, progress: questProgress(g, q) })),
    businesses: g.businesses.map((b) => {
      const s = sectorOf(b.sector);
      const reserves = Object.fromEntries(COST_KEYS.map((k) => [k, bal(g, acc.reserve(b.id, k))])) as Record<CostKey, number>;
      return {
        id: b.id, name: b.name, sector: b.sector, districtId: b.districtId, cityId: b.cityId ?? districtOf(b.districtId).city.id, leadMs: leadMs(b.level, b.leadCoef), level: b.level, opensAt: b.opensAt,
        upgrade: b.upgradeEndAt === null ? null : { to: b.upgradeTo!, startAt: b.upgradeStartAt!, endAt: b.upgradeEndAt, cost: b.upgradeCost },
        queue: b.queue, queueCap: queueCap(s, b.level), registers: registers(b.level), clean: b.clean, satisfaction: b.satisfaction, demandRate: demandRate(b), liveDemand: demandRate(b) * LIVE_DEMAND, serveRate: serveRate(b), liveRate: liveRate(b),
        rentRate: rentRate(b), wageRate: wageRate(b), revenueCap: Math.round(revenueCap(s, b.level)), rentCoef: b.rentCoef,
        autoOrder: b.autoOrder, staff: b.staff, trainings: b.trainings, slots: SLOTS[b.level - 1], heads: totalHeads(b),
        stock: b.stock.map((l) => {
          const x = s.products.find((y) => y.id === l.product)!;
          return { product: l.product, shelf: l.shelf, depot: l.depot, shelfCap: shelfCap(s, b.level, x), depotCap: depotCap(s, b.level, x) };
        }),
        orders: b.orders, reserves, fund: bal(g, acc.fund(b.id)), gap: gapTotal(g, b), suspended: isSuspended(g, b),
        payable: { kira: bal(g, acc.payable(b.id, 'kira')), personel: bal(g, acc.payable(b.id, 'personel')) },
        rentDueAt: b.rentDueAt, wageDueAt: b.wageDueAt, offlineMs: offlineCapMs(b), totalRevenue: b.cumRevenue, worth: businessWorth(g, b),
      };
    }),
  };
}
export type GameState = ReturnType<typeof view>;
export type BusinessView = GameState['businesses'][number];

/** Okuma isteğinde yazmaya değecek bir şey var mı? */
export function needsSettle(g: Aggregate, now: number) {
  if (g.jobs.some((j) => j.endAt <= now)) return true;
  // Kasiyerin önünde müşteri varken kazanç bekletilmez.
  const due = (b: Business) => now - b.simAt >= 2_000 && b.staff.some((x) => x.role === 'kasa') && b.opensAt <= now && b.queue + (demandRate(b) * LIVE_DEMAND * (now - b.simAt)) / HOUR >= 1 && b.stock.some((l) => l.shelf > 0);
  return g.businesses.some((b) => due(b) || now - b.simAt >= 15_000 || (b.upgradeEndAt ?? Infinity) <= now || (b.opensAt > b.simAt && b.opensAt <= now) || b.orders.some((o) => o.arriveAt <= now) || b.trainings.some((t) => t.endAt <= now));
}
export { applyEvents, emptyResult };
