/* Harita verisini üretir. Kaynak: Natural Earth 10m (kamu malı), bayraklar: flag-icons (MIT).
 * Kullanım: node tools/geo/build.mjs <ne-klasörü>   (klasörde npm i d3-geo topojson-server topojson-client topojson-simplify flag-icons sharp)
 * Şehir katsayıları gerçek istatistik değildir; nüfus büyüklüğü ve şehir karakterinden türetilen oyun içi değerlerdir. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CITIES, REGIONS, COUNTRIES, FIX } from './lists.mjs';
const dir = path.resolve(process.argv[2]), req = createRequire(dir + '/x.js'), root = path.resolve(import.meta.dirname, '../..');
const load = (n) => import(req.resolve(n));
const d3 = await load('d3-geo'), { topology } = await load('topojson-server'), tc = await load('topojson-client'), ts = await load('topojson-simplify');
const LANG = ['tr', 'en', 'de', 'fr', 'es', 'ar'];
const adm = JSON.parse(fs.readFileSync(dir + '/ne_10m_admin_1_states_provinces.json')).features, pop = JSON.parse(fs.readFileSync(dir + '/ne_10m_populated_places.json')).features;
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20);
const names = (get, base) => { const o = {}; for (const l of LANG) { const v = get(l); if (v && v !== base) o[l] = v; } return Object.keys(o).length ? o : undefined; };
const r2 = (n) => Math.round(n * 100) / 100, r1 = (n) => Math.round(n * 10) / 10;
const jitter = (id, k) => { let h = 2166136261; for (const c of id + k) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) / 2 ** 32 - 0.5) * 0.03; };
const MOD = { t: { trade: 0.05 }, h: { customer: 0.03 }, l: { ship: -0.1, trade: 0.03 }, s: { prod: 0.1 }, u: { customer: 0.04, rent: 0.03, rival: 0.03 }, a: { prod: 0.05, rent: -0.04 }, o: { ship: -0.1 } };
const FULL = { t: 'ticaret', h: 'hizmet', l: 'liman', s: 'sanayi', u: 'turizm', a: 'tarim', o: 'lojistik' };
function coefs(id, n, prof) {
  const p = Math.max(0, Math.min(1, (Math.log10(Math.max(n, 1)) - 4.7) / 2.4)), c = { customer: 0.92 + 0.16 * p, trade: 0.92 + 0.14 * p, rival: 0.85 + 0.35 * p, rent: 0.78 + 0.38 * p, prod: 1, ship: 1 };
  [...prof].forEach((k, i) => { for (const [f, v] of Object.entries(MOD[k])) c[f] += i ? v / 2 : v; });
  for (const f of Object.keys(c)) c[f] = r2(c[f] + jitter(id, f));
  return c;
}
/** Bölgenin en iç noktası: kaba ızgara + yerel iyileştirme. */
function inner(poly) {
  const rings = (poly.type === 'Polygon' ? [poly.coordinates] : poly.coordinates).map((p) => ({ p, a: Math.abs(p[0].reduce((s, [x, y], i, r) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) })).sort((a, b) => b.a - a.a)[0].p;
  const d = (x, y) => { let ins = false, m = 1e9; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [c, e] = r[j]; if (b > y !== e > y && x < ((c - a) * (y - b)) / (e - b) + a) ins = !ins; const dx = c - a, dy = e - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - a - t * dx, y - b - t * dy)); } return ins ? m : -m; };
  const xs = rings[0].map((q) => q[0]), ys = rings[0].map((q) => q[1]); let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], best = [-1e9, 0, 0];
  for (let k = 0; k < 5; k++) { const w = x1 - x0, h = y1 - y0; for (let i = 0; i <= 16; i++) for (let j = 0; j <= 16; j++) { const x = x0 + (w * i) / 16, y = y0 + (h * j) / 16, v = d(x, y); if (v > best[0]) best = [v, x, y]; } x0 = best[1] - w / 10; x1 = best[1] + w / 10; y0 = best[2] - h / 10; y1 = best[2] + h / 10; }
  return [best[1], best[2]];
}
const out = [], cities = [];
fs.mkdirSync(root + '/client/public/geo', { recursive: true });
for (const C of COUNTRIES) {
  let fs_ = adm.filter((f) => f.properties.adm0_a3 === C.a3);
  const rid = (f) => C.region(f.properties);
  fs_ = fs_.filter(rid);
  const fc = { type: 'FeatureCollection', features: fs_ };
  const proj = (C.id === 'us' ? d3.geoAlbersUsa() : d3.geoMercator()).fitWidth(1000, fc);
  const H = Math.ceil(d3.geoPath(proj).bounds(fc)[1][1]);
  const flat = { type: 'FeatureCollection', features: fs_.map((f) => ({ type: 'Feature', properties: { r: rid(f) }, geometry: d3.geoProject ? null : project(f.geometry, proj) })) };
  function project(g, p) { const ln = (r) => r.map((q) => p(q)).filter(Boolean); const po = (x) => x.map(ln).filter((r) => r.length > 3); return g.type === 'Polygon' ? { type: 'Polygon', coordinates: po(g.coordinates) } : { type: 'MultiPolygon', coordinates: g.coordinates.map(po).filter((x) => x.length) }; }
  let topo = topology({ a: flat }, 1e6);
  topo = ts.presimplify(topo); topo = ts.simplify(topo, C.tol); topo = ts.filter(topo, ts.filterWeight(topo, C.isle));
  const regs = [...new Set(fs_.map(rid))].sort(), shapes = [], meta = [];
  for (const r of regs) {
    const geom = tc.merge(topo, topo.objects.a.geometries.filter((g) => g.properties.r === r && g.type)), d = geom.coordinates.map((p) => p.map((ring) => 'M' + ring.slice(0, -1).map(([x, y]) => `${r1(x)} ${r1(y)}`).filter((v, i, a) => v !== a[i - 1]).join('L') + 'Z').join('')).join('');
    const [x, y] = inner(geom), pts = geom.coordinates.flatMap((p) => p[0]), bb = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))].map(r1);
    const id = `${C.id}-${r}`, one = fs_.find((f) => rid(f) === r).properties, R = REGIONS[C.id]?.[r];
    const base = C.id === 'tr' ? CITIES.tr[r][0] : R ? R[0] : one.name;
    const n = C.id === 'tr' ? undefined : R ? names((l) => R[1 + LANG.indexOf(l)], base) : names((l) => one['name_' + l], base);
    shapes.push({ id, d, x: r1(x), y: r1(y), b: bb }); meta.push({ id, name: base, ...(n ? { n } : {}) });
  }
  const list = [], one = Object.fromEntries(fs_.map((f) => [`${C.id}-${rid(f)}`, (f.properties.name_ar ?? '').replace(/^(محافظة|ولاية|إيل) /, '')]));
  const inReg = (p, r) => fs_.some((f) => rid(f) === r && d3.geoContains(f, p));
  if (C.id === 'tr') for (const [r, [name, prof]] of Object.entries(CITIES.tr).sort()) {
    const got = pop.filter((p) => p.properties.ADM0_A3 === 'TUR' && inReg(p.geometry.coordinates, r)).sort((a, b) => b.properties.POP_MAX - a.properties.POP_MAX)[0]?.properties, sh = shapes.find((s) => s.id === 'tr-' + r);
    list.push({ id: r, name, region: 'tr-' + r, prof, n: got?.POP_MAX ?? 90_000, x: sh.x, y: sh.y, nm: ((l) => ({ ar: one['tr-' + r], en: { 34: 'Istanbul', 35: 'Izmir' }[r] })[l]) });
  }
  else for (const [want, prof] of CITIES[C.id]) {
    const [nm, reg] = want.split('|'), c = pop.filter((p) => p.properties.ADM0_A3 === C.a3 && [p.properties.NAME, p.properties.NAME.replace(/, +/, ' '), p.properties.NAMEASCII, p.properties.NAME_EN, p.properties.NAME_DE, p.properties.NAME_FR, p.properties.NAME_IT].includes(nm) && (!reg || inReg(p.geometry.coordinates, reg))).sort((a, b) => b.properties.POP_MAX - a.properties.POP_MAX)[0];
    if (!c) { console.log('YOK', C.id, want); continue; }
    const q = c.geometry.coordinates; let r = regs.find((r) => inReg(q, r));
    if (!r) { // kıyı şehirleri: en yakın bölge
      const [px, py] = proj(q); r = shapes.map((s) => [s, Math.min(...(s.d.match(/[\d.]+ [\d.]+/g).map((t) => { const [a, b] = t.split(' '); return Math.hypot(a - px, b - py); })))]).sort((a, b) => a[1] - b[1])[0][0].id.slice(3); }
    const P = c.properties, base = C.name(P, nm), [x, y] = proj(q);
    let id = `${C.id}-${slug(base)}`; if (list.some((c) => c.id === id)) id += '-' + r;
    list.push({ id, name: base, region: `${C.id}-${r}`, prof, n: P.POP_MAX, x: r1(x), y: r1(y), nm: (l) => P['NAME_' + l.toUpperCase()] });
  }
  for (const c of list) {
    const n = c.nm && names((l) => (C.id === 'tr' && l === 'tr' ? undefined : c.nm(l)), c.name);
    cities.push({ id: c.id, country: C.id, region: c.region, name: c.name, ...(n ? { n } : {}), x: c.x, y: c.y, active: true, big: c.n > 1.5e6 ? 1 : 0, profile: [...c.prof].map((k) => FULL[k]), ...coefs(c.id, c.n, c.prof) });
  }
  const miss = regs.filter((r) => !list.some((c) => c.region === `${C.id}-${r}`)); if (miss.length) console.log('şehirsiz bölge', C.id, miss.join());
  out.push({ id: C.id, name: C.n.tr, n: Object.fromEntries(Object.entries(C.n).filter(([l]) => l !== 'tr')), active: true, startable: true, level: 1, rent: 1, demand: C.demand ?? 1, ship: 1, ads: 2, map: 1, regions: meta });
  const js = JSON.stringify({ country: C.id, w: 1000, h: H, source: 'Natural Earth 10m, public domain', regions: shapes });
  fs.writeFileSync(`${root}/client/public/geo/${C.id}.json`, js);
  console.log(C.id, regs.length, 'bölge', list.length, 'şehir', Math.round(js.length / 1024) + ' KB', 'h', H);
}
for (const o of [...cities, ...out.flatMap((c) => c.regions)]) for (const [l, v] of Object.entries(FIX[o.id] ?? {})) { o.n ??= {}; if (v) o.n[l] = v; else delete o.n[l]; }
if (new Set(cities.map((c) => c.id)).size !== cities.length) throw new Error('yinelenen şehir kimliği');
fs.writeFileSync(root + '/game/geo-data.json', JSON.stringify({ countries: out, cities }).replace(/(\{"id")/g, '\n$1') + '\n');
if (process.argv[3] === 'bayrak') {
  const sharp = (await load('sharp')).default, src = path.dirname(req.resolve('flag-icons/package.json')) + '/flags/4x3'; fs.mkdirSync(root + '/client/public/flags', { recursive: true });
  for (const f of fs.readdirSync(src)) if (/^[a-z]{2}\.svg$/.test(f)) await sharp(`${src}/${f}`, { density: 96 }).resize(128, 96).webp({ quality: 82 }).toFile(`${root}/client/public/flags/${f.slice(0, 2)}.webp`);
}
