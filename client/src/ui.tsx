import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, Star, X } from 'lucide-react';
import { LOGOS, tierOf } from '@ps/game';
import { useGame, useTick, type Biz } from './ctx.tsx';
import { dur } from './fmt.ts';

/** Tek dosyalık deneme sürümünde görseller sayfaya gömülüdür. */
const EMBED = (globalThis as { __PS_ASSETS?: Record<string, string> }).__PS_ASSETS;
export const Img = ({ id, alt = '', size, className }: { id: string; alt?: string; size?: number; className?: string }) => (
  <img src={EMBED?.[id] ?? `./assets/${id}.webp`} alt={alt} width={size} height={size} className={className} draggable={false} />
);
const OWN: Record<string, string> = { firin: 'b09', kafe: 'b07', fastfood: 'b08' };
/** Paketteki yükseltme zinciri markete özeldir; diğer sektörler 4. kademeye kadar kendi binasını korur. */
export const bizArt = (sector: string, level: number) => { const k = tierOf(level); return k >= 4 || !OWN[sector] ? `b0${k + 1}` : OWN[sector]; };

export function Stars({ n, size = 14 }: { n: number; size?: number }) {
  return <span className="stars" role="img" aria-label={`5 üzerinden ${n.toFixed(1).replace('.', ',')} yıldız`}>
    {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} className={n >= i - 0.25 ? 'on' : ''} />)}
  </span>;
}
export const Bar = ({ v, tone = 'gold', label }: { v: number; tone?: string; label: string }) => (
  <div className={`bar ${tone}`} role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, v))})` }} /></div>
);
export function Btn({ children, onClick, kind = 'go', disabled, busy, why }: { children: ReactNode; onClick?: () => void; kind?: 'go' | 'gold' | 'plain' | 'bad'; disabled?: boolean; busy?: boolean; why?: string }) {
  return <><button type="button" className={`btn ${kind}`} disabled={disabled || busy} onClick={onClick}>{children}</button>{disabled && why ? <p className="why">{why}</p> : null}</>;
}
export const Row = ({ k, v, tone, sub }: { k: ReactNode; v: ReactNode; tone?: string; sub?: ReactNode }) => (
  <div className="row"><span>{k}{sub && <small>{sub}</small>}</span><b className={tone}>{v}</b></div>
);
export function Stepper({ v, set, min = 1, max, label }: { v: number; set: (n: number) => void; min?: number; max: number; label: string }) {
  return <div className="stepper" role="group" aria-label={label}>
    <button type="button" onClick={() => set(Math.max(min, v - 1))} disabled={v <= min} aria-label="Azalt">−</button><b>{v}</b>
    <button type="button" onClick={() => set(Math.min(max, v + 1))} disabled={v >= max} aria-label="Artır">+</button>
    {max > 5 && <button type="button" className="max" onClick={() => set(max)}>En çok</button>}
  </div>;
}
export function Page({ title, children, back }: { title: string; children: ReactNode; back?: boolean }) {
  const g = useGame();
  return <section className="page"><header className="ph">{back && <button type="button" className="ic" onClick={g.back} aria-label="Geri"><ChevronLeft /></button>}<h1>{title}</h1></header>{children}</section>;
}
export function Sheet({ children, close, label }: { children: ReactNode; close: () => void; label: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} aria-label={label} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}>
    <div className="sheet"><button type="button" className="ic x" onClick={close} aria-label="Kapat"><X /></button>{children}</div>
  </dialog>;
}
/** Harcama ve geri alınamaz işlemlerde ikinci adım. */
export function Confirm({ title, children, yes, act, body, done, kind = 'go', disabled, why }: { title: string; children?: ReactNode; yes: string; act: string; body: object; done?: string; kind?: 'go' | 'bad' | 'gold'; disabled?: boolean; why?: string }) {
  const g = useGame();
  return <><h2>{title}</h2>{children}
    <div className="acts"><Btn kind="plain" onClick={() => g.sheet(null)}>Vazgeç</Btn><Btn kind={kind} disabled={disabled} busy={!!g.busy} onClick={async () => { if (await g.act(act, body, done)) g.sheet(null); }}>{yes}</Btn></div>
    {disabled && why && <p className="why">{why}</p>}</>;
}
export function Countdown({ end }: { end: number }) { useTick(); const g = useGame(); return <>{dur(end - g.now())}</>; }
export function Timer({ start, end, label }: { start: number; end: number; label: string }) {
  useTick(); const g = useGame();
  return <div className="timer"><div><span>{label}</span><b>{dur(end - g.now())}</b></div><Bar label={label} v={(g.now() - start) / (end - start)} tone="blue" /></div>;
}
/** Kuyruk son bilinen değerden talep hızıyla tahmin edilir; satış yapmak için sunucu onayı gerekir. */
export const liveQueue = (b: Biz, now: number, serverNow: number) => {
  const h = (now - serverNow) / 3_600_000;
  return Math.max(0, Math.min(b.queueCap, b.queue + (b.demandRate - b.serveRate) * h));
};
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [v, set] = useState<T | null>(null), [bad, setBad] = useState(false);
  useEffect(() => { let on = true; setBad(false); fn().then((x) => on && set(x), () => on && setBad(true)); return () => { on = false; }; }, deps);
  return { v, bad };
}
/** Şirket logosu: kayıtta 0 tabanlı sıra, görselde l01–l20. */
export const Logo = ({ n, size = 44 }: { n: number; size?: number }) => {
  const i = n >= 0 && n < LOGOS.length ? n : 0;
  return <Img id={`l${String(i + 1).padStart(2, '0')}`} size={size} alt={`Şirket logosu: ${LOGOS[i]}`} className="logo" />;
};
