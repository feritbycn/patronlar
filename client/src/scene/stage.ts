/** Dükkân canlandırması: müşteri, personel ve kamera. Para hesabı yapmaz; bütün sayılar sunucudan gelen durumdan okunur. */
import type { Gain, Role } from '@ps/game';
import atlas from './atlas.json';
import { makeLayout, type Dir, type Layout, type Spot } from './layout.ts';

export type Quality = 'low' | 'mid' | 'high';
export type Hit = { kind: 'register'; n: number } | { kind: 'shelf'; product: string } | { kind: 'depot' } | { kind: 'dirt' } | { kind: 'staff'; role: Role } | { kind: 'courier' };
export interface Snap {
  sector: string; level: number; products: string[]; stock: Record<string, { shelf: number; cap: number; depot: number; depotCap: number }>;
  queue: number; flow: number; serveRate: number; clean: number; happy: number; staff: Partial<Record<Role, number>>; open: boolean; building: boolean; coming: boolean; name: string; people: number; canServe: boolean; canShelve: boolean;
}
export interface Board { name: string; sub?: string; img?: CanvasImageSource | null }
const S = (atlas as { olcek: number }).olcek, KX = S * Math.SQRT1_2, KY = KX / 2, KZ = (S * Math.sqrt(3)) / 2;
const ATLAS = atlas as unknown as { atlas: Record<string, Record<string, number[]>>; oda: Record<string, number[]> };
const WALK = 1.35, FPS: Record<Quality, number> = { low: 20, mid: 30, high: 60 }, DPR: Record<Quality, number> = { low: 1, mid: 1.75, high: 3 };
const CUSTOMERS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];
const maker: Record<string, string> = { firin: 'firinci', kafe: 'barista', fastfood: 'asci' };

type Anim = 'yuru' | 'torba' | 'tasi' | 'dur' | 'uzan' | 'calis' | 'paspas' | 'otur';
const FRAMES: Record<Anim, number> = { yuru: 8, torba: 8, tasi: 8, dur: 1, uzan: 1, calis: 4, paspas: 4, otur: 2 };
type Job = { to?: Spot; fast?: number; carry?: Anim; wait?: number; anim?: Anim; face?: Dir; then?: () => void };
interface Actor { id: number; look: string; role?: Role | 'patron' | 'kurye'; x: number; y: number; dir: Dir; anim: Anim; t: number; path: Spot[]; speed: number; walk: Anim; plan: Job[]; wait: number; alpha: number; dead?: boolean;
  /** Müşteri */ stage?: 'shop' | 'queue' | 'pay' | 'leave' | 'sit'; reg?: number; slot?: number; since?: number; seat?: number; mood?: string; moodT?: number; owed?: boolean }
interface Pop { x: number; y: number; z: number; t: number; up: number; lines: [string, string][] }

export class Stage {
  private cv: HTMLCanvasElement; private c: CanvasRenderingContext2D; private url: (id: string) => string; private img = new Map<string, HTMLImageElement | null>();
  L!: Layout; s!: Snap; private q: Quality = 'mid'; private w = 0; private h = 0; private dpr = 1;
  private actors: Actor[] = []; private pops: Pop[] = []; private raf = 0; private last = 0; private uid = 1; private spawnAt = 0;
  private cam = { k: 1, x: 0, y: 0 }; private aim: { k: number; x: number; y: number } | null = null; private flash = 0; private fresh = new Map<number, number>(); private boards: Board[] = [];
  private busyReg = new Map<number, [number, number]>(); private on = false; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; ready = false; onReady?: () => void; onFail?: () => void; onCam?: (k: number) => void;
  constructor(cv: HTMLCanvasElement, url: (id: string) => string) { this.cv = cv; this.c = cv.getContext('2d')!; this.url = url; }

