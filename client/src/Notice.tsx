import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bell as BellIcon } from 'lucide-react';
import type { GameError } from '@ps/game';
import { APP_VERSION, api, type Inbox } from './api.ts';
import { useGame } from './ctx.tsx';
import { errText, money, num } from './fmt.ts';
import { Btn, Img, Row } from './ui.tsx';

const full = (ms: number) => new Date(ms).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' });
const TYPE: Record<string, string> = { uyari: 'Uyarı', hesap: 'Hesap yasağı', gelistirme: 'Geliştirme kısıtı', odul: 'Ödül kısıtı', siralama: 'Sıralama yasağı' };

export interface Block { code: string; data: { id?: string; reason?: string; endsAt?: number | null; appeal?: { status: string; reply: string | null } | null; message?: string; until?: number | null; version?: string } }
/** Oyuna girişi durduran durumlar: bakım, zorunlu güncelleme, hesap yasağı. */
export function Blocked({ b, retry, out }: { b: Block; retry: () => void; out: () => void }) {
  const { code, data: d } = b, [text, setText] = useState(''), [err, setErr] = useState(''), [sent, setSent] = useState(false);
  useEffect(() => { if (code !== 'MAINTENANCE') return; const i = setInterval(() => { if (!document.hidden) retry(); }, 30_000); return () => clearInterval(i); }, [code, retry]);
  if (code === 'MAINTENANCE') return <main className="start slim"><Img id="i20" size={96} /><h1>Bakımdayız</h1><p>{d.message}</p>{d.until && <p className="lead">Tahmini bitiş: {full(d.until)}</p>}<p className="lead">İlerlemen korunuyor.</p><Btn onClick={retry}>Yeniden dene</Btn></main>;
  if (code === 'UPDATE_REQUIRED') return <main className="start slim"><h1>Güncelleme gerekli</h1><p>Oynamaya devam etmek için uygulamanın yeni sürümünü ({d.version}) kur. Sendeki sürüm {APP_VERSION}.</p><p className="lead">Tarayıcıda oynuyorsan sayfayı yenile.</p><Btn onClick={() => location.reload()}>Yenile</Btn></main>;
  const send = async (e: FormEvent) => { e.preventDefault(); setErr(''); if (text.trim().length < 10) return setErr('İtirazını en az 10 karakterle açıkla.'); try { await api.appeal(d.id!, text.trim()); setSent(true); } catch (x) { setErr(errText(x as GameError)); } };
  return <main className="start slim"><h1>Hesabın kısıtlandı</h1><div className="card"><Row k="Neden" v={d.reason} /><Row k="Bitiş" v={d.endsAt ? full(d.endsAt) : 'Süresiz'} /></div>
    {sent || d.appeal ? <div className="card"><p><b>{d.appeal?.status === 'red' ? 'İtirazın reddedildi' : 'İtirazın alındı'}</b><small>{d.appeal?.reply ?? 'Bir yönetici inceleyecek. Sonuç bu ekranda görünür.'}</small></p></div>
      : <form onSubmit={send}><label htmlFor="ap">İtirazın varsa yaz</label><textarea id="ap" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />{err && <p className="err" role="alert">{err}</p>}<button className="btn go">İtiraz gönder</button></form>}
    <Btn kind="plain" onClick={retry}>Durumu yenile</Btn><Btn kind="plain" onClick={out}>Çıkış yap</Btn></main>;
}
export function Bell() {
  const g = useGame(), [v, setV] = useState<Inbox | null>(null);
  const load = useCallback(() => { api.inbox().then(setV, () => {}); }, []);
  useEffect(() => { load(); const i = setInterval(() => { if (!document.hidden) load(); }, 60_000); return () => clearInterval(i); }, [load]);
  const n = v?.items.filter((x) => !x.read).length ?? 0;
  const open = () => { g.sheet(<Messages v={v ?? { items: [], sanctions: [] }} />); if (n) api.readInbox().then(load, () => {}); };
  return <button type="button" className="ic bell" onClick={open} aria-label={n ? `Mesajlar, ${n} okunmamış` : 'Mesajlar'}><BellIcon />{n > 0 && <i>{n}</i>}</button>;
}
const Messages = ({ v }: { v: Inbox }) => <><h2>Mesajlar</h2>{!v.items.length && !v.sanctions.length && <p>Henüz mesajın yok.</p>}
  {v.sanctions.filter((s) => !s.revoked).map((s) => <article className="msg" key={s.id}><b className="warn">{TYPE[s.type] ?? s.type}</b><span>{s.reason}</span><small>{full(s.at)}{s.endsAt ? `, bitiş ${full(s.endsAt)}` : ''}</small></article>)}
  {v.items.map((m) => <article className="msg" key={m.id}><b>{m.title}</b><span>{m.body}</span><small>{full(m.at)}</small></article>)}</>;
export function PromoForm() {
  const g = useGame(), [code, setCode] = useState(''), [err, setErr] = useState(''), [busy, setB] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setB(true);
    try { const r = await api.promo(code), w = r.reward; g.accept(r.state); g.sheet(<><h2>Ödül hesabında</h2>{w.usd > 0 && <Row k="Dolar" v={money(w.usd)} tone="good" />}{w.gold > 0 && <Row k="Altın" v={num(w.gold)} tone="good" />}{w.gem > 0 && <Row k="Elmas" v={num(w.gem)} tone="good" />}{w.exp > 0 && <Row k="Deneyim" v={num(w.exp)} tone="good" />}<Btn onClick={() => g.sheet(null)}>Tamam</Btn></>); }
    catch (x) { setErr(errText(x as GameError)); setB(false); }
  };
  return <form onSubmit={go}><h2>Ödül kodu</h2><label htmlFor="pc">Kod</label><input id="pc" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" autoComplete="off" maxLength={40} required />{err && <p className="err" role="alert">{err}</p>}<button className="btn go" disabled={busy}>Kullan</button></form>;
}
