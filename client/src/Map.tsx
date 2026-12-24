import type * as React from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/** Etkileşimli vektör harita. Oyun ve yönetim paneli aynı bileşeni kullanır; metinler dışarıdan gelir. */
export interface MapShape { w: number; h: number; regions: { id: string; d: string; x: number; y: number; b: [number, number, number, number] }[] }
export interface Mark { id: string; region: string; x: number; y: number; name: string; big?: boolean; dim?: boolean; img?: string; count?: number }
export interface MapProps {
  shape: MapShape; marks: Mark[];
  /** Bölge = şehir ise (ör. Türkiye) bölgenin kendisine dokunulur. */ whole: boolean;
  region?: string | null; mark?: string | null;
  onRegion: (id: string) => void; onMark: (id: string) => void; onPoint?: (x: number, y: number) => void;
  label: string; text: { in: string; out: string; center: string }; children?: ReactNode;
}
const MAX = 26, still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function MapView({ shape, marks, whole, region, mark, onRegion, onMark, onPoint, label, text, children }: MapProps) {
  const box = useRef<HTMLDivElement>(null), g = useRef<SVGGElement>(null), svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 }), [shown, setShown] = useState<Set<string>>(new Set());
  const v = useRef({ k: 1, x: 0, y: 0 }), raf = useRef(0), settle = useRef(0), ptr = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(false);
  const fit = size.w ? Math.min((size.w - 16) / shape.w, (size.h - 16) / shape.h) : 1;
  const S = useRef({ size, fit, marks, mark }); S.current = { size, fit, marks, mark };

  const paint = useCallback(() => {
    const { fit } = S.current, { k, x, y } = v.current, s = fit * k;
    g.current?.setAttribute('transform', `translate(${x} ${y}) scale(${s})`);
    svg.current?.style.setProperty('--ik', String(1 / s));
    clearTimeout(settle.current); settle.current = window.setTimeout(names, 110);
  }, []);
  /** Üst üste binen adları gizler; yaklaştıkça açılır. */
  const names = useCallback(() => {
    const { size, fit, marks, mark } = S.current, { k, x, y } = v.current, s = fit * k, taken: number[][] = [], out = new Set<string>();
    const list = [...marks].sort((a, b) => Number(b.id === mark) - Number(a.id === mark) || Number(!!b.img) - Number(!!a.img) || Number(!!b.big) - Number(!!a.big));
    for (const m of list) {
      const cx = m.x * s + x, cy = m.y * s + y, w = m.name.length * 6.6 + 10, r = [cx - w / 2, cy - 8, cx + w / 2, cy + 24];
      if (cx < 0 || cy < 0 || cx > size.w || cy > size.h) continue;
      if (taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) continue;
      taken.push(r); out.add(m.id);
    }
    setShown((o) => (o.size === out.size && [...out].every((i) => o.has(i)) ? o : out));
  }, []);
  const clamp = () => { const { size, fit } = S.current, c = v.current; c.k = Math.max(1, Math.min(MAX, c.k)); const w = shape.w * fit * c.k, h = shape.h * fit * c.k; const lim = (p: number, s: number, m: number) => (m <= s ? (s - m) / 2 : Math.min(s / 2, Math.max(s / 2 - m, p))); c.x = lim(c.x, size.w, w); c.y = lim(c.y, size.h, h); };
  const zoom = (f: number, px: number, py: number) => { const c = v.current, k = Math.max(1, Math.min(MAX, c.k * f)), r = k / c.k; c.x = px - (px - c.x) * r; c.y = py - (py - c.y) * r; c.k = k; clamp(); paint(); };
  const fly = (to: { k: number; x: number; y: number }) => {
    cancelAnimationFrame(raf.current); const a = { ...v.current }, t0 = performance.now(), ms = still() ? 0 : 380;
    const step = (t: number) => { const p = ms ? Math.min(1, (t - t0) / ms) : 1, e = 1 - (1 - p) ** 3; v.current = { k: a.k + (to.k - a.k) * e, x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e }; if (p === 1) clamp(); paint(); if (p < 1) raf.current = requestAnimationFrame(step); };
    raf.current = requestAnimationFrame(step);
  };
  const centerOn = (x: number, y: number, k: number) => { const { size, fit } = S.current; k = Math.max(1, Math.min(MAX, k)); fly({ k, x: size.w / 2 - x * fit * k, y: size.h / 2 - y * fit * k }); };
  const home = () => { const { size, fit } = S.current; fly({ k: 1, x: (size.w - shape.w * fit) / 2, y: (size.h - shape.h * fit) / 2 }); };

  useEffect(() => { const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height })); o.observe(box.current!); return () => { o.disconnect(); cancelAnimationFrame(raf.current); clearTimeout(settle.current); }; }, []);
  useLayoutEffect(() => { if (size.w) { if (v.current.k === 1) { v.current = { k: 1, x: (size.w - shape.w * fit) / 2, y: (size.h - shape.h * fit) / 2 }; } clamp(); paint(); } }, [size, shape, fit]);
  useEffect(names, [marks, mark, names]);
  // Seçim değişince (dokunma, liste veya arama) seçilen yere yaklaş.
  useEffect(() => {
    if (!size.w) return;
    const r = shape.regions.find((x) => x.id === region), m = marks.find((x) => x.id === mark);
    if (r) { const rw = (r.b[2] - r.b[0]) * fit, rh = (r.b[3] - r.b[1]) * fit, k = Math.min((size.w * 0.7) / rw, (size.h * 0.7) / rh, whole ? 4 : 12), at = m && !whole && k < 2 ? m : { x: (r.b[0] + r.b[2]) / 2, y: (r.b[1] + r.b[3]) / 2 }; centerOn(at.x, at.y, whole ? Math.max(k * 0.6, Math.min(v.current.k, 6)) : Math.max(k, 1)); }
    else if (m) centerOn(m.x, m.y, Math.max(v.current.k, 4));
  }, [region, mark, shape, size]); // kart açılınca harita küçülür: seçilen yer yeniden ortalanır
  useEffect(() => { const el = svg.current!; const f = (e: WheelEvent) => { e.preventDefault(); const b = el.getBoundingClientRect(); cancelAnimationFrame(raf.current); zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - b.left, e.clientY - b.top); }; el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f); });

  const start = useRef({ x: 0, y: 0 });
  const down = (e: React.PointerEvent) => { cancelAnimationFrame(raf.current); if (!ptr.current.size) moved.current = false; else moved.current = true; ptr.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); start.current = { x: e.clientX, y: e.clientY }; svg.current!.setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    const p = ptr.current.get(e.pointerId); if (!p) return;
    const b = svg.current!.getBoundingClientRect(), other = [...ptr.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) { const d0 = Math.hypot(p.x - other.x, p.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y); v.current.x += (e.clientX - p.x) / 2; v.current.y += (e.clientY - p.y) / 2; if (d0 > 5) zoom(d1 / d0, (e.clientX + other.x) / 2 - b.left, (e.clientY + other.y) / 2 - b.top); }
    else { if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 7) moved.current = true; if (moved.current) { v.current.x += e.clientX - p.x; v.current.y += e.clientY - p.y; clamp(); paint(); } else return; }
    ptr.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: React.PointerEvent) => { const had = ptr.current.delete(e.pointerId); if (had && !ptr.current.size && !moved.current && e.type === 'pointerup') tap(e.clientX, e.clientY); };
  const tap = (cx: number, cy: number) => {
    const b = svg.current!.getBoundingClientRect(), { k, x, y } = v.current, s = fit * k, px = cx - b.left, py = cy - b.top;
    if (onPoint) return onPoint(Math.round(((px - x) / s) * 10) / 10, Math.round(((py - y) / s) * 10) / 10);
    const under = document.elementsFromPoint(cx, cy).map((n) => (n as SVGElement).dataset?.r).find(Boolean);
    const near = marks.map((m) => ({ m, d: Math.hypot(m.x * s + x - px, m.y * s + y - py) })).sort((a, c) => a.d - c.d)[0];
    if (whole) {
      // Küçük bölgeye parmak denk gelmese de merkezine en yakın olan seçilir.
      const small = shape.regions.map((r) => ({ r, d: Math.hypot(r.x * s + x - px, r.y * s + y - py), m: Math.min(r.b[2] - r.b[0], r.b[3] - r.b[1]) * s })).filter((z) => z.d < 20 && z.m < 30).sort((a, c) => a.d - c.d)[0];
      const id = small?.r.id ?? under ?? (near && near.d < 30 ? near.m.region : undefined); if (id) onRegion(id);
    } else if (near && near.d < 22) onMark(near.m.id); else if (under) onRegion(under); else if (near && near.d < 40) onMark(near.m.id);
  };
  const has = useMemo(() => new Set(marks.map((m) => m.region)), [marks]), dim = useMemo(() => new Set(marks.filter((m) => m.dim).map((m) => m.region)), [marks]);
  return <div className="map" ref={box} dir="ltr">
    <svg ref={svg} role="img" aria-label={label} width={size.w || '100%'} height={size.h || '100%'} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <g ref={g}>
        {shape.regions.map((r) => <path key={r.id} d={r.d} data-r={r.id} className={`${has.has(r.id) ? '' : 'none'} ${whole && dim.has(r.id) ? 'dim' : ''} ${region === r.id ? 'on' : ''}`} />)}
        {shape.regions.filter((r) => r.id === region).map((r) => <path key={'s' + r.id} d={r.d} data-r={r.id} className="sel" />)}
        {marks.map((m) => { const on = m.id === mark; return <g key={m.id} transform={`translate(${m.x} ${m.y})`} className={`mk ${on ? 'on' : ''} ${m.dim ? 'dim' : ''}`}><g>
          {m.img ? <><rect x="-17" y="-17" width="34" height="34" rx="9" /><image href={m.img} x="-14" y="-14" width="28" height="28" />{!!m.count && m.count > 1 && <><circle cx="16" cy="-15" r="9" className="cnt" /><text x="16" y="-11" className="cn">{m.count}</text></>}</> : (!whole || on) && <circle r={on ? 7 : m.big ? 5 : 4} />}</g></g>; })}
        {marks.filter((m) => shown.has(m.id) || m.id === mark).map((m) => <g key={'t' + m.id} transform={`translate(${m.x} ${m.y})`} className={`mk ${m.id === mark ? 'on' : ''} ${m.dim ? 'dim' : ''}`}><g><text y={m.img ? 31 : whole && m.id !== mark ? 4 : 19}>{m.name}</text></g></g>)}
      </g>
    </svg>
    <div className="mapb"><button type="button" onClick={() => zoom(1.7, size.w / 2, size.h / 2)} aria-label={text.in}>+</button><button type="button" onClick={() => zoom(1 / 1.7, size.w / 2, size.h / 2)} aria-label={text.out}>−</button><button type="button" onClick={home} aria-label={text.center}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="6" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /></svg></button></div>{children}
  </div>;
}
