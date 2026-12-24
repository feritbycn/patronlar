import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { DoorOpen, Maximize, Minus, Plus, Settings2, Store } from 'lucide-react';
import { MANUAL_MS, SCENE, sectorOf, type Gain, type Role } from '@ps/game';
import { api, type Sponsor } from './api.ts';
import { hold, onGain, release, useGame, type Biz } from './ctx.tsx';
import { money, num, pct, productName } from './fmt.ts';
import { t } from './i18n.ts';
import { local } from './local.ts';
import { Stage, type Hit, type Quality } from './scene/stage.ts';
import { Btn, Countdown, Img, Row, Stars, asset, bizArt, liveQueue } from './ui.tsx';

const auto = (): Quality => { const n = navigator as Navigator & { deviceMemory?: number }; return (n.deviceMemory ?? 4) <= 2 || n.hardwareConcurrency <= 4 ? 'low' : (n.deviceMemory ?? 4) <= 4 && n.hardwareConcurrency < 8 ? 'mid' : 'high'; };
export const savedQuality = () => { const q = local.get('ps.gfx'); return q === 'low' || q === 'mid' || q === 'high' ? q : null; };
export const roleName = (r: Role, sector: string) => (r === 'reyon' && ['firin', 'kafe', 'fastfood'].includes(sector) ? t(`role.reyon.${sector}`) : t('role.' + r));

