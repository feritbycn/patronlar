import {
  CLEAN_H, CLEAN_MIN, DEMAND_F, EFF, LIVE_DEMAND, MANUAL_MS, registers, HOUR, OFFLINE_H, QUALITY, ROLE_POWER, customersCap, depotCap, equip, leadMs, managersNeeded, productCost, queueCap,
  rentPerHour, sectorOf, shelfCap, tierOf, unitsPerCustomer, wagePerHour, CAPACITY, type Role,
} from './config.ts';
import type { Business } from './types.ts';

export interface SimResult {
  revenue: number; rent: number; wages: number; purchases: number; customers: number; lost: number;
  orderedCount: number; upgraded: number; delivered: number;
}
const STEP = 60_000;

export const power = (b: Business, role: Role) => b.staff.reduce((a, g) => a + (g.role === role ? g.count * EFF[g.stars] : 0), 0);
export const headcount = (b: Business, role?: Role) => b.staff.reduce((a, g) => a + (!role || g.role === role ? g.count : 0), 0);
export const totalHeads = (b: Business) => headcount(b) + b.trainings.reduce((a, t) => a + t.count, 0);
export const managerCover = (b: Business) => Math.min(1, power(b, 'mudur') / managersNeeded(b.level));
export const wageRate = (b: Business) => {
  const s = sectorOf(b.sector);
  return (
    b.staff.reduce((a, g) => a + g.count * wagePerHour(s, b.level, g.role, g.stars), 0) +
    b.trainings.reduce((a, t) => a + t.count * wagePerHour(s, b.level, t.role, t.toStars - 1), 0)
  );
};
export const rentRate = (b: Business) => rentPerHour(sectorOf(b.sector), b.level, b.rentCoef);

/** Saatte gelen müşteri. */
export function demandRate(b: Business) {
  const s = sectorOf(b.sector);
  return customersCap(s, b.level) * 1.1 * b.demandCoef * (0.55 + 0.15 * (b.satisfaction - 1)) * b.demandLevel * DEMAND_F;
}
/** Kasiyerlerin saatte hizmet edebileceği müşteri. */
export function serveRate(b: Business) {
  const s = sectorOf(b.sector);
  const cap = s.k * equip(b.level) * power(b, 'kasa') * (1 + 0.1 * managerCover(b));
  return Math.min(cap, customersCap(s, b.level));
}
/** Oyun açıkken kasiyer sıradakileri ara vermeden geçirir: kişi başı elle hizmet süresi / verim. Satışı yine gelen müşteri sınırlar. */
export function liveRate(b: Business) {
  const n = headcount(b, 'kasa');
  if (!n) return 0;
  return Math.max(serveRate(b), (HOUR / MANUAL_MS.serve) * power(b, 'kasa') * Math.min(1, registers(b.level) / n));
}
/** Oyuncu yokken satışın süreceği süre. */
export function offlineCapMs(b: Business) {
  if (!headcount(b, 'kasa')) return 0;
  if (headcount(b, 'mudur')) {
    const senior = b.staff.some((g) => g.role === 'mudur' && g.stars >= 4);
    return (senior && tierOf(b.level) >= 2 ? OFFLINE_H[3] : OFFLINE_H[2]) * HOUR;
  }
  return (headcount(b, 'reyon') && headcount(b, 'satinalma') ? OFFLINE_H[1] : OFFLINE_H[0]) * HOUR;
}

