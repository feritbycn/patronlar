import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { FEATURES, titleOf, type GameError, type GameState } from '@ps/game';
import { APP_VERSION, api, local } from './api.ts';
import { Blocked, Bell, type Block } from './Notice.tsx';
import { GameCtx, useGame, type Ctx, type Route, type Tab } from './ctx.tsx';
import { dur, errText, money, num, short } from './fmt.ts';
import { Btn, Img, Logo, Row, Sheet } from './ui.tsx';
import { Company, Login, NewBusiness } from './Start.tsx';
import { Businesses, Home, LockedPage } from './Home.tsx';
import { BusinessPage } from './Business.tsx';
import { Ledger, Profile } from './Profile.tsx';

type Phase = 'load' | 'login' | 'company' | 'play' | 'offline' | 'block';
const TABS: [Tab, string, string][] = [['home', 'Ana sayfa', 'i01'], ['biz', 'İşletmeler', 'i02'], ['trade', 'Pazar', 'i06'], ['clan', 'Klan', 'i11'], ['profile', 'Profil', 'i13']];

const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function App() {
  const [phase, setPhase] = useState<Phase>('load');
  const [s, setS] = useState<GameState | null>(null);
  const [busy, setBusy] = useState<string | null>(null), busyRef = useRef(false);
  const [stack, setStack] = useState<Route[]>([{ tab: 'home' }]);
  const [sheet, setSheet] = useState<ReactNode | null>(null);
  const [toastMsg, setToast] = useState<{ m: string; bad?: boolean; k: number } | null>(null);
  const [net, setNet] = useState(true), [block, setBlock] = useState<Block | null>(null);
  const skew = useRef(0), level = useRef(0), seq = useRef(0);
  const now = useCallback(() => Date.now() + skew.current, []);
  const toast = useCallback((m: string, bad?: boolean) => setToast({ m, bad, k: Date.now() }), []);

  const accept = useCallback((n: GameState) => {
    skew.current = n.serverNow - Date.now();
    const key = 'ps.last.' + n.player.id;
    if (level.current === 0) {
      const old = JSON.parse(local.get(key) ?? 'null') as { at: number; sales: number } | null;
      if (old && n.serverNow - old.at > 15 * 60_000 && n.player.salesTotal > old.sales) setSheet(<Welcome ms={n.serverNow - old.at} sales={n.player.salesTotal - old.sales} />);
    } else if (n.player.level > level.current) setSheet(<LevelUp from={level.current} to={n.player.level} />);
    level.current = n.player.level;
    local.set(key, JSON.stringify({ at: n.serverNow, sales: n.player.salesTotal }));
    setS(n); setNet(true);
  }, []);
  const fail = useCallback((e: GameError, quiet?: boolean) => {
    if (e.code === 'UNAUTHORIZED') { level.current = 0; setS(null); setPhase('login'); }
    else if (['MAINTENANCE', 'BANNED', 'UPDATE_REQUIRED'].includes(e.code)) { setSheet(null); setBlock({ code: e.code, data: (e.data ?? {}) as Block['data'] }); setPhase('block'); }
    else if (e.code === 'NO_COMPANY') setPhase('company');
    else if (e.code === 'NETWORK' && quiet) { setNet(false); setPhase((p) => (p === 'load' ? 'offline' : p)); }
    else toast(errText(e), true);
  }, [toast]);
  const refresh = useCallback(async () => {
    const my = seq.current;
    try { const n = await api.state(); if (my === seq.current) accept(n); setPhase('play'); } catch (e) { fail(e as GameError, true); }
  }, [accept, fail]);

  useEffect(() => { if (api.hasSession()) refresh(); else setPhase('login'); }, [refresh]);
  useEffect(() => { if (phase === 'play' && newer(api.latest, APP_VERSION)) toast(`Yeni sürüm var: ${api.latest}. Güncellemen önerilir.`); }, [phase, toast]);
  // Uygulama öndeyken 10 saniyede bir, iş bitince hemen eşitle.
  useEffect(() => {
    if (phase !== 'play') return;
    const i = setInterval(() => { if (!document.hidden && !busyRef.current) refresh(); }, 10_000);
    const vis = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', vis); };
  }, [phase, refresh]);
  useEffect(() => { if (!s?.job) return; const i = setTimeout(refresh, Math.max(0, s.job.endAt - now()) + 60); return () => clearTimeout(i); }, [s?.job?.id, refresh, now]);
  useEffect(() => { if (!toastMsg) return; const i = setTimeout(() => setToast(null), 4500); return () => clearTimeout(i); }, [toastMsg]);

  const act: Ctx['act'] = async (name, body = {}, ok) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(name); seq.current++;
    try { accept((await api.action(name, body)).state); if (ok) toast(ok); return true; } catch (e) { fail(e as GameError); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const route = stack[stack.length - 1];
  const go = (r: Route) => { setStack((x) => { const c = x[x.length - 1]; const same = c.biz && c.biz === r.biz; return !r.biz && !r.page ? [r] : same ? [...x.slice(0, -1), r] : [...x, r]; }); if (!(route.biz && route.biz === r.biz)) window.scrollTo(0, 0); };
  const back = () => setStack((x) => (x.length > 1 ? x.slice(0, -1) : [{ tab: x[0].biz || x[0].page ? x[0].tab : 'home' }]));
  const backRef = useRef(() => {}); backRef.current = () => { if (sheet) setSheet(null); else back(); };
  useEffect(() => {
    // Android geri tuşu; web'de eklenti yoktur.
    if (!('Capacitor' in window)) return;
    let off = () => {};
    import('@capacitor/app').then(async ({ App: A }) => { const h = await A.addListener('backButton', () => backRef.current()); off = () => h.remove(); }).catch(() => {});
    return () => off();
  }, []);
  const signOut = () => setSheet(<><h2>{api.demo ? 'Deneme sıfırlansın mı?' : 'Çıkış yapılsın mı?'}</h2><p>{api.demo ? 'Bu cihazdaki tüm ilerleme silinir.' : 'İlerlemen sunucuda kalır.'}</p><div className="acts"><Btn kind="plain" onClick={() => setSheet(null)}>Vazgeç</Btn><Btn kind="bad" onClick={async () => { await api.logout(); level.current = 0; seq.current++; setSheet(null); setS(null); setStack([{ tab: 'home' }]); setPhase('login'); }}>{api.demo ? 'Sıfırla' : 'Çıkış yap'}</Btn></div></>);

  if (phase === 'load') return <main className="start slim"><p>Yükleniyor…</p></main>;
  if (phase === 'block' && block) return <Blocked b={block} retry={refresh} out={async () => { await api.logout(); level.current = 0; setS(null); setPhase('login'); }} />;
  if (phase === 'offline') return <main className="start slim"><h1>Bağlantı yok</h1><p>Sunucuya ulaşılamıyor. İşletmelerin sunucuda çalışmaya devam ediyor.</p><Btn onClick={refresh}>Yeniden dene</Btn></main>;
  if (phase === 'login') return api.demo ? <Company done={(n) => { accept(n); setPhase('play'); }} /> : <Login done={refresh} />;
  if (phase === 'company' || !s) return <Company done={(n) => { accept(n); setPhase('play'); }} />;

  const ctx: Ctx = { s, busy, now, act, route, go, back, sheet: setSheet, toast, signOut, accept };
  const b = route.biz ? s.businesses.find((x) => x.id === route.biz) : undefined;
  const first = !s.businesses.length;
  const page = first ? <NewBusiness first /> : route.page === 'new' ? <NewBusiness /> : route.page === 'ledger' ? <Ledger /> : b ? <BusinessPage b={b} tab={route.bizTab ?? 'is'} />
    : route.tab === 'home' ? <Home /> : route.tab === 'biz' ? <Businesses /> : route.tab === 'trade' ? <LockedPage id="trade" title="Pazar" /> : route.tab === 'clan' ? <LockedPage id="clan" title="Klan" /> : <Profile />;
  return <GameCtx.Provider value={ctx}>
    {!first && <TopBar />}{!net && <p className="offline" role="status">Bağlantı koptu, yeniden deneniyor.</p>}
    {page}
    {!first && <nav className="nav" aria-label="Ana menü">{TABS.map(([k, n, i]) => <button type="button" key={k} aria-current={route.tab === k ? 'page' : undefined} onClick={() => { go({ tab: k }); window.scrollTo(0, 0); }}><Img id={i} size={34} /><span>{n}</span></button>)}</nav>}
    {sheet && <Sheet label="Ayrıntı" close={() => setSheet(null)}>{sheet}</Sheet>}
    {toastMsg && <button type="button" key={toastMsg.k} className={`toast ${toastMsg.bad ? 'bad' : ''}`} role={toastMsg.bad ? 'alert' : 'status'} popover="manual" ref={(e) => e?.showPopover?.()} onClick={() => setToast(null)}>{toastMsg.m}</button>}
  </GameCtx.Provider>;
}
function TopBar() {
  const g = useGame(), { player: p, balances: b } = g.s;
  const coin = (id: string, name: string, v: string, info: ReactNode) => <button type="button" onClick={() => g.sheet(<><h2>{name}</h2>{info}</>)} aria-label={`${name}: ${v}`}><Img id={id} size={26} /><b>{v}</b></button>;
  return <header className="top"><div className="mer"><button type="button" className="me" onClick={() => g.go({ tab: 'profile' })}><Logo n={p.logo} size={48} /><span><b>{p.company}</b><small>Seviye {p.level}, {titleOf(p.level)[1]}</small><i className="lvl"><i style={{ transform: `scaleX(${p.expInto / p.expNeed})` }} /></i></span></button>{!api.demo && <Bell />}</div>
    <div className="coins">{coin('r01', 'Kasa', short(b.usd), <><Row k="Tam tutar" v={money(b.usd)} /><p>Kasandaki para serbesttir. İşletme rezervleri ayrı tutulur ve burada görünmez.</p><Btn kind="plain" onClick={() => { g.sheet(null); g.go({ tab: 'profile', page: 'ledger' }); }}>Para hareketleri</Btn></>)}
      {coin('r02', 'Altın', num(b.gold), <p>Hızlandırıcılar için kişisel para. Günlük ödüller ve market sonraki sürümde eklenecek.</p>)}{coin('r03', 'Elmas', num(b.gem), <p>Kozmetik içerik parası. Sonraki sürümde kullanılacak.</p>)}</div></header>;
}
function LevelUp({ from, to }: { from: number; to: number }) {
  const [, title, badge] = titleOf(to); const g = useGame(); const open = FEATURES.filter((f) => f.level > from && f.level <= to && f.ready);
  return <div className="lvlup"><Img id={`r${badge}`} size={150} /><h2>Seviye {to}</h2><p>{title}</p>{open.map((f) => <Row key={f.id} k={f.name} v="Açıldı" sub={f.info} tone="good" />)}<Btn kind="gold" onClick={() => g.sheet(null)}>Tamam</Btn></div>;
}
function Welcome({ ms, sales }: { ms: number; sales: number }) {
  const g = useGame();
  return <><h2>Sen yokken</h2><Row k="Geçen süre" v={dur(ms)} /><Row k="Ciro" v={money(sales)} /><Row k="Normal net kâr (%20)" v={money(Math.floor(sales / 5))} tone="good" /><Btn onClick={() => g.sheet(null)}>Tamam</Btn></>;
}
createRoot(document.getElementById('root')!).render(<App />);