/** Canlı işletme sahnesi. Görsel açılamazsa veya panelden kapatılırsa bina görseli kalır; bütün işlemler alttaki düğmelerle de yapılır. */
export function LiveScene({ b }: { b: Biz }) {
  const g = useGame(), cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), st = useRef<Stage | null>(null), G = useRef(g), B = useRef(b); G.current = g; B.current = b;
  const [mode, setMode] = useState<'load' | 'on' | 'off'>(SCENE.on ? 'load' : 'off'), [out, setOut] = useState(false), [k, setK] = useState(1), [q, setQ] = useState<Quality>(savedQuality() ?? auto()), [ad, setAd] = useState<Sponsor | null>(null);
  const s = sectorOf(b.sector), off = mode === 'off';

  const snap = () => {
    const b = B.current, g = G.current, now = g.now(), stock = Object.fromEntries(b.stock.map((l) => [l.product, { shelf: l.shelf, cap: l.shelfCap, depot: l.depot, depotCap: l.depotCap }])), staff: Partial<Record<Role, number>> = {};
    for (const x of b.staff) staff[x.role] = (staff[x.role] ?? 0) + x.count;
    return { sector: b.sector, level: b.level, products: s.products.map((p) => p.id), stock, queue: liveQueue(b, now, g.s.serverNow), flow: b.liveDemand, serveRate: b.liveRate, clean: b.clean, happy: b.satisfaction, staff, open: b.opensAt <= now && !b.suspended, building: !!b.upgrade, coming: b.orders.length > 0, name: b.name, people: SCENE.maxPeople,
      canServe: b.stock.some((l) => l.shelf > 0), canShelve: b.stock.some((l) => l.depot > 0 && l.shelf < l.shelfCap) };
  };
  useEffect(() => {
    if (!SCENE.on) return;
    let x: Stage; try { x = new Stage(cv.current!, (id) => asset('scene/' + id)); } catch { setMode('off'); return; }
    st.current = x; x.iconUrl = asset; x.onReady = () => setMode('on'); x.onFail = () => setMode('off'); x.onCam = setK; x.quality(q); x.update(snap());
    const ro = new ResizeObserver(([e]) => x.size(e.contentRect.width, e.contentRect.height)); ro.observe(box.current!);
    // Ekran dışındayken veya uygulama arkadayken çizim durur.
    let seen = true; const run = () => { if (seen && !document.hidden) x.start(); else { x.stop(); x.drop(); release(b.id); } }; const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }); io.observe(box.current!); document.addEventListener('visibilitychange', run); run();
    const tick = setInterval(() => { if (!document.hidden && seen) x.update(snap()); }, 500);
    x.onNeed = () => G.current.refresh(); x.onPaid = (n, p) => { hold(b.id, -n.customers, -n.profit); if (n.type === 'serve') fly(box.current!, p); return lines(n); };
    const stop = onGain((n) => { if (n.businessId !== b.id || !x.running) return; hold(b.id, n.customers, n.profit); x.gain(n); });
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = box.current!.getBoundingClientRect(); x.zoom(Math.exp(-e.deltaY * 0.003), e.clientX - r.left, e.clientY - r.top); }; const el = box.current!; el.addEventListener('wheel', wheel, { passive: false });
    if (import.meta.env.MODE === 'demo' || import.meta.env.DEV) (window as unknown as { __stage?: Stage }).__stage = x;
    return () => { ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', run); clearInterval(tick); stop(); el.removeEventListener('wheel', wheel); x.destroy(); release(b.id); st.current = null; };
  }, [b.id]);
  useEffect(() => { st.current?.update(snap()); }, [b, g.s]);
  useEffect(() => { st.current?.quality(q); }, [q]);
  useEffect(() => { let on = true; if (SCENE.on && SCENE.sponsors) api.sponsors(b.cityId).then((l) => on && setAd(l[0] ?? null), () => {}); return () => { on = false; }; }, [b.cityId]);
  useEffect(() => {
    const x = st.current; if (!x) return; const logo = new Image(), pic = new Image(); let on = true;
    const put = () => { if (on) x.setBoards([{ name: b.name, sub: t('sector.' + b.sector) === 'sector.' + b.sector ? s.name : t('sector.' + b.sector), img: logo.complete && logo.naturalWidth ? logo : null }, ...(ad ? [{ name: ad.name, sub: t('ad.label'), img: pic.complete && pic.naturalWidth ? pic : null }] : [])]); };
    logo.onload = put; pic.onload = put; logo.src = asset(`l${String(g.s.player.logo + 1).padStart(2, '0')}`); if (ad?.img) pic.src = api.img(ad.img); put(); return () => { on = false; };
  }, [b.id, b.name, ad, mode]);

  /* ---- Dokunma, kaydırma, iki parmakla yakınlaştırma ---- */
  const ptr = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), at = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: PointerEvent) => { if (ptr.current.size === 0) moved.current = 0; ptr.current.set(e.pointerId, at(e)); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); };
  const move = (e: PointerEvent) => {
    const o = ptr.current.get(e.pointerId), x = st.current; if (!o || !x) return; const p = at(e), l = [...ptr.current.entries()];
    if (l.length === 2) { const z = l.find(([i]) => i !== e.pointerId)![1], a = Math.hypot(o.x - z.x, o.y - z.y), c = Math.hypot(p.x - z.x, p.y - z.y); moved.current += 20; if (a > 10) x.zoom(c / a, (p.x + z.x) / 2, (p.y + z.y) / 2); }
    else { moved.current += Math.hypot(p.x - o.x, p.y - o.y); if (moved.current > 8) x.pan(p.x - o.x, p.y - o.y); }
    ptr.current.set(e.pointerId, p);
  };
  const up = (e: PointerEvent) => { const had = ptr.current.delete(e.pointerId); if (had && e.type === 'pointerup' && ptr.current.size === 0 && moved.current <= 8) { const p = at(e), h = st.current?.hit(p.x, p.y); if (h) tap(h); } };
  const tap = (h: Hit) => {
    const b = B.current, now = G.current.now();
    if (h.kind === 'register') return void work.serve(G.current, b, h.n);
    if (h.kind === 'dirt') return void work.clean(G.current, b);
    if (h.kind === 'shelf') { const l = b.stock.find((x) => x.product === h.product)!; if (l.depot > 0 && l.shelf < l.shelfCap) return void work.shelve(G.current, b, h.product); return g.sheet(<ShelfInfo id={b.id} product={h.product} />); }
    if (h.kind === 'depot' || h.kind === 'courier') return g.sheet(<DepotInfo id={b.id} />);
    if (b.opensAt <= now) g.sheet(<StaffInfo id={b.id} role={h.role} />);
  };
  const label = useMemo(() => t('sc.label', { name: b.name }), [b.name]);
  useEffect(() => { stages.set(b.id, () => st.current); return () => { stages.delete(b.id); }; }, [b.id]);

  return <div className={`live ${mode} ${out ? 'out' : ''}`} ref={box}>
    {!off && <canvas ref={cv} role="img" aria-label={label} style={{ touchAction: k > 1.01 ? 'none' : 'pan-y' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />}
    {(off || out || mode === 'load') && <div className="front"><Img id={bizArt(b.sector, b.level)} alt={b.name} />{mode === 'load' && !out && <p role="status">{t('sc.load')}</p>}</div>}
    {!off && <div className="cams">
      <button type="button" className="ic" onClick={() => setOut(!out)} aria-label={t(out ? 'sc.in' : 'sc.out')} title={t(out ? 'sc.in' : 'sc.out')}>{out ? <DoorOpen /> : <Store />}</button>
      {!out && <><button type="button" className="ic" onClick={() => st.current?.zoom(1.45, undefined, undefined, true)} disabled={k >= 3.15} aria-label={t('geo.zoomIn')}><Plus /></button>{k > 1.01 && <><button type="button" className="ic" onClick={() => st.current?.zoom(1 / 1.45, undefined, undefined, true)} aria-label={t('geo.zoomOut')}><Minus /></button><button type="button" className="ic" onClick={() => st.current?.home()} aria-label={t('sc.reset')}><Maximize /></button></>}</>}
      <button type="button" className="ic" onClick={() => g.sheet(<Graphics q={savedQuality()} set={(v) => { if (v) local.set('ps.gfx', v); else local.del('ps.gfx'); setQ(v ?? auto()); }} />)} aria-label={t('sc.gfx')}><Settings2 /></button></div>}
  </div>;
}
const stages = new Map<string, () => Stage | null>();
const lines = (n: Gain): [string, string][] => (n.type !== 'serve' ? [] : [[`+${money(n.revenue)}`, '#5ff0b4'], ...(n.profit > 0 ? [[`${t('sc.net')} +${money(n.profit)}`, '#f5d98f'] as [string, string]] : []), ...(n.exp > 0 ? [[`+${num(n.exp)} XP`, '#9fd0ff'] as [string, string]] : [])]);
/** Onaylanan satıştan sonra paralar üstteki bakiyeye uçar. */
function fly(box: HTMLElement, p: { x: number; y: number }) {
  const to = document.querySelector('.coins button'); if (!to || matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelectorAll('.flyer').length > 8) return;
  const r = box.getBoundingClientRect(), d = to.getBoundingClientRect(), x = r.left + p.x, y = r.top + p.y; if (y < 0 || y > innerHeight || p.x < 0 || p.x > r.width) return;
  for (let i = 0; i < 3; i++) { const e = document.createElement('img'); e.src = asset('r02'); e.className = 'flyer'; e.alt = ''; document.body.append(e); const a = (i - 1) * 26;
    e.animate([{ transform: `translate(${x - 11}px,${y - 11}px) scale(.4)`, opacity: 0 }, { transform: `translate(${x - 11 + a}px,${y - 46}px) scale(1)`, opacity: 1, offset: 0.3 }, { transform: `translate(${d.left + 6}px,${d.top + d.height / 2 - 11}px) scale(.7)`, opacity: 0.9 }], { duration: 760 + i * 90, easing: 'cubic-bezier(.45,.05,.6,1)' }).finished.finally(() => e.remove()); }
}

/** Aynı işi sahne de düğmeler de başlatır. */
export const work = {
  serve(g: ReturnType<typeof useGame>, b: Biz, reg?: number) {
    const now = g.now(), busy = g.s.jobs.filter((j) => j.businessId === b.id && j.type === 'serve' && j.endAt > now).length;
    if (busy >= b.registers) return; if (!b.stock.some((l) => l.shelf > 0)) { g.toast(t('err.SHELF_EMPTY'), true); return; }
    if (liveQueue(b, now, g.s.serverNow) < 1) { g.toast(t('err.NO_CUSTOMER')); return; }
    const x = stages.get(b.id)?.(), send = () => g.act('serve', { businessId: b.id });
    // Sahne açıksa satış, müşteri kasaya varınca başlar; sahne görünmüyorsa hemen gönderilir.
    if (x?.running) x.serve(reg, MANUAL_MS.serve, send); else void send();
  },
  shelve(g: ReturnType<typeof useGame>, b: Biz, product?: string) { if (g.s.jobs.some((j) => j.businessId === b.id && j.type === 'shelve' && j.endAt > g.now())) return; stages.get(b.id)?.()?.shelve(product); void g.act('shelve', { businessId: b.id }); },
  clean(g: ReturnType<typeof useGame>, b: Biz) { if (g.s.jobs.some((j) => j.businessId === b.id && j.type === 'clean' && j.endAt > g.now())) return; stages.get(b.id)?.()?.clean(); void g.act('clean', { businessId: b.id }); },
};

/* ---- Sahneden açılan bilgi kartları ---- */
const useBiz = (id: string) => { const g = useGame(); return { g, b: g.s.businesses.find((x) => x.id === id)! }; };
function ShelfInfo({ id, product }: { id: string; product: string }) {
  const { g, b } = useBiz(id), l = b.stock.find((x) => x.product === product)!, p = sectorOf(b.sector).products.find((x) => x.id === product)!, full = l.shelf >= l.shelfCap;
  return <><h2>{productName(b.sector, product)}</h2><Row k={t('work.shelves')} v={`${num(l.shelf)} / ${num(l.shelfCap)}`} /><Row k={t('st.depot')} v={`${num(l.depot)} / ${num(l.depotCap)}`} /><Row k={t('sc.price')} v={money(p.price)} />
    <p>{full ? t('work.shelfFull') : t('work.needStock')}</p><Btn kind={full ? 'plain' : 'go'} onClick={() => { g.sheet(null); g.go({ tab: 'biz', biz: id, bizTab: 'stok' }); }}>{t('sc.toStock')}</Btn></>;
}
function DepotInfo({ id }: { id: string }) {
  const { g, b } = useBiz(id);
  return <><h2>{t('st.depot')}</h2>{b.stock.map((l) => <Row key={l.product} k={productName(b.sector, l.product)} v={`${num(l.depot)} / ${num(l.depotCap)}`} tone={l.depot < l.depotCap * 0.08 ? 'warn' : ''} />)}
    {b.orders.length > 0 && <><h3>{t('st.orders')}</h3>{b.orders.map((o) => <Row key={o.id} k={`${productName(b.sector, o.product)} · ${t('st.pcs', { n: num(o.qty) })}`} v={<Countdown end={o.arriveAt} />} />)}</>}
    <Btn onClick={() => { g.sheet(null); g.go({ tab: 'biz', biz: id, bizTab: 'stok' }); }}>{t('sc.toStock')}</Btn></>;
}
function StaffInfo({ id, role }: { id: string; role: Role }) {
  const { g, b } = useBiz(id), l = b.staff.filter((x) => x.role === role);
  return <><h2>{roleName(role, b.sector)}</h2><p>{t(`role.${role}.info`, { v: pct(0.1) })}</p>{l.map((x) => <Row key={x.stars} k={<Stars n={x.stars} />} v={t('hr.people', { n: x.count })} />)}<Btn onClick={() => { g.sheet(null); g.go({ tab: 'biz', biz: id, bizTab: 'kadro' }); }}>{t('sc.toStaff')}</Btn></>;
}
export function Graphics({ q, set }: { q: Quality | null; set: (q: Quality | null) => void }) {
  const g = useGame(), [v, setV] = useState(q);
  return <><h2>{t('sc.gfx')}</h2><p>{t('sc.gfxInfo')}</p><div className="lngs">{([null, 'low', 'mid', 'high'] as const).map((x) => <button type="button" key={x ?? 'a'} aria-pressed={v === x} onClick={() => { setV(x); set(x); }}><b>{t(`sc.q.${x ?? 'auto'}`)}</b><span>{t(`sc.q.${x ?? 'auto'}.info`)}</span></button>)}</div><Btn onClick={() => g.sheet(null)}>{t('c.ok')}</Btn></>;
}
