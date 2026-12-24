/** Dükkân yerleşimi ve yol bulma. Birim metre; +x ekranda sol aşağı, +y sağ aşağı. Oda boyu ve kapı tools/sprites/furniture.py ile aynıdır. */
import { REGISTERS, stepOf, tierOf } from '@ps/game';

export type Spot = { x: number; y: number };
export type Dir = 0 | 1 | 2 | 3; // +x, -x, +y, -y
export type Kind = 'shelf' | 'register' | 'depot' | 'machine' | 'table' | 'chair' | 'decor';
export interface Item { sheet: string; sprite: string; x: number; y: number; box: [number, number, number, number]; kind: Kind; n: number; product?: string; solid: boolean }
export interface Seat { item: number; x: number; y: number; dir: Dir; after: boolean }
export interface Layout {
  sector: string; n: number; door: number; items: Item[]; order: number[];
  registers: Spot[]; lane: number; depot: Spot; shelves: { item: number; product: string; front: Spot; back: Spot; market: boolean }[];
  machines: Spot[]; seats: Seat[]; dirt: Spot[]; boards: Spot[]; free: Spot[];
  walk: (a: Spot, b: Spot) => Spot[];
}
export const KNOWN = ['market', 'firin', 'kafe', 'fastfood'];
const PRODUCTS: Record<string, string[]> = { market: ['gida', 'icecek', 'atistirma'], firin: ['ekmek', 'corek', 'pasta'], kafe: ['kahve', 'tatli', 'sandvic'], fastfood: ['burger', 'durum', 'patates'] };

