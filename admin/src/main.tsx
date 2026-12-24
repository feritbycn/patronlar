import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import qrcode from 'qrcode-generator';
import { Activity, ArrowLeftRight, BadgeCheck, Building2, ClipboardList, Gavel, Gift, Globe, Handshake, Languages, LayoutDashboard, LogOut, Megaphone, Menu, Moon, PanelLeft, Server, ShieldAlert, SlidersHorizontal, Sun, ToggleRight, Trophy, UserCog, Users } from 'lucide-react';
import '@fontsource-variable/archivo';
import './admin.css';
import { C, Modal, OpForm, call, setRules, type ApiError, type Me, type OpSpec } from './lib.tsx';
import * as P from './pages.tsx';
import * as W from './world.tsx';

const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* yok */ } } };
const NAV: [string, string, typeof Users, string, ('approvals' | 'appeals' | 'risks')?][] = [
  ['pano', 'Kontrol paneli', LayoutDashboard, 'dashboard.view'], ['oyuncular', 'Oyuncular', Users, 'player.view'], ['isletmeler', 'İşletmeler', Building2, 'business.view'], ['hareketler', 'Ekonomi hareketleri', ArrowLeftRight, 'player.view'], ['siralama', 'Sıralamalar', Trophy, 'ranking.view'],
  ['cezalar', 'Cezalar ve itirazlar', Gavel, 'sanction.edit', 'appeals'], ['risk', 'Risk merkezi', ShieldAlert, 'risk.view', 'risks'], ['onaylar', 'Onay bekleyenler', BadgeCheck, 'approval.decide', 'approvals'],
  ['ekonomi', 'Ekonomi', SlidersHorizontal, 'economy.view'], ['dunya', 'Ülkeler ve şehirler', Globe, 'geo.view'], ['diller', 'Dil yönetimi', Languages, 'lang.view'], ['sponsorlar', 'Sponsorlar', Handshake, 'sponsor.view'], ['kodlar', 'Ödül kodları', Gift, 'promo.view'], ['duyurular', 'Duyurular', Megaphone, 'notice.view'],
  ['gecmis', 'İşlem geçmişi', ClipboardList, 'audit.view'], ['yoneticiler', 'Yöneticiler', UserCog, 'admin.manage'], ['uygulama', 'Uygulama kontrolü', ToggleRight, 'system.view'], ['sunucu', 'Sunucu', Server, 'system.view'],
];

