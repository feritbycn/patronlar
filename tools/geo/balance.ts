/** Şehirler arası denge: her şehir x bölge x sektör için ilk 21 günü aynı botla oynatır, uçları yazar. */
import * as G from '../../game/index.ts';
const rows: { id: string; n: number; d: number; r: number; l: number }[] = [];
for (const c of G.CITIES) for (const x of G.districtsOf(c)) for (const s of G.SECTORS) { const k = G.placeCoefs(c, x, s.id); rows.push({ id: x.id + '/' + s.id, n: k.demand - 0.1 * k.rent, d: k.demand, r: k.rent, l: k.lead }); }
rows.sort((a, b) => a.n - b.n);
const f = (k: 'd' | 'r' | 'l') => [Math.min(...rows.map((x) => x[k])), Math.max(...rows.map((x) => x[k]))].join('–');
console.log('talep', f('d'), 'kira', f('r'), 'tedarik', f('l'));
for (const k of G.COUNTRIES) { const m = G.citiesIn(k.id).map((c) => G.placeCoefs(c, { rent: 1, demand: 1 }, '-')); const a = (q: 'demand' | 'rent') => (m.reduce((s, x) => s + x[q], 0) / m.length).toFixed(3); console.log(k.id, 'ortalama talep', a('demand'), 'kira', a('rent')); }
for (const r of [rows[0], rows[Math.floor(rows.length / 2)], rows.at(-1)!]) console.log(JSON.stringify(r));