/** Zamanı gelen teslimat, eğitim ve geliştirmeleri uygular. */
export function applyEvents(b: Business, t: number, r: SimResult) {
  for (const o of b.orders) if (o.arriveAt <= t) { b.stock.find((x) => x.product === o.product)!.depot += o.qty; r.delivered++; }
  b.orders = b.orders.filter((o) => o.arriveAt > t);
  for (const tr of b.trainings) if (tr.endAt <= t) addStaff(b, tr.role, tr.toStars, tr.count);
  b.trainings = b.trainings.filter((x) => x.endAt > t);
  if (b.upgradeEndAt !== null && b.upgradeEndAt <= t) {
    // Talep mutlak olarak aynı kalır; yeni kapasite zamanla dolar.
    b.demandLevel *= CAPACITY[b.level - 1] / CAPACITY[b.upgradeTo! - 1];
    b.level = b.upgradeTo!;
    b.invested += b.upgradeCost;
    b.upgradeTo = b.upgradeStartAt = b.upgradeEndAt = null;
    b.upgradeCost = 0;
    r.upgraded++;
  }
}
export function addStaff(b: Business, role: Role, stars: number, count: number) {
  const g = b.staff.find((x) => x.role === role && x.stars === stars);
  if (g) g.count += count;
  else b.staff.push({ role, stars, count });
  b.staff = b.staff.filter((x) => x.count > 0);
}
const nextEvent = (b: Business) =>
  Math.min(b.upgradeEndAt ?? Infinity, ...b.orders.map((o) => o.arriveAt), ...b.trainings.map((t) => t.endAt));

export const emptyResult = (): SimResult => ({ revenue: 0, rent: 0, wages: 0, purchases: 0, customers: 0, lost: 0, orderedCount: 0, upgraded: 0, delivered: 0 });

/**
 * İşletmeyi from→to aralığında ilerletir. İşletme yalnız openUntil'e kadar açıktır;
 * kapalıyken satış, kira ve maaş işlemez, zamanlayıcılar sürer.
 * live: oyuncu oyunun başında, kasiyerler sırayı art arda geçirir.
 * productReserve: otomatik siparişte harcanabilecek ürün rezervi (sent).
 */
