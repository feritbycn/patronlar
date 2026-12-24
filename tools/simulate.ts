/** Ekonomi denge simülasyonu: gerçek oyun motorunu üç oyuncu profiliyle haftalarca oynatır. */
import * as G from '../game/index.ts';

type Profile = { name: string; sessions: number[]; minutes: number };
const PROFILES: Profile[] = [
  { name: 'Hafif (günde 2x10 dk)', sessions: [9, 20], minutes: 10 },
  { name: 'Orta (günde 4x15 dk)', sessions: [8, 12, 17, 22], minutes: 15 },
  { name: 'Yoğun (günde 7x25 dk)', sessions: [7, 10, 12, 15, 18, 20, 23], minutes: 25 },
];
const DAYS = Number(process.argv[2] ?? 60);
const START = Date.UTC(2027, 0, 4);
const usd = (c: number) => '$' + Math.round(c / 100).toLocaleString('tr-TR');

function play(pr: Profile, sector: string) {
  let n = 0;
  const id = () => 'i' + n++;
  let now = START + pr.sessions[0] * G.HOUR;
  const g = G.newAggregate('p', 'Test', 'Test A.Ş.', 0, G.districtOf(process.argv[3] ?? '34-umraniye').city.id, now, id);
  const act = (name: string, a: object = {}) => {
    const snap = structuredClone(g);
    try { G.runAction(g, name, a as Record<string, unknown>, now, id); trim(); return true; } catch (e) {
      if (!(e instanceof G.GameError)) throw e;
      Object.assign(g, snap); return false;
    }
  };
  const first: Record<string, string> = {};
  const mark = (k: string) => { if (!first[k]) first[k] = `${((now - START - pr.sessions[0] * G.HOUR) / G.DAY).toFixed(2)}g`; };
  const tot = { revenue: 0, profit: 0, extra: 0, fund: 0 };
  const trim = () => { for (const d of g.dayDelta) { tot.revenue += d.revenue; tot.profit += d.profit; tot.extra += d.extra; tot.fund += d.fund; } g.newTx = []; g.dayDelta = []; };
  const rows: string[] = [];
  act('openBusiness', { sector, districtId: process.argv[3] ?? '34-umraniye', name: 'Dükkân' });
  let firstMinutes = '';

  const manage = () => {
    for (const q of G.QUESTS) act('claimQuest', { questId: q.id });
    const lv = G.playerLevel(g.player);
    for (const b0 of g.businesses) {
      const b = () => g.businesses.find((x) => x.id === b0.id)!;
      const s = G.sectorOf(b0.sector);
      const cash = () => G.bal(g, G.acc.usd('p'));
      // Kadro: önce kasa, reyon; yer varsa satın alma, müdür; sonra kapasiteye kadar kasa/reyon
      const star = lv >= 20 ? 5 : lv >= 12 ? 4 : lv >= 5 ? 3 : 2;
      const need = () => {
        const x = b();
        const cap = G.CAPACITY[x.level - 1] / G.equip(x.level);
        const want = (r: G.Role, pw: number) => G.power(x, r) + x.trainings.filter((t) => t.role === r).length * 0.8 < Math.min(pw, 0.9 * cap) - 0.2;
        if (!G.headcount(x, 'kasa')) return 'kasa';
        if (!G.headcount(x, 'reyon')) return 'reyon';
        if (!G.headcount(x, 'satinalma')) return 'satinalma';
        if (G.headcount(x, 'mudur') < G.managersNeeded(x.level)) return 'mudur';
        if (want('kasa', cap)) return 'kasa';
        if (G.power(x, 'reyon') * 1.5 < 0.9 * cap - 0.2) return 'reyon';
        if (G.power(x, 'satinalma') * 8 < cap * 0.9) return 'satinalma';
        return null;
      };
      for (let i = 0; i < 80; i++) {
        const r = need();
        if (!r || G.totalHeads(b()) >= G.SLOTS[b().level - 1]) break;
        if (cash() < G.hireCost(s, b().level, r, star) + 100_00) break;
        if (!act('hire', { businessId: b0.id, role: r, stars: star, count: 1 })) break;
        mark('ilk personel');
      }
      // Stok: rezerv + kasanın en çok %25'i
      const x = b();
      const items = s.products.map((p) => {
        const l = x.stock.find((k) => k.product === p.id)!;
        const inc = x.orders.filter((o) => o.product === p.id).reduce((a, o) => a + o.qty, 0);
        const cap = G.depotCap(s, x.level, p);
        return { product: p.id, qty: Math.floor(cap * 0.7) - l.depot - inc, cost: G.productCost(s, p) };
      }).filter((i) => i.qty > 5);
      const total = items.reduce((a, i) => a + i.qty * i.cost, 0);
      const budget = G.bal(g, G.acc.reserve(x.id, 'urun')) + cash() * 0.25;
      const f = Math.min(1, budget / Math.max(1, total));
      const it = items.map((i) => ({ product: i.product, qty: Math.floor(i.qty * f) })).filter((i) => i.qty > 5);
      if (it.length) act('order', { businessId: x.id, items: it });
      const u = G.upgradeInfo(s, b().level);
      if (u && b().upgradeEndAt === null && cash() > u.cost * 1.15 && G.headcount(b(), 'kasa') && act('upgrade', { businessId: x.id })) mark(`ilk geliştirme`);
    }
    const nb = g.businesses.length;
    if (nb < G.maxBusinesses(lv) && nb > 0 && G.bal(g, G.acc.usd('p')) > G.branchCost(G.sectorOf(sector), nb) * 1.3) {
      if (act('openBusiness', { sector: G.SECTORS[nb % 4].id, districtId: process.argv[3] ?? '34-umraniye', name: 'Şube ' + nb })) mark(`${nb + 1}. işletme`);
    }
    for (const b of g.businesses) for (let t = 1; t <= G.tierOf(b.level); t++) mark(G.TIERS[t]);
    for (const l of [2, 3, 5, 6, 10, 15, 20, 30, 40]) if (lv >= l) mark('L' + l);
  };

  for (let day = 0; day < DAYS; day++) {
    for (const h of pr.sessions) {
      now = Math.max(now, START + day * G.DAY + h * G.HOUR);
      const end = now + pr.minutes * 60_000;
      act('sync');
      manage();
      let k = 0;
      while (now < end) {
        const small = g.businesses.length === 1 && g.businesses[0].level <= 10;
        if (small) {
          const b = g.businesses[0];
          const low = b.stock.some((l) => l.shelf < 6 && l.depot > 0);
          const did = low ? act('shelve', { businessId: b.id }) : act('serve', { businessId: b.id });
          now += did ? 11_000 : 15_000;
        } else now += 60_000;
        if (++k % 12 === 0) manage();
        if (!firstMinutes && now - START - pr.sessions[0] * G.HOUR > 10 * 60_000) firstMinutes = `ilk 10 dk: ciro ${usd(g.player.salesTotal)}, seviye ${G.playerLevel(g.player)}`;
      }
      act('sync');
    }
    if ([0, 1, 3, 6, 13, 20, 29, 44, 59, 89, 119, 179].includes(day)) {
      const v = G.view(g, now);
      rows.push(`  gün ${String(day + 1).padStart(3)}: L${String(v.player.level).padEnd(3)} nakit ${usd(v.balances.usd).padStart(12)}  net servet ${usd(v.player.netWorth).padStart(12)}  işletmeler [${g.businesses.map((b) => `${b.sector}:${G.tierOf(b.level) + 1}.${G.stepOf(b.level)} ${b.satisfaction.toFixed(1)}★`).join(', ')}]`);
    }
  }
  console.log(`\n${pr.name} — ${sector}\n  ${firstMinutes}`);
  console.log(rows.join('\n'));
  console.log('  ilkler: ' + Object.entries(first).map(([k, v]) => `${k} ${v}`).join(' | '));
  console.log(`  net marj: %${((100 * (tot.profit - tot.extra)) / tot.revenue).toFixed(1)}  (tavan %20; ek gider ${usd(tot.extra)}, fondan ${usd(tot.fund)}, ciro ${usd(tot.revenue)})`);
}
const t0 = Date.now();
for (const pr of PROFILES) play(pr, 'market');
if (DAYS <= 60) for (const s of ['firin', 'kafe', 'fastfood']) play(PROFILES[1], s);
console.log(`\n${G.CONFIG_VERSION} | ${DAYS} gün | ${((Date.now() - t0) / 1000).toFixed(1)} sn`);
