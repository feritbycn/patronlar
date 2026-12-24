/** Ayar önizlemesi: gerçek motoru örnek bir oyuncuyla çalıştırır. Yürürlükteki ayarlarla çalışır, veritabanına dokunmaz. */
import * as C from './config.ts';
import { acc, bal, newAggregate, playerLevel, runActionRaw, view } from './engine.ts';
import { CITIES, districtsOf } from './geo.ts';
import { headcount, totalHeads } from './sim.ts';
import { GameError } from './types.ts';

export function previewRun(days: number, sectorId: string) {
  let n = 0;
  const id = () => 'i' + n++;
  const start = Date.UTC(2027, 0, 4, 8);
  let now = start;
  const city = CITIES.find((c) => c.id === '34')!;
  const g = newAggregate('p', 'Bot', 'Bot', 0, city.id, now, id);
  const out: { day: number; level: number; cash: number; worth: number; revenue: number; net: number; businesses: number }[] = [];
  let rev = 0, net = 0;
  const act = (name: string, a: object = {}) => {
    const snap = structuredClone(g);
    try { runActionRaw(g, name, a as Record<string, unknown>, now, id); for (const d of g.dayDelta) { rev += d.revenue; net += d.profit - d.extra; } g.newTx = []; g.dayDelta = []; return true; }
    catch (e) { if (!(e instanceof GameError)) throw e; Object.assign(g, snap); return false; }
  };
  const s = C.sectorOf(sectorId);
  const did = districtsOf(city)[1].id;
  act('openBusiness', { sector: s.id, districtId: did, name: 'Bot' });
  const cash = () => bal(g, acc.usd('p'));
  const manage = () => {
    for (const q of C.QUESTS) act('claimQuest', { questId: q.id });
    const lv = playerLevel(g.player);
    for (const { id: bid } of g.businesses) {
      const b = () => g.businesses.find((x) => x.id === bid)!;
      const sec = C.sectorOf(b().sector);
      const star = [5, 4, 3, 2, 1].find((x) => lv >= C.STAR_LEVEL[x] && x <= 3) ?? 1;
      for (let i = 0; i < 60 && totalHeads(b()) < C.SLOTS[b().level - 1]; i++) {
        const cap = C.CAPACITY[b().level - 1] / C.equip(b().level);
        const r: C.Role = !headcount(b(), 'kasa') ? 'kasa' : !headcount(b(), 'reyon') ? 'reyon' : !headcount(b(), 'satinalma') ? 'satinalma' : headcount(b(), 'mudur') < C.managersNeeded(b().level) ? 'mudur' : headcount(b(), 'kasa') * 0.85 < cap ? 'kasa' : headcount(b(), 'reyon') * 1.2 < cap ? 'reyon' : 'mudur';
        if (r === 'mudur' && headcount(b(), 'mudur') >= C.managersNeeded(b().level)) break;
        if (!act('hire', { businessId: bid, role: r, stars: star, count: 1 })) break;
      }
      const items = sec.products.map((p) => { const x = b(), l = x.stock.find((k) => k.product === p.id)!; return { product: p.id, cost: C.productCost(sec, p), qty: Math.floor(C.depotCap(sec, x.level, p) * 0.7) - l.depot - x.orders.reduce((a, o) => a + (o.product === p.id ? o.qty : 0), 0) }; }).filter((i) => i.qty > 5);
      const f = Math.min(1, (bal(g, acc.reserve(bid, 'urun')) + cash() * 0.25) / Math.max(1, items.reduce((a, i) => a + i.qty * i.cost, 0)));
      const it = items.map((i) => ({ product: i.product, qty: Math.floor(i.qty * f) })).filter((i) => i.qty > 5);
      if (it.length) act('order', { businessId: bid, items: it });
      const u = C.upgradeInfo(sec, b().level);
      if (u && b().upgradeEndAt === null && cash() > u.cost * 1.15) act('upgrade', { businessId: bid });
    }
    if (cash() > C.branchCost(s, g.businesses.length) * 1.3) act('openBusiness', { sector: s.id, districtId: did, name: 'Bot' });
  };
  for (let day = 0; day < days; day++) {
    for (const h of [0, 4, 9, 14]) {
      now = start + day * C.DAY + h * C.HOUR;
      const end = now + 15 * 60_000;
      act('sync'); manage();
      while (now < end) { const b = g.businesses[0]; if (!b) break; const low = b.stock.some((l) => l.shelf < 6 && l.depot > 0); now += act(low ? 'shelve' : 'serve', { businessId: b.id }) ? 11_000 : 30_000; }
      act('sync'); manage();
    }
    const v = view_(g, now);
    out.push({ day: day + 1, level: v.level, cash: cash(), worth: v.netWorth, revenue: rev, net, businesses: g.businesses.length });
  }
  return out;
}
const view_ = (g: Parameters<typeof view>[0], now: number) => view(g, now, false).player;