  /* ---- Görseller ---- */
  private get(id: string): HTMLImageElement | null {
    const key = this.q === 'low' ? id + '-s' : id; if (this.img.has(key)) return this.img.get(key)!;
    this.img.set(key, null); const i = new Image(); i.decoding = 'async'; i.onload = () => { this.img.set(key, i); this.check(); }; i.onerror = () => { if (/^(o|e)-/.test(id) && !this.ready) this.onFail?.(); }; i.src = this.url(key); return null;
  }
  private need() { return [`o-${this.L.sector}${this.L.n}`, 'e-ortak', 'e-' + this.L.sector]; }
  private check() { if (!this.ready && this.s && this.need().every((i) => this.get(i))) { this.ready = true; this.onReady?.(); this.kick(); } }
  quality(q: Quality) { if (q === this.q && this.w) { return; } this.q = q; this.img.clear(); this.ready = false; if (this.s) { this.need().forEach((i) => this.get(i)); } this.size(this.w, this.h); }
  size(w: number, h: number) { this.w = w; this.h = h; this.dpr = Math.min(DPR[this.q], devicePixelRatio || 1); this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr); this.clamp(); this.kick(); }
  setBoards(b: Board[]) { this.boards = b; }

  /* ---- Sunucu durumu ---- */
  update(s: Snap) {
    const old = this.s, first = !old; this.s = s;
    if (first || old.sector !== s.sector || old.level !== s.level || old.products.join() !== s.products.join()) {
      const was = new Set(this.L?.items.map((i) => `${i.sprite}|${i.x}|${i.y}`)), n = this.L?.n; this.L = makeLayout(s.sector, s.level, s.products);
      this.actors = []; this.busyReg.clear(); this.need().forEach((i) => this.get(i)); this.ready = this.need().every((i) => !!this.get(i));
      if (!first) { this.flash = 1; this.fresh.clear(); if (n === this.L.n) this.L.items.forEach((i, k) => { if (!was.has(`${i.sprite}|${i.x}|${i.y}`)) this.fresh.set(k, 0); }); }
      this.fill(); this.home(true);
    }
    this.crew();
    if (old?.coming && !s.coming && !first) this.delivery();
    this.kick();
  }
  /** Sahne açıldığında içeride zaten bekleyen müşteriler görünür. */
  private fill() { const n = this.target(); for (let i = 0; i < n; i++) { const a = this.customer(); if (i % 4 === 3 && this.L.shelves.length) { const f = this.pickShelf(); a.x = f.x; a.y = f.y; a.dir = 3; a.plan = [{ wait: 1 + Math.random() * 2, anim: 'uzan', face: 3 }]; } else { a.stage = 'queue'; a.since = 0; const p = this.lineUp(a); a.x = p.x; a.y = p.y; a.dir = 1; } } }
  /** Ekrandaki müşteri, gerçek sıradan ve birkaç saniye içinde gelecek olanlardan üretilir. */
  private target() { const s = this.s; if (!s.open || !s.people) return 0; const late = this.wait.reduce((a, w) => a + w.g.customers, 0); return Math.min(s.people, Math.floor(s.queue + late + (s.flow / 3600) * 9)); }

  private crew() {
    const s = this.s, L = this.L, want: [Role | 'patron', string, number, (i: number) => Spot][] = [
      ['kasa', 'kasa', Math.min(L.registers.length, s.staff.kasa ?? 0), (i) => ({ x: 0.72, y: L.registers[i].y })],
      ['reyon', maker[L.sector] ?? 'reyon', Math.min(3, s.staff.reyon ?? 0), (i) => L.machines[i] ?? { x: 1.2 + i * 0.5, y: 2.5 }],
      ['temizlik', 'temizlik', Math.min(2, s.staff.temizlik ?? 0), (i) => L.dirt[i % L.dirt.length]],
      ['satinalma', 'satinalma', Math.min(1, s.staff.satinalma ?? 0), () => ({ x: 1.1, y: 1.95 })],
      ['mudur', 'mudur', Math.min(1, s.staff.mudur ?? 0), () => L.free[1]],
      ['patron', 'patron', 1, () => this.ownerSpot()],
    ];
    for (const [role, look, n, at] of want) { const have = this.actors.filter((a) => a.role === role); have.slice(n).forEach((a) => (a.dead = true)); for (let i = have.length; i < n; i++) { const p = at(i); const a = this.spawn(look, p); a.role = role; a.reg = i; a.dir = role === 'kasa' || role === 'patron' ? 0 : 2; } }
  }
  private ownerSpot(): Spot { const c = Math.min(this.L.registers.length, this.s.staff.kasa ?? 0), r = this.L.registers[c]; return r ? { x: 0.72, y: r.y } : { x: 2.1, y: 3.4 }; }
  private spawn(look: string, p: Spot): Actor { const a: Actor = { id: this.uid++, look, x: p.x, y: p.y, dir: 0, anim: 'dur', t: Math.random(), path: [], speed: WALK, walk: 'yuru', plan: [], wait: 0, alpha: this.last ? 0 : 1 }; this.actors.push(a); return a; }
  private customer(): Actor { const used = new Set(this.actors.map((a) => a.look)), pool = this.q === 'low' ? CUSTOMERS.slice(0, 4) : CUSTOMERS, free = pool.filter((l) => !used.has(l)), l = free.length ? free : pool; const side = Math.random() < 0.5, a = this.spawn(l[Math.floor(Math.random() * l.length)], { x: this.L.n + 0.65, y: side ? 0.5 : this.L.n + 0.8 }); a.stage = 'shop'; a.speed = WALK * (0.88 + Math.random() * 0.26); return a; }
  private pickShelf() { const full = this.L.shelves.filter((f) => (this.s.stock[f.product]?.shelf ?? 0) > 0), l = full.length ? full : this.L.shelves, f = l[Math.floor(Math.random() * l.length)]; return { x: f.front.x + (Math.random() - 0.5) * (f.market ? 1.2 : 0.6), y: f.front.y, product: f.product }; }
  private enter() {
    const a = this.customer(), n = 1 + (Math.random() < 0.45 ? 1 : 0);
    for (let i = 0; i < n; i++) { const p = this.pickShelf(); a.plan.push({ to: p }, { wait: 0.5 + Math.random() * 0.5, anim: 'dur', face: 3 }, { wait: 0.7 + Math.random() * 0.5, anim: 'uzan', face: 3, then: () => { if (!((this.s.stock[p.product]?.shelf ?? 0) > 0)) this.feel(a, 'bos'); } }); }
  }
  private lineUp(a: Actor): Spot {
    if (a.reg === undefined || !this.L.registers[a.reg]) { const load = this.L.registers.map((_, i) => this.actors.filter((x) => x.stage === 'queue' && x.reg === i).length); a.reg = load.indexOf(Math.min(...load)); }
    const line = this.actors.filter((x) => x !== a && (x.stage === 'queue' || x.stage === 'pay') && x.reg === a.reg && (x.slot ?? 0) >= 0); let k = 0; while (line.some((x) => x.slot === k)) k++; a.slot = k; return this.slot(a.reg!, k);
  }
  private slot(reg: number, k: number): Spot { const y = this.L.registers[reg].y, m = this.L.lane; return { x: 2.02 + (k % m) * 0.72, y: y + (k >= m ? 0.32 : 0) }; }
  private feel(a: Actor, m: string) { a.mood = m; a.moodT = 1.8; }

  /* ---- Oyuncunun ve personelin işleri ---- */
  /** Kasaya müşteri çağırır. go, müşteri kasaya VARINCA çalışır; satış isteği ancak o anda gönderilir. Uygun kasa yoksa false. */
  serve(n: number | undefined, ms: number, go: () => Promise<boolean>): boolean {
    const free = this.L.registers.map((_, i) => i).filter((i) => !this.busyReg.has(i) && !this.actors.some((a) => a.stage === 'pay' && a.reg === i)); const r = n !== undefined && free.includes(n) ? n : free.find((i) => this.front(i)) ?? free[0]; if (r === undefined) return false;
    const f = this.front(r) ?? this.nearest() ?? this.customer(); this.pay(f, r, ms / 1000, go); this.kick(); return true;
  }
  get running() { return this.on && this.ready; }
  private front(r: number) { return this.actors.filter((a) => a.stage === 'queue' && a.reg === r).sort((a, b) => a.slot! - b.slot!)[0]; }
  private nearest() { return this.actors.filter((a) => a.stage === 'shop' || a.stage === 'queue').sort((a, b) => a.x + Math.abs(a.y - this.L.n) - b.x - Math.abs(b.y - this.L.n))[0]; }
  private pay(a: Actor, reg: number, sec: number, go?: () => Promise<boolean>) {
    const was = a.reg, k0 = a.slot ?? -1, queued = a.stage === 'queue'; a.stage = 'pay'; a.reg = reg; a.slot = 0; a.path = []; a.wait = 0; a.plan = []; const at = this.slot(reg, 0);
    if (queued && was !== reg) for (const x of this.actors) if (x !== a && x.stage === 'queue' && x.reg === was && x.slot! > k0) x.slot!--;
    a.plan.push({ to: at, fast: 2.4 }, { wait: 0.02, anim: 'dur', face: 1, then: () => {
      this.busyReg.set(reg, [sec, sec]); const k = this.actors.find((x) => x.role === 'kasa' && x.reg === reg) ?? this.actors.find((x) => x.role === 'patron'); if (k && !k.path.length && (k.role === 'kasa' || !k.plan.length)) { k.plan = [{ wait: sec, anim: 'calis', face: 0 }]; k.wait = 0; }
      if (!go) { a.plan.push({ wait: sec, anim: 'uzan', face: 1, then: () => { this.staffPaid(reg); this.leave(a); } }); return; }
      // Elle satış: müşteri, sunucu satışı onaylayınca kasadan ayrılır.
      a.owed = true; a.plan.push({ wait: 4, anim: 'uzan', face: 1, then: () => { a.owed = false; this.leave(a); } });
      void go().then((ok) => { if (!ok && a.owed) { a.owed = false; a.plan = []; a.wait = 0; a.stage = 'queue'; this.busyReg.delete(reg); } });
    } });
  }
  private leave(a: Actor) {
    for (const x of this.actors) if (x !== a && x.stage === 'queue' && x.reg === a.reg) x.slot = Math.max(0, x.slot! - 1); // sıra ancak kasa boşalınca ilerler
    a.slot = -1; a.stage = 'leave'; this.feel(a, (a.since ?? 0) > 14 ? 'saat' : this.s.happy >= 3.4 ? 'kalp' : 'saat'); const taken = new Set(this.actors.map((x) => x.seat)), i = this.L.seats.findIndex((_, k) => !taken.has(k));
    if (i >= 0 && Math.random() < 0.6) { const s = this.L.seats[i]; a.seat = i; a.stage = 'sit'; a.plan.push({ to: { x: s.x, y: s.y - 0.7 }, carry: 'torba' }, { wait: 6 + Math.random() * 7, anim: 'otur', face: s.dir, then: () => { a.seat = undefined; a.stage = 'leave'; a.y = s.y - 0.7; } }); }
    a.plan.push({ to: { x: 3.9, y: this.slot(a.reg ?? 0, 0).y - 0.5 }, carry: 'torba' }, { to: { x: this.L.n + 0.65, y: Math.random() < 0.5 ? 0.5 : this.L.n + 0.8 }, carry: 'torba', then: () => (a.dead = true) });
  }
  shelve(product?: string) { const p = this.actors.find((a) => a.role === 'patron'); if (!p) return; const f = this.L.shelves.find((x) => x.product === product) ?? this.needy() ?? this.L.shelves[0], home = this.ownerSpot(); p.path = []; p.plan = [{ to: this.L.depot, fast: 5 }, { to: f.back, fast: 3.4, carry: 'tasi' }, { wait: 0.5, anim: 'uzan', face: f.market ? 3 : 2 }, { to: home, fast: 2.2 }, { wait: 0.05, face: 0 }]; this.kick(); }
  clean() { const p = this.actors.find((a) => a.role === 'patron'); if (!p) return; p.path = []; p.plan = [...this.mess().slice(0, 1).flatMap((d) => [{ to: d, fast: 4 }, { wait: 1.2, anim: 'paspas' as Anim, face: 2 as Dir }]), { to: this.ownerSpot(), fast: 2.2 }, { wait: 0.05, face: 0 }]; this.kick(); }
  private needy() { return [...this.L.shelves].sort((a, b) => this.fillOf(a.product) - this.fillOf(b.product))[0]; }
  private fillOf(p: string) { const l = this.s.stock[p]; return l ? l.shelf / Math.max(1, l.cap) : 0; }
  private mess() { return this.L.dirt.slice(0, this.s.clean > 0.8 ? 0 : Math.ceil((0.8 - this.s.clean) / 0.17)); }
  private delivery() { const a = this.spawn('teslimat', { x: this.L.n + 0.65, y: 0.5 }); a.role = 'kurye'; a.plan = [{ to: this.L.depot, carry: 'tasi', fast: 1.5 }, { wait: 0.6, anim: 'dur', face: 1 }, { to: { x: this.L.n + 0.65, y: this.L.n + 0.8 }, fast: 1.4, then: () => (a.dead = true) }]; }
  /** Onaylı kazanç ekranda, müşteri kasada öderken gösterilir; o ana kadar bekler. */
  onPaid?: (g: Gain, at: Spot) => [string, string][];
  onNeed?: () => void; private ask = 0;
  private wait: { g: Gain; age: number }[] = [];
  gain(g: Gain) {
    if (g.type !== 'serve') { this.onPaid?.(g, { x: 0, y: 0 }); return; }
    if (g.by === 'sen') { const a = this.actors.filter((x) => x.owed).sort((x, y) => x.wait - y.wait)[0]; this.show(g, a?.reg ?? 0); if (a) a.wait = Math.min(a.wait, 0.12); } else { const w = this.wait[0]; if (!w) this.wait.push({ g: { ...g }, age: 0 }); else { w.g.customers += g.customers; w.g.revenue += g.revenue; w.g.profit += g.profit; w.g.exp += g.exp; } }
    this.kick();
  }
  /** Kasiyerin topladığı kazanç, sıradaki ödemelere bölünerek gösterilir; toplam değişmez. */
  private staffPaid(reg: number) {
    const w = this.wait[0]; if (!w) return; const g = w.g, n = Math.min(g.customers, Math.max(1, Math.ceil(g.customers / Math.max(1, this.actors.filter((x) => x.stage === 'queue' || x.stage === 'shop').length + 1, Math.min(this.L.registers.length, this.s.staff.kasa ?? 1) * 2)))), f = n / Math.max(1, g.customers), last = n >= g.customers;
    const part: Gain = { ...g, id: g.id + ':' + g.customers, customers: n, revenue: last ? g.revenue : Math.floor(g.revenue * f), profit: last ? g.profit : Math.floor(g.profit * f), exp: last ? g.exp : Math.floor(g.exp * f) };
    g.customers -= n; g.revenue -= part.revenue; g.profit -= part.profit; g.exp -= part.exp; w.age = 0; if (last) this.wait.shift(); this.show(part, reg);
  }
  /** Bir kasiyerin müşteri başına süresi (sn). */
  private pace() { const cash = Math.min(this.L.registers.length, this.s.staff.kasa ?? 0); return Math.max(0.6, Math.min(3, (3600 * cash) / Math.max(1, this.s.serveRate))); }
  private show(g: Gain, reg: number) { const r = this.L.registers[reg] ?? this.L.registers[0], lines = this.onPaid?.(g, this.screen(r.x, r.y, 1.6)) ?? []; for (const p of this.pops) if (p.x === r.x && p.y === r.y) { p.t = Math.max(p.t, 1.45); p.up += 50; } if (this.pops.length > 3) this.pops.shift(); this.pops.push({ up: 0, x: r.x, y: r.y, z: 1.55, t: 0, lines }); }

  /** Boşta kalan personele rolüne uygun iş verir. */
  private think(a: Actor, dt: number) {
    const s = this.s, L = this.L;
    if (a.role === 'reyon') {
      const f = this.needy(), stock = f && s.stock[f.product]; if (!s.open) return;
      const m = L.machines[(a.reg ?? 0) % Math.max(1, L.machines.length)];
      if (stock && stock.depot > 0 && this.fillOf(f.product) < 0.985) a.plan = [...(m ? [{ to: m }, { wait: 2.4, anim: 'calis' as Anim, face: 3 as Dir }] : [{ to: { x: L.depot.x, y: L.depot.y + (a.reg ?? 0) * 0.35 } }, { wait: 0.5, anim: 'uzan' as Anim, face: 1 as Dir }]), { to: { x: f.back.x + ((a.reg ?? 0) - 1) * 0.35, y: f.back.y }, carry: 'tasi' }, { wait: 0.8, anim: 'uzan', face: f.market ? 3 : 2 }];
      else a.plan = m ? [{ to: m }, { wait: 2, anim: 'calis', face: 3 }, { wait: 2.5, face: 2 }] : [{ to: { x: 2.2, y: 3.4 + (a.reg ?? 0) * 0.3 } }, { wait: 4, face: 0 }];
    } else if (a.role === 'temizlik') { const l = this.mess(), d = l.length ? l[Math.floor(Math.random() * l.length)] : L.dirt[Math.floor(Math.random() * L.dirt.length)]; a.plan = [{ to: d }, { wait: 3, anim: 'paspas', face: Math.random() < 0.5 ? 0 : 2 }, { wait: 2 }]; }
    else if (a.role === 'mudur') a.plan = [{ to: L.free[Math.floor(Math.random() * L.free.length)] }, { wait: 5, face: Math.random() < 0.5 ? 0 : 2 }];
    else if (a.role === 'satinalma') a.plan = [{ to: { x: 1.1, y: 1.95 } }, { wait: 6, face: 0 }, { to: L.depot }, { wait: 3, face: 1 }];
    else if (a.role === 'patron') { const h = this.ownerSpot(); if (Math.hypot(h.x - a.x, h.y - a.y) > 0.1) a.plan = [{ to: h }, { wait: 0.05, face: 0 }]; else { a.anim = 'dur'; } }
    else if (a.stage === 'shop') { a.stage = 'queue'; a.since = 0; this.lineUp(a); }
    else if (a.stage === 'queue') { a.since = (a.since ?? 0) + dt; const p = this.slot(a.reg ?? 0, a.slot ?? 0); if (Math.hypot(p.x - a.x, p.y - a.y) > 0.08) { const near = Math.hypot(p.x - a.x, p.y - a.y) < 1.4; a.path = near ? [{ x: p.x, y: a.y }, p] : L.walk(a, p); a.walk = 'yuru'; a.speed = WALK * (near ? 2.4 : 1.25); } else { a.anim = 'dur'; a.dir = 1; if (a.since > 12 && !a.moodT && Math.random() < dt * 0.12) this.feel(a, 'saat'); } }
    else if (a.stage === 'leave' && !a.plan.length) a.dead = true;
  }
  private move(a: Actor, dt: number) {
    a.t += dt; a.alpha = a.dead ? Math.max(0, a.alpha - dt * 4) : Math.min(1, a.alpha + dt * 4); if (a.moodT) a.moodT = Math.max(0, a.moodT - dt);
    if (a.path.length) {
      let left = a.speed * dt; a.anim = a.walk;
      while (left > 0 && a.path.length) { const p = a.path[0], dx = p.x - a.x, dy = p.y - a.y, d = Math.abs(dx) + Math.abs(dy); if (d < 0.004) { a.path.shift(); continue; } a.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 1) : dy > 0 ? 2 : 3; const m = Math.min(left, Math.max(Math.abs(dx), Math.abs(dy))); if (Math.abs(dx) > Math.abs(dy)) a.x += Math.sign(dx) * m; else a.y += Math.sign(dy) * m; if (m < 0.0001) { a.x = p.x; a.y = p.y; } left -= m; }
      return;
    }
    if (a.wait > 0) { a.wait -= dt; if (a.wait > 0) return; const j = a.plan.shift(); j?.then?.(); a.wait = 0; return; }
    const j = a.plan[0]; if (!j) { a.anim = 'dur'; if (!a.dead) this.think(a, dt); return; }
    if (j.to) { if (Math.hypot(j.to.x - a.x, j.to.y - a.y) < 0.05) { a.plan.shift(); a.speed = WALK; j.then?.(); return; } a.speed = WALK * (j.fast ?? 1); a.walk = j.carry ?? 'yuru'; a.path = this.L.walk(a, j.to); a.path.push({ x: j.to.x, y: j.to.y }); return; }
    if (j.face !== undefined) a.dir = j.face; a.anim = j.anim ?? 'dur'; a.t = 0; a.wait = j.wait ?? 0.01;
    if (j.anim === 'otur' && a.seat !== undefined) { const s = this.L.seats[a.seat]; a.x = s.x; a.y = s.y; }
  }
  private step(dt: number) {
    const s = this.s; for (const [k, v] of this.busyReg) { v[0] -= dt; if (v[0] <= 0) this.busyReg.delete(k); }
    // Uzun süre ödeme yapan müşteri olmazsa bekleyen kazanç yazısız eklenir; bakiye geride kalmaz.
    for (const w of [...this.wait]) { w.age += dt; if (w.age > 25) { this.wait.splice(this.wait.indexOf(w), 1); this.onPaid?.({ ...w.g, type: 'shelve' }, { x: 0, y: 0 }); } }
    // Gelen müşteri: sunucudaki sıra ve geliş hızına göre, ekrandaki sınırla.
    this.spawnAt -= dt; const inside = this.actors.filter((a) => a.stage && (a.stage === 'shop' || a.stage === 'queue')).length, all = this.actors.filter((a) => a.stage && !a.dead).length;
    if (this.spawnAt <= 0 && inside < this.target() && all < s.people + 4) { this.enter(); this.spawnAt = 0.7 + Math.random() * 0.8; }
    // Kasiyerler sıradakine kendileri hizmet eder; hız gerçek kapasiteye bağlıdır.
    const cash = Math.min(this.L.registers.length, s.staff.kasa ?? 0);
    for (let r = 0; r < cash; r++) { const f = this.front(r); const at = this.slot(r, 0); if (f && this.wait.length && Math.hypot(f.x - at.x, f.y - at.y) < 0.15 && !this.busyReg.has(r) && !this.actors.some((a) => a.stage === 'pay' && a.reg === r)) this.pay(f, r, this.pace()); }
    // Kasada müşteri bekliyor ama onaylı satış gelmediyse sunucuya sor.
    this.ask -= dt; if (cash && !this.wait.length && this.ask <= 0 && s.queue >= 0.9 && this.actors.some((a) => a.stage === 'queue')) { this.ask = 1.3; this.onNeed?.(); }
    for (const a of this.actors) this.move(a, dt); this.actors = this.actors.filter((a) => !(a.dead && a.alpha <= 0));
    for (const p of this.pops) p.t += dt; this.pops = this.pops.filter((p) => p.t < 1.9); if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 0.9); for (const [k, v] of this.fresh) if (v + dt * 1.6 >= 1) this.fresh.delete(k); else this.fresh.set(k, v + dt * 1.6);
    if (this.aim) { const c = this.cam, e = 1 - Math.exp(-dt * 9); c.k += (this.aim.k - c.k) * e; c.x += (this.aim.x - c.x) * e; c.y += (this.aim.y - c.y) * e; if (Math.abs(this.aim.k - c.k) < 0.004) { Object.assign(c, this.aim); this.aim = null; } }
  }

  /* ---- Kamera ---- */
  private fit() { const n = this.L?.n ?? 6; return Math.min(this.w / ((2 * n + 0.5) * KX), this.h / ((2 * n + 1.2) * KY + 2.7 * KZ)); }
  /** Oda merkezine göre konum; cam.x,y piksel kaydırmadır. */
  private origin() { const n = this.L.n, f = this.fit() * this.cam.k; return { f, x: this.w / 2 + this.cam.x, y: this.h / 2 + this.cam.y - (((2 * n + 0.9) * KY - 2.95 * KZ) / 2) * f }; }
  screen(x: number, y: number, z = 0): Spot { const o = this.origin(); return { x: o.x + (y - x) * KX * o.f, y: o.y + ((x + y) * KY - z * KZ) * o.f }; }
  private clamp(c = this.cam) { c.k = Math.max(1, Math.min(3.2, c.k)); const m = (c.k - 1) / 2; c.x = Math.max(-this.w * m, Math.min(this.w * m, c.x)); c.y = Math.max(-this.h * m, Math.min(this.h * m, c.y)); return c; }
  zoom(f: number, px = this.w / 2, py = this.h / 2, soft = false) { const a = { ...(soft && this.aim ? this.aim : this.cam) }, k = Math.max(1, Math.min(3.2, a.k * f)), r = k / a.k; const t = this.clamp({ k, x: px - this.w / 2 - (px - this.w / 2 - a.x) * r, y: py - this.h / 2 - (py - this.h / 2 - a.y) * r }); if (soft && !this.calm) this.aim = t; else { this.aim = null; this.cam = t; } this.onCam?.(t.k); this.kick(); }
  pan(dx: number, dy: number) { this.aim = null; this.cam.x += dx; this.cam.y += dy; this.clamp(); this.kick(); }
  home(now = false) { if (now || this.calm) { this.aim = null; this.cam = { k: 1, x: 0, y: 0 }; } else this.aim = { k: 1, x: 0, y: 0 }; this.onCam?.(1); this.kick(); }

  /* ---- Çizim ---- */
  start() { this.on = true; this.kick(); }
  stop() { this.on = false; cancelAnimationFrame(this.raf); this.raf = 0; }
  /** Ekran kapanınca bekleyen yazılar bırakılır. */
  drop() { this.wait = []; }
  destroy() { this.stop(); this.img.clear(); }
  private kick() { if (this.on && !this.raf && this.ready) this.raf = requestAnimationFrame(this.loop); }
  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop); const min = 1000 / (this.calm ? 4 : FPS[this.q]) - 3; if (this.last && t - this.last < min) return;
    const dt = Math.min(0.1, this.last ? (t - this.last) / 1000 : 0.016); this.last = t; if (!this.ready || !this.w) return;
    for (let left = dt; left > 0; left -= 0.05) this.step(Math.min(0.05, left)); this.draw(t / 1000);
  };
  private sprite(sheet: string, name: string, x: number, y: number, flip = false, alpha = 1, lift = 0, scale = 1) {
    const im = this.get(sheet), r = ATLAS.atlas[sheet]?.[name]; if (!im || !r) return; const c = this.c, d = this.q === 'low' ? 2 : 1, sx = (y - x) * KX, sy = (x + y) * KY - lift;
    if (alpha < 1) c.globalAlpha = alpha; if (flip) { c.save(); c.translate(sx, sy); c.scale(-1, 1); c.drawImage(im, r[0] / d, r[1] / d, r[2] / d, r[3] / d, -r[4], -r[5], r[2], r[3]); c.restore(); } else c.drawImage(im, r[0] / d, r[1] / d, r[2] / d, r[3] / d, sx - r[4] * scale, sy - r[5] * scale, r[2] * scale, r[3] * scale); if (alpha < 1) c.globalAlpha = 1;
  }
  private person(a: Actor) { const back = a.dir === 1 || a.dir === 3, flip = a.dir > 1, n = FRAMES[a.anim], rate = a.anim === 'otur' ? 0.45 : a.anim === 'calis' || a.anim === 'paspas' ? 7 : 8.2 * (a.speed / WALK) ** 0.6, f = Math.floor(a.t * rate) % n; this.sprite('k-' + a.look, `${a.anim}${back ? 'a' : 'o'}${f}`, a.x, a.y, flip, a.alpha); }
  private name(i: number) { const it = this.L.items[i]; if (it.kind === 'shelf') { const l = this.s.stock[it.product!], v = l ? l.shelf / Math.max(1, l.cap) : 0; return `${it.sprite}-${v <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(v * 4 - 0.05)))}`; } if (it.kind === 'depot') { const t = Object.values(this.s.stock), v = t.reduce((a, l) => a + l.depot / Math.max(1, l.depotCap), 0) / Math.max(1, t.length); return `depo${v <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(v * 4)))}`; } return it.sprite; }
  private draw(t: number) {
    const c = this.c, o = this.origin(), L = this.L; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height); c.setTransform(this.dpr * o.f, 0, 0, this.dpr * o.f, this.dpr * o.x, this.dpr * o.y); c.imageSmoothingQuality = this.q === 'high' ? 'high' : 'medium';
    const key = `${L.sector}${L.n}`, room = this.get('o-' + key), r = ATLAS.oda[key]; if (room && r) c.drawImage(room, -r[2], -r[3], r[0], r[1]);
    this.boards.slice(0, 2).forEach((b, i) => this.board(b, L.boards[i]));
    this.mess().forEach((d, i) => this.sprite('e-ortak', `kir${i % 3}`, d.x, d.y));
    const glow = (x: number, y: number, rx: number, ry: number) => { const p = 0.5 + 0.5 * Math.sin(t * 3.4); c.save(); c.transform(-KX, KY, KX, KY, (y - x) * KX, (x + y) * KY); c.beginPath(); c.roundRect(-rx, -ry, rx * 2, ry * 2, 0.16); c.fillStyle = `rgba(240,196,92,${0.16 + 0.14 * p})`; c.fill(); c.lineWidth = 0.035; c.strokeStyle = `rgba(255,216,128,${0.5 + 0.4 * p})`; c.stroke(); c.restore(); };
    const tips: [number, number, number, string][] = [], s = this.s;
    if (s.open) {
      if (s.canServe && s.queue >= 1) L.registers.forEach((g, i) => { if (!this.busyReg.has(i) && (i >= (s.staff.kasa ?? 0) || this.front(i))) { if (i >= (s.staff.kasa ?? 0)) tips.push([g.x, g.y, 1.75, 'i06']); glow(g.x, g.y, 0.5, 0.78); } });
      if (s.canShelve) { const seen = new Set<string>(); for (const f of L.shelves) if (this.fillOf(f.product) < 0.45 && s.stock[f.product].depot > 0) { const it = L.items[f.item], w = (it.box[2] - it.box[0]) / 2; glow(it.x, it.y, w + 0.1, 0.45); if (!seen.has(f.product)) { seen.add(f.product); tips.push([it.x, it.y, f.market ? 2.05 : 1.85, 'i10']); } } }
      if (!s.coming && Object.values(s.stock).some((l) => l.depot < l.depotCap * 0.06)) { glow(0.45, 1.2, 0.5, 1.12); tips.push([0.45, 1.2, 2.35, 'i09']); }
      const m = this.mess()[0]; if (m) tips.push([m.x, m.y, 0.75, 'temiz']);
    }
    // Kişiler, önünde durdukları son eşyanın ardından çizilir.
    const slots: Actor[][] = L.order.map(() => []), zero: Actor[] = [];
    for (const a of this.actors) { let at = -1; if (a.anim === 'otur' && a.seat !== undefined) { const st = L.seats[a.seat]; at = L.order.indexOf(st.item) - (st.after ? 0 : 1); } else L.order.forEach((k, i) => { const b = L.items[k].box, f = a.x >= b[2] - 0.05 || a.y >= b[3] - 0.05, g = a.x <= b[0] + 0.05 || a.y <= b[1] + 0.05; if (f && !g) at = i; }); (at < 0 ? zero : slots[at]).push(a); }
    const people = (l: Actor[]) => { l.sort((a, b) => a.x + a.y - b.x - b.y); for (const a of l) this.person(a); };
    people(zero); L.order.forEach((k, i) => { const it = L.items[k], f = this.fresh.get(k), e = f === undefined ? 0 : (1 - f) ** 2 * 150 * Math.abs(Math.cos(f * 6)); this.sprite(it.sheet, this.name(k), it.x, it.y, false, f === undefined ? 1 : Math.min(1, f * 3), e); people(slots[i]); });
    if (s.building) { this.sprite('e-ortak', 'koni', L.n - 0.5, L.n + 0.6); this.sprite('e-ortak', 'koliler', L.n - 1.5, L.n + 0.45); this.sprite('e-ortak', 'koni', L.n - 2.3, L.n + 0.6); }
    const u = 1 / o.f; // yazı ve simgeler yakınlaşmadan bağımsız boyda
    for (const [i, v] of this.busyReg) { const g = L.registers[i]; if (!g) continue; const x = (g.y - g.x) * KX, y = (g.x + g.y) * KY - 1.85 * KZ; c.beginPath(); c.arc(x, y, 11 * u, 0, 7); c.fillStyle = '#0c1826d9'; c.fill(); c.beginPath(); c.arc(x, y, 8 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - v[0] / v[1])); c.lineWidth = 3.4 * u; c.strokeStyle = '#25c686'; c.stroke(); }
    for (const [x, y, z, i] of tips) this.bubble((y - x) * KX, (x + y) * KY - z * KZ - Math.sin(t * 2.6 + x) * 3 * u, u, i, 15);
    for (const a of this.actors) if (a.mood && a.moodT) { c.globalAlpha = Math.min(1, a.moodT * 3); this.bubble((a.y - a.x) * KX, (a.x + a.y) * KY - 1.85 * KZ, u, a.mood, 9.5); c.globalAlpha = 1; }
    c.textAlign = 'center'; for (const p of this.pops) { const k = p.t / 1.9, x = (p.y - p.x) * KX, y = (p.x + p.y) * KY - p.z * KZ - (34 * (1 - (1 - k) ** 3) + p.up) * u; c.globalAlpha = Math.min(1, p.t * 8, (1 - k) * 4); p.lines.forEach(([m, col], i) => { c.font = `750 ${(i ? 12.5 : 17) * u}px "Archivo Variable",system-ui,sans-serif`; const yy = y + (i ? 5 + i * 15 : 0) * u; c.lineWidth = 4 * u; c.lineJoin = 'round'; c.strokeStyle = '#0c1826'; c.strokeText(m, x, yy); c.fillStyle = col; c.fillText(m, x, yy); }); c.globalAlpha = 1; }
    if (this.flash > 0) { c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); const g = c.createLinearGradient(0, 0, this.w, this.h), k = 1 - this.flash; for (const [d, al] of [[-0.25, 0], [0, 0.75], [0.25, 0]] as const) g.addColorStop(Math.max(0, Math.min(1, k * 1.4 - 0.2 + d)), `rgba(255,222,150,${al})`); c.fillStyle = g; c.fillRect(0, 0, this.w, this.h); }
  }
  private bubble(x: number, y: number, u: number, icon: string, r: number) {
    const c = this.c; r *= u; c.beginPath(); c.arc(x, y, r, 0, 7); c.moveTo(x - r * 0.35, y + r * 0.9); c.lineTo(x, y + r * 1.45); c.lineTo(x + r * 0.35, y + r * 0.9); c.fillStyle = '#132538f2'; c.fill(); c.beginPath(); c.arc(x, y, r, 0, 7); c.lineWidth = 1.6 * u; c.strokeStyle = '#ddb762'; c.stroke();
    const im = /^i\d/.test(icon) ? this.icon(icon) : icon === 'saat' ? this.icon('i23') : icon === 'bos' ? this.icon('i10') : null;
    if (im) c.drawImage(im, x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.44);
    else if (icon === 'kalp') { const k = r * 0.62; c.beginPath(); c.moveTo(x, y + k * 0.85); c.bezierCurveTo(x - k * 1.6, y - k * 0.2, x - k * 0.75, y - k * 1.25, x, y - k * 0.42); c.bezierCurveTo(x + k * 0.75, y - k * 1.25, x + k * 1.6, y - k * 0.2, x, y + k * 0.85); c.fillStyle = '#ff7d86'; c.fill(); }
    else if (icon === 'temiz') for (const [dx, dy, k] of [[-0.12, 0.08, 0.58], [0.42, -0.38, 0.28]]) { const X = x + dx * r, Y = y + dy * r, q = k * r; c.beginPath(); c.moveTo(X, Y - q); c.quadraticCurveTo(X, Y, X + q, Y); c.quadraticCurveTo(X, Y, X, Y + q); c.quadraticCurveTo(X, Y, X - q, Y); c.quadraticCurveTo(X, Y, X, Y - q); c.fillStyle = '#8fdcff'; c.fill(); }
  }
  iconUrl: (id: string) => string = (i) => i;
  private icon(id: string) { const k = '#' + id; if (this.img.has(k)) return this.img.get(k)!; this.img.set(k, null); const i = new Image(); i.onload = () => this.img.set(k, i); i.src = this.iconUrl(id); return null; }
  /** Duvar panosu: yazı ve görsel duvar düzlemine oturur. */
  private board(b: Board, p: Spot) {
    const c = this.c, z = 2.12, w = 1.72, h = 0.74; c.save(); c.transform(KX / 100, KY / 100, 0, KZ / 100, (p.y - w / 2) * KX, (p.y - w / 2) * KY - z * KZ);
    c.beginPath(); c.roundRect(0, 0, w * 100, h * 100, 7); c.fillStyle = '#d9a93c'; c.fill(); c.beginPath(); c.roundRect(4, 4, w * 100 - 8, h * 100 - 8, 5); c.fillStyle = '#10233a'; c.fill(); let x = 10; const top = h * 50;
    if (b.img) { c.drawImage(b.img, 9, 9, h * 100 - 18, h * 100 - 18); x = h * 100 - 2; } const room = w * 100 - x - 10; c.textAlign = 'left'; c.direction = 'ltr';
    const line = (m: string, y: number, size: number, col: string, wt: number) => { let f = size; do c.font = `${wt} ${f}px "Archivo Variable",system-ui,sans-serif`; while (c.measureText(m).width > room && --f > 9); while (m.length > 3 && c.measureText(m).width > room) m = m.slice(0, -2).trimEnd() + '…'; c.fillStyle = col; c.fillText(m, x, y); };
    if (b.sub) { line(b.name, top + 1, 21, '#f3dfae', 750); line(b.sub, top + 19, 12.5, '#b4c4d4', 550); } else line(b.name, top + 7, 22, '#f3dfae', 750); c.restore();
  }

  /* ---- Dokunma ---- */
  hit(px: number, py: number): Hit | null {
    const o = this.origin(), X = (px - o.x) / o.f, Y = (py - o.y) / o.f, pad = 8 / o.f;
    for (const a of [...this.actors].sort((x, y) => y.x + y.y - x.x - x.y)) { const sx = (a.y - a.x) * KX, sy = (a.x + a.y) * KY; if (Math.abs(X - sx) < 30 + pad && Y < sy + 8 && Y > sy - 1.62 * KZ) { if (a.role === 'kurye') return { kind: 'courier' }; if (a.role === 'kasa' && this.s.queue >= 1 && this.s.canServe) return { kind: 'register', n: a.reg! }; if (a.role && a.role !== 'patron') return { kind: 'staff', role: a.role }; if (a.role === 'patron' && a.x < 1) return { kind: 'register', n: Math.min(this.L.registers.length - 1, this.s.staff.kasa ?? 0) }; if (a.stage === 'queue' || a.stage === 'pay') return { kind: 'register', n: a.reg ?? 0 }; } }
    for (const d of this.mess()) if (Math.hypot(X - (d.y - d.x) * KX, (Y - (d.x + d.y) * KY + 26) * 1.2) < 46 + pad) return { kind: 'dirt' };
    for (const k of [...this.L.order].reverse()) { const it = this.L.items[k]; if (!['shelf', 'register', 'depot'].includes(it.kind)) continue; const r = ATLAS.atlas[it.sheet]?.[this.name(k)]; if (!r) continue; const z = (it.kind === 'shelf' ? (this.L.sector === 'market' ? 1.7 : 1.45) : it.kind === 'depot' ? 2 : 1.2) * KZ, b = it.box, cx = X; // izdüşen kutunun içinde mi
      const l = (b[1] - b[2]) * KX, rr = (b[3] - b[0]) * KX; if (cx < l - pad || cx > rr + pad) continue; const mid = (b[3] - b[2]) * KX, low = cx < mid ? (b[2] + b[1]) * KY + ((cx - l) / Math.max(1, mid - l)) * (b[3] - b[1]) * KY : (b[2] + b[3]) * KY - ((cx - mid) / Math.max(1, rr - mid)) * (b[2] - b[0]) * KY, m2 = (b[1] - b[0]) * KX, high = cx < m2 ? (b[2] + b[1]) * KY - ((cx - l) / Math.max(1, m2 - l)) * (b[2] - b[0]) * KY : (b[0] + b[1]) * KY + ((cx - m2) / Math.max(1, rr - m2)) * (b[3] - b[1]) * KY;
      if (Y > high - z - pad && Y < low + pad) return it.kind === 'shelf' ? { kind: 'shelf', product: it.product! } : it.kind === 'depot' ? { kind: 'depot' } : { kind: 'register', n: it.n }; }
    return null;
  }
  /** Denetim için: ekrandaki kişi sayısı. */
  stats() { return { customers: this.actors.filter((a) => a.stage).length, crew: this.actors.filter((a) => a.role).map((a) => a.role) }; }
}