export function simulate(b: Business, from: number, to: number, openUntil: number, productReserve: number, newId: () => string, live = false): SimResult {
  const r = emptyResult();
  const s = sectorOf(b.sector);
  let t = from;
  let earned = 0; // bu çalışmada rezerve girecek ürün payı (alt sınır)
  applyEvents(b, t, r);
  while (t < to) {
    const open = t < openUntil && t >= b.opensAt;
    let end = Math.min(to, nextEvent(b));
    if (open) end = Math.min(end, openUntil, t + STEP);
    else if (t < b.opensAt) end = Math.min(end, b.opensAt);
    if (open && end > t) {
      const ms = end - t;
      const h = ms / HOUR;
      // Kira ve maaş: tam sayı sent, kalan taşınır.
      const rentN = rentRate(b) * ms + b.rentRem;
      const rent = Math.floor(rentN / HOUR);
      b.rentRem = rentN - rent * HOUR;
      r.rent += rent;
      const wageN = wageRate(b) * ms + b.wageRem;
      const wage = Math.floor(wageN / HOUR);
      b.wageRem = wageN - wage * HOUR;
      r.wages += wage;

      b.queue += demandRate(b) * h;
      // Canlı ek müşteri sırayı en çok %60'a kadar doldurur; oyuncu bakmıyorken müşteri kaçırtmaz.
      if (live) b.queue += Math.min(demandRate(b) * (LIVE_DEMAND - 1) * h, Math.max(0, queueCap(s, b.level) * 0.6 - b.queue));
      let lost = 0;
      // Reyon: depodan rafa
      const shelver = power(b, 'reyon');
      if (shelver > 0) {
        b.shelveCarry += s.k * equip(b.level) * unitsPerCustomer(s) * shelver * ROLE_POWER.reyon * h;
        const lines = b.stock
          .map((l) => ({ l, cap: shelfCap(s, b.level, s.products.find((p) => p.id === l.product)!) }))
          .sort((a, c) => a.l.shelf / a.cap - c.l.shelf / c.cap);
        for (const { l, cap } of lines) {
          const n = Math.min(Math.floor(b.shelveCarry), l.depot, Math.max(0, cap - l.shelf));
          l.depot -= n; l.shelf += n; b.shelveCarry -= n;
        }
        b.shelveCarry = Math.min(b.shelveCarry, 1);
      }
      // Kasa
      // Canlıyken raf tamamen boşsa müşteri kaçırılmaz, raf dolana kadar bekler.
      const stocked = !live || s.products.some((p) => b.stock.find((x) => x.product === p.id)!.shelf >= p.qty);
      b.serveCarry += stocked ? (live ? liveRate(b) : serveRate(b)) * h : 0;
      const n = Math.floor(Math.min(b.queue, b.serveCarry));
      let served = 0;
      if (n > 0) {
        b.queue -= n; b.serveCarry -= n;
        for (const p of s.products) {
          const l = b.stock.find((x) => x.product === p.id)!;
          l.carry += n * p.weight;
          const want = Math.floor(l.carry + 1e-9);
          l.carry -= want;
          const got = Math.min(want, Math.floor(l.shelf / p.qty));
          l.shelf -= got * p.qty;
          served += got; lost += want - got;
          const rev = got * p.qty * p.price;
          r.revenue += rev; earned += rev;
        }
      }
      b.serveCarry = Math.min(b.serveCarry, 1);
      const qc = queueCap(s, b.level);
      if (b.queue > qc) { lost += b.queue - qc; b.queue = qc; }
      r.customers += served; r.lost += lost;

      if (served + lost > 0) b.service += (served / (served + lost) - b.service) * (1 - Math.exp(-h / 3));
      const cashiers = headcount(b, 'kasa');
      const q = cashiers ? b.staff.reduce((a, g) => a + (g.role === 'kasa' ? g.count * QUALITY[g.stars] : 0), 0) / cashiers : 0.9;
      const full = customersCap(s, b.level), scrub = headcount(b, 'temizlik') ? s.k * equip(b.level) * power(b, 'temizlik') * ROLE_POWER.temizlik * h : 0;
      b.clean = Math.max(CLEAN_MIN, Math.min(1, b.clean + (scrub - served) * ((1 - CLEAN_MIN) / (full * CLEAN_H))));
      const target = 1 + 4 * (0.5 * b.service + 0.38 * q + 0.12 * b.clean);
      b.satisfaction += (target - b.satisfaction) * (1 - Math.exp(-h / 4));
      b.demandLevel += (1 - b.demandLevel) * (1 - Math.exp(-h / (b.demandLevel > 1 ? 2 : 10))); // açılış ilgisi hızlı söner

      // Satın alma: yalnız ürün rezervini kullanır, oyuncunun nakdine dokunmaz.
      if (b.autoOrder && headcount(b, 'satinalma')) {
        const maxH = s.k * equip(b.level) * power(b, 'satinalma') * ROLE_POWER.satinalma;
        const reach = Math.min(1, maxH / customersCap(s, b.level));
        const lines = s.products
          .map((p) => {
            const l = b.stock.find((x) => x.product === p.id)!;
            const cap = depotCap(s, b.level, p);
            return { p, cap, have: l.depot + b.orders.reduce((a, o) => a + (o.product === p.id ? o.qty : 0), 0) };
          })
          .sort((a, c) => a.have / a.cap - c.have / c.cap);
        for (const { p, cap, have } of lines) {
          if (have / cap > 0.5) continue;
          const budget = productReserve + Math.floor((earned * s.shares.urun) / 1000) - 50 - r.purchases;
          const cost = productCost(s, p);
          const qty = Math.min(Math.floor((cap - have) * reach), Math.floor(budget / cost));
          if (qty < Math.max(10, cap * 0.04)) continue;
          b.orders.push({ id: newId(), product: p.id, qty, cost: qty * cost, arriveAt: end + leadMs(b.level, b.leadCoef) });
          r.purchases += qty * cost;
          r.orderedCount++;
        }
      }
    }
    if (!open && end - t > 10 * 60_000 && end >= b.opensAt) b.queue = Math.max(b.queue, queueCap(s, b.level) * 0.6); // kapıda bekleyenler
    t = end;
    applyEvents(b, t, r);
  }
  b.simAt = to;
  return r;
}