export function makeLayout(sectorId: string, level: number, products: string[]): Layout {
  const sector = KNOWN.includes(sectorId) ? sectorId : 'market', tier = tierOf(level), step = stepOf(level), n = 6 + tier, eat = sector === 'kafe' || sector === 'fastfood';
  // Kasa sayısı panelden değişebilir; görselde kapı yeri sabit olduğundan en çok odanın aldığı kadar kasa çizilir.
  const room = [1, 1, 2, 3, 4, 5][tier], regs = Math.min(room, REGISTERS[tier]), door = n - room * 1.15 - 0.85, own = 'e-' + sector;
  const items: Item[] = [], put = (sheet: string, sprite: string, x: number, y: number, w: number, d: number, kind: Kind, solid = true, product?: string) => { items.push({ sheet, sprite, x, y, box: [x - w / 2, y - d / 2, x + w / 2, y + d / 2], kind, n: items.filter((i) => i.kind === kind).length, solid, product }); return items.length - 1; };
  const shelves: Layout['shelves'] = [], machines: Spot[] = [], seats: Seat[] = [];
  const art = (p: string) => (PRODUCTS[sector].includes(p) ? p : 'diger');
  const shelf = (x: number, y: number, w: number) => { const p = products[shelves.length % products.length]; const item = put(own, `raf-${art(p)}`, x, y, w, 0.7, 'shelf', true, p); shelves.push({ item, product: p, front: { x, y: y + 0.75 }, back: { x, y: sector === 'market' ? y + 0.75 : y - 0.75 }, market: sector === 'market' }); };

  put('e-ortak', 'depo', 0.45, 1.2, 0.8, 2.1, 'depot');
  if (n >= 8) put('e-ortak', 'depo', 0.45, 3.3, 0.8, 2.1, 'depot');
  if (sector === 'market') {
    for (let i = 0, c = [2, 2, 3, 3, 4, 4][tier]; i < c; i++) shelf((n < 8 ? 3 : 2) + i * 2.04, 0.42, 2);
    for (let i = 0, c = [1, 1, 2, 2, 3, 3][tier]; i < c; i++) shelf(3 + i * 2.04 - (n < 8 ? -0.5 : 0), 2.45, 2);
  } else {
    for (let i = 0, c = [3, 3, 4, 5, 5, 6][tier]; i < c; i++) shelf(1.95 + i * 1.34, 2.45, 1.3);
    const m = sector === 'firin' ? ['makine0', 'makine1'] : ['makine0'];
    for (let i = 0, c = [2, 2, 3, 3, 4, 5][tier]; i < c; i++) {
      const x = 2.05 + i * 1.85, fridge = sector !== 'firin' && i % 2 === 1;
      if (fridge) put('e-ortak', 'dolap', x, 0.42, 0.8, 0.66, 'machine'); else { put(own, m[i % m.length], x, 0.46, 1.65, 0.8, 'machine'); }
      machines.push({ x, y: 1.35 });
    }
  }
  const registers: Spot[] = [];
  for (let i = 0; i < regs; i++) { const y = n - 0.9 - i * 1.15; put(own, 'kasa', 1.35, y, 0.74, 1.24, 'register'); registers.push({ x: 1.35, y }); }

  // Geliştirme adımları: her adımda dükkâna yeni bir parça eklenir.
  const extras: [string, number, number, number][] = [['bitki', n - 0.4, 1.55, 0.44], ['dolap', n - 0.5, 0.42, 0.8], ['bitki', n - 0.4, n - 0.4, 0.44], ['bitki', 0.4, door, 0.44]];
  const grid: Spot[] = [];
  for (let y = door + 1.15; y < n - 0.5; y += 1.4) for (let x = 5.15; x < n - 1.5; x += 1.95) grid.push({ x: x + 0.55, y });
  if (n < 7) { grid.length = 0; grid.push({ x: 4.9, y: 5.15 }); }
  if (eat) grid.slice(0, 1 + tier * 2 + (step > 2 ? 1 : 0)).forEach((g) => {
    put(own, 'masa', g.x, g.y, 0.7, 0.7, 'table');
    const a = put(own, 'sandalyeo', g.x - 0.62, g.y, 0.4, 0.4, 'chair'), b = put(own, 'sandalyea', g.x + 0.62, g.y, 0.4, 0.4, 'chair');
    seats.push({ item: a, x: g.x - 0.6, y: g.y, dir: 0, after: true }, { item: b, x: g.x + 0.6, y: g.y, dir: 1, after: false });
  });
  else grid.slice(0, Math.max(0, tier * 2 + step - 3)).forEach((g, i) => (i % 3 === 2 ? put('e-ortak', 'dolap', g.x, g.y, 0.8, 0.66, 'decor') : put('e-ortak', 'stant', g.x, g.y, 0.7, 0.7, 'decor')));
  extras.slice(0, tier ? 1 + Math.min(3, step) : step - 1).forEach(([s, x, y, w]) => { if (!items.some((i) => i.box[0] < x + w / 2 && i.box[2] > x - w / 2 && i.box[1] < y + w / 2 && i.box[3] > y - w / 2)) put('e-ortak', s, x, y, w, w, 'decor'); });

  const boards = [{ x: 0, y: n - 1.05 }, { x: 0, y: n >= 8 ? n - 3.1 : 3.35 }];
  const dirt = [{ x: 3.4, y: 3.7 }, { x: n - 1.7, y: door - 0.55 }, { x: 2.7, y: door + 0.35 }, { x: n - 1.6, y: n - 1.6 }].filter((p) => !items.some((i) => p.x > i.box[0] - 0.25 && p.x < i.box[2] + 0.25 && p.y > i.box[1] - 0.25 && p.y < i.box[3] + 0.25)).slice(0, tier > 1 ? 4 : 3);
  const free = [{ x: 2.2, y: 3.45 }, { x: n - 1, y: 3.4 }, { x: 4.4, y: door + 0.2 }];

  /* ---- Yol: çeyrek metrelik ızgarada en kısa ve az dönüşlü yol ---- */
  const Q = 4, W = (n + 2) * Q, shut = new Uint8Array(W * W), id = (cx: number, cy: number) => cy * W + cx;
  for (let cy = 0; cy < W; cy++) for (let cx = 0; cx < W; cx++) {
    const x = (cx + 0.5) / Q, y = (cy + 0.5) / Q;
    if (x < 0.3 || y < 0.3 || x > n + 1.05 || y > n + 1.05) shut[id(cx, cy)] = 1;
    if ((x > n - 0.25 && x < n + 0.3 && Math.abs(y - door) > 0.5) || (x < n + 0.3 && y > n - 0.25 && y < n + 0.3)) shut[id(cx, cy)] = 1;
    if (x < n) for (const i of items) if (i.solid && x > i.box[0] - 0.13 && x < i.box[2] + 0.13 && y > i.box[1] - 0.13 && y < i.box[3] + 0.13) shut[id(cx, cy)] = 1;
  }
  const near = (p: Spot) => { const cx = Math.max(0, Math.min(W - 1, Math.floor(p.x * Q))), cy = Math.max(0, Math.min(W - 1, Math.floor(p.y * Q))); let best = id(cx, cy), d = Infinity; if (!shut[best]) return best; for (let r = 1; r < 8 && d === Infinity; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const a = cx + i, b = cy + j; if (a < 0 || b < 0 || a >= W || b >= W || shut[id(a, b)]) continue; const e = i * i + j * j; if (e < d) { d = e; best = id(a, b); } } return best; };
  const memo = new Map<string, Spot[]>(), STEP = [1, -1, W, -W];
  const walk = (a: Spot, b: Spot) => {
    const s = near(a), e = near(b), key = s + ':' + e; let mid = memo.get(key);
    if (!mid) {
      // Dijkstra: kova sıralı, maliyet = adım + dönüş cezası.
      const cost = new Int32Array(W * W * 4).fill(1e9), from = new Int32Array(W * W * 4).fill(-1), buckets: number[][] = []; const push = (k: number, c: number) => { (buckets[c] ??= []).push(k); };
      for (let d = 0; d < 4; d++) { cost[s * 4 + d] = 0; push(s * 4 + d, 0); }
      let end = -1;
      for (let c = 0; c < buckets.length && end < 0; c++) for (const k of buckets[c] ?? []) { if (cost[k] !== c) continue; const cell = k >> 2; if (cell === e) { end = k; break; } for (let d = 0; d < 4; d++) { const nx = cell + STEP[d]; if (nx < 0 || nx >= W * W || shut[nx] || (d < 2 && Math.floor(nx / W) !== Math.floor(cell / W))) continue; const w = c + (d === (k & 3) || c === 0 ? 1 : 4), nk = nx * 4 + d; if (w < cost[nk]) { cost[nk] = w; from[nk] = k; push(nk, w); } } }
      mid = []; for (let k = end, last = -1; k >= 0; k = from[k]) { const cell = k >> 2; if ((k & 3) !== last || from[k] < 0) mid.unshift({ x: (cell % W + 0.5) / Q, y: (Math.floor(cell / W) + 0.5) / Q }); last = k & 3; }
      if (memo.size > 400) memo.clear(); memo.set(key, mid);
    }
    // İlk ve son parçayı gerçek noktalara bağla; hareket hep eksenlere paralel kalır.
    const out: Spot[] = []; let cur = a; const go = (p: Spot) => { if (Math.abs(p.x - cur.x) > 0.02 && Math.abs(p.y - cur.y) > 0.02) { const q = { x: p.x, y: cur.y }; out.push(q); } out.push(p); cur = p; };
    for (const p of mid) go(p); go(b); return out;
  };

  /* ---- Çizim sırası: arkadakinden öndekine ---- */
  const behind = (a: Item, b: Item) => { const f = a.box[2] <= b.box[0] + 0.01 || a.box[3] <= b.box[1] + 0.01, g = b.box[2] <= a.box[0] + 0.01 || b.box[3] <= a.box[1] + 0.01; return f && !g; };
  const left = new Set(items.map((_, i) => i)), order: number[] = [];
  while (left.size) { let pick = -1, best = Infinity; for (const i of left) { let ok = true; for (const j of left) if (j !== i && behind(items[j], items[i])) { ok = false; break; } const d = items[i].x + items[i].y; if (ok && d < best) { best = d; pick = i; } } if (pick < 0) pick = [...left][0]; left.delete(pick); order.push(pick); }
  return { sector, n, door, items, order, registers, lane: n < 7 ? 3 : 4, depot: { x: 1.12, y: 1.55 }, shelves, machines, seats, dirt, boards, free, walk };
}
