/** Deneme sürümü için kayıt üretir (yalnız geliştirme): tsx tools/seed-demo.ts sektör kademe adım [personel=1] */
import * as G from '../game/index.ts';
const [sector = 'market', lv = '1', staff = '0', shelf = '0.6', depot = '0.6', clean = '1', queue = '8', city = '34-umraniye'] = process.argv.slice(2);
let n = 0; const id = () => `s${n++}-${Math.random().toString(36).slice(2, 8)}`, now = Date.now(), level = Number(lv);
const g = G.newAggregate('demo', 'Ayşe', 'Yıldız AŞ', 3, city.split('-')[0], now, id);
let e = 0; for (let l = 1; l < Math.max(3, level * 2); l++) e += G.expForNext(l); g.player.bonusExp = e;
G.post(g, now, id(), 'deneme', 'test', null, [['sys:hibe', -5_000_000_00], [G.acc.usd('demo'), 5_000_000_00]]);
G.runAction(g, 'openBusiness', { sector, districtId: city, name: 'Yıldız ' + G.sectorOf(sector).name }, now, id);
const b = g.businesses[0], s = G.sectorOf(sector); b.level = level; b.queue = Number(queue); b.clean = Number(clean); b.demandLevel = 1;
for (const [i, l] of b.stock.entries()) { const p = s.products[i]; l.shelf = Math.floor(G.shelfCap(s, level, p) * Math.max(0, Math.min(1, Number(shelf) * (1.5 - i * 0.6)))); l.depot = Math.floor(G.depotCap(s, level, p) * Number(depot)); }
if (Number(staff)) { const c = Math.max(1, Math.round(G.CAPACITY[level - 1] / G.equip(level) / 0.8)); b.staff = [{ role: 'kasa', stars: 3, count: c }, { role: 'reyon', stars: 3, count: Math.ceil(c / 1.4) }, { role: 'temizlik', stars: 2, count: 1 }, { role: 'satinalma', stars: 3, count: Math.ceil(c / 7) }, { role: 'mudur', stars: 3, count: 1 }]; }
g.newTx = []; g.dayDelta = []; console.log(JSON.stringify({ agg: g, days: [], tx: [] }));