function Login({ done }: { done: () => void }) {
  const [u, setU] = useState(''), [p, setP] = useState(''), [code, setCode] = useState(''), [np, setNp] = useState(''), [np2, setNp2] = useState(''), [st, setSt] = useState<{ stage: string; secret?: string; uri?: string } | null>(null), [err, setErr] = useState(''), [busy, setB] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    if (st?.stage === 'setup' && np !== np2) return setErr('Yeni parolalar aynı değil.');
    setB(true);
    try { if (!st) setSt(await call('POST', '/login', { username: u, password: p })); else { await call('POST', '/second', { code: code.replace(/\s/g, ''), ...(st.stage === 'setup' ? { newPassword: np } : {}) }); done(); } }
    catch (x) { const a = x as ApiError; setErr(st && a.code === 'UNAUTHORIZED' ? 'Süre doldu. Baştan giriş yap.' : a.message); if (st && a.code === 'UNAUTHORIZED') { setSt(null); setP(''); } }
    setB(false);
  };
  const qr = st?.uri ? (() => { const q = qrcode(0, 'M'); q.addData(st.uri); q.make(); return q.createDataURL(5, 12); })() : '';
  return <main className="login"><form onSubmit={go}><img src="./assets/l01.webp" width="64" height="64" alt="" /><h1>Patronlar Savaşı Yönetim</h1>
    {!st ? <><label>Kullanıcı adı<input value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" required /></label><label>Parola<input type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" required /></label></>
      : <>{st.stage === 'setup' && <><p>Google Authenticator gibi bir doğrulama uygulamasıyla kodu tara, sonra kendi parolanı belirle.</p><img className="qr" src={qr} alt="Doğrulama uygulaması kurulum kodu" /><p className="note">Tarayamıyorsan bu anahtarı gir: <code>{st.secret}</code></p><label>Yeni parola (en az 12 karakter)<input type="password" value={np} onChange={(e) => setNp(e.target.value)} autoComplete="new-password" minLength={12} required /></label><label>Yeni parola, tekrar<input type="password" value={np2} onChange={(e) => setNp2(e.target.value)} autoComplete="new-password" required /></label></>}
        <label>Uygulamadaki 6 haneli kod<input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" maxLength={7} autoFocus={st.stage === 'totp'} required /></label></>}
    {err && <p className="err" role="alert">{err}</p>}<button className="btn pri" disabled={busy}>{st ? 'Doğrula' : 'Devam et'}</button></form></main>;
}

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined), [hash, setHash] = useState(location.hash.slice(1)), [modal, setModal] = useState<ReactNode | null>(null), [op, setOp] = useState<OpSpec | null>(null), [msg, setMsg] = useState<{ m: string; bad?: boolean; k: number } | null>(null), [tick, setTick] = useState(0);
  const [side, setSide] = useState(store.get('ps.side') !== '0'), [mob, setMob] = useState(false), [theme, setTheme] = useState(store.get('ps.theme') ?? 'dark'), [find, setFind] = useState('');
  const load = useCallback(() => call<Me & { rules: Record<string, string> }>('GET', '/me').then((m) => { setRules(m.rules); setMe(m); }, (e: ApiError) => { if (e.status) setMe(null); else setMsg({ m: e.message, bad: true, k: Date.now() }); }), []);
  useEffect(() => { load(); const h = () => { setHash(location.hash.slice(1)); window.scrollTo(0, 0); }, o = () => { setMe(null); setOp(null); setModal(null); }; addEventListener('hashchange', h); addEventListener('ps-logout', o); return () => { removeEventListener('hashchange', h); removeEventListener('ps-logout', o); }; }, [load]);
  useEffect(() => { if (tick && me) load(); }, [tick]);
  useEffect(() => { document.documentElement.dataset.theme = theme; store.set('ps.theme', theme); }, [theme]);
  useEffect(() => { if (!msg) return; const i = setTimeout(() => setMsg(null), 5000); return () => clearTimeout(i); }, [msg]);
  if (me === undefined) return <main className="login"><p>{msg?.m ?? 'Yükleniyor…'}</p></main>;
  if (me === null) return <Login done={load} />;
  const can = (p: string) => me.perms.includes(p), go = (h: string) => { location.hash = h; setMob(false); };
  const nav = NAV.filter((n) => can(n[3])), [a, b = ''] = (hash || nav[0]?.[0] || '').split('/').map(decodeURIComponent);
  const okPage = a === 'oyuncu' ? can('player.view') : nav.some((n) => n[0] === a);
  const page = !okPage ? <p className="empty">Bu sayfa yok veya yetkin yetmiyor.</p> : a === 'pano' ? <P.Dashboard /> : a === 'oyuncular' ? <P.Players key={b} f={b === 'ara' ? '' : b} /> : a === 'oyuncu' ? <P.Player key={b} id={b} /> : a === 'isletmeler' ? <P.Businesses key={b} f={b} /> : a === 'hareketler' ? <P.Ledger /> : a === 'siralama' ? <P.Rankings /> : a === 'cezalar' ? <P.Sanctions /> : a === 'risk' ? <P.Risks /> : a === 'onaylar' ? <P.Approvals /> : a === 'ekonomi' ? <P.Economy /> : a === 'dunya' ? <W.World /> : a === 'diller' ? <W.Languages /> : a === 'sponsorlar' ? <W.Sponsors /> : a === 'kodlar' ? <P.Promos /> : a === 'duyurular' ? <P.Notices /> : a === 'gecmis' ? <P.Audit /> : a === 'yoneticiler' ? <P.Admins /> : a === 'uygulama' ? <P.AppControl /> : <P.System />;
  return <C.Provider value={{ me, go, can, open: setOp, show: setModal, tick, bump: () => setTick((x) => x + 1), toast: (m, bad) => setMsg({ m, bad, k: Date.now() }) }}>
    <div className={`app ${side ? '' : 'mini'} ${mob ? 'mob' : ''}`}><aside className="no-print"><div className="brand"><img src="./assets/l01.webp" width="34" height="34" alt="" /><b>Yönetim</b></div><nav aria-label="Ana menü">{nav.map(([k, n, I, , bd]) => <button type="button" key={k} title={n} aria-current={a === k || (a === 'oyuncu' && k === 'oyuncular') ? 'page' : undefined} onClick={() => go(k)}><I size={19} /><span>{n}</span>{bd && me.badges[bd] > 0 && <em>{me.badges[bd]}</em>}</button>)}</nav></aside>{mob && <button type="button" className="veil" aria-label="Menüyü kapat" onClick={() => setMob(false)} />}
      <div className="main"><header className="topb no-print"><button type="button" className="ic only-m" aria-label="Menü" onClick={() => setMob(true)}><Menu size={20} /></button><button type="button" className="ic only-d" aria-label={side ? 'Menüyü küçült' : 'Menüyü aç'} onClick={() => { setSide(!side); store.set('ps.side', side ? '0' : '1'); }}><PanelLeft size={20} /></button>
          {me.env === 'test' && <span className="tag warn">Test ortamı</span>}
          {can('player.view') && <form className="find" onSubmit={async (e) => { e.preventDefault(); if (!find.trim()) return; try { const r = await call('GET', `/list/players?size=8&q=${encodeURIComponent(find)}`); if (r.rows.length === 1) go('oyuncu/' + r.rows[0].id); else setModal(<><h2>{r.total ? `${r.total} oyuncu bulundu` : 'Oyuncu bulunamadı'}</h2><div className="found">{r.rows.map((x: any) => <button type="button" key={x.id} className="btn" onClick={() => { setModal(null); go('oyuncu/' + x.id); }}>{x.company}, @{x.username}</button>)}</div></>); setFind(''); } catch (x) { setMsg({ m: (x as Error).message, bad: true, k: Date.now() }); } }}><input aria-label="Oyuncu bul" placeholder="Oyuncu bul" value={find} onChange={(e) => setFind(e.target.value)} /></form>}
          <span className="sp" /><span className="meb"><b>{me.name}</b><small>{me.roleName}</small></span><button type="button" className="ic" aria-label={theme === 'dark' ? 'Açık tema' : 'Koyu tema'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button><button type="button" className="ic" aria-label="Çıkış yap" onClick={async () => { await call('POST', '/logout').catch(() => {}); setMe(null); }}><LogOut size={19} /></button></header>
        <main>{page}</main></div></div>
    {modal && <Modal wide={['dunya', 'sponsorlar'].includes(a)} close={() => setModal(null)}>{modal}</Modal>}{op && <Modal close={() => setOp(null)}><OpForm s={op} close={() => setOp(null)} /></Modal>}
    {msg && <button type="button" key={msg.k} className={`toast ${msg.bad ? 'b' : ''}`} role={msg.bad ? 'alert' : 'status'} popover="manual" ref={(e) => e?.showPopover?.()} onClick={() => setMsg(null)}><Activity size={16} aria-hidden="true" /> {msg.m}</button>}
  </C.Provider>;
}
createRoot(document.getElementById('root')!).render(<App />);
