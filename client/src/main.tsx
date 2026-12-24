import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { FEATURES, titleOf, type Away, type GameError, type GameState } from '@ps/game';
import { startLang, t, useLang } from './i18n.ts';
import { CityPage, MapPage } from './Places.tsx';
import { APP_VERSION, api } from './api.ts';
import { Blocked, Bell, type Block } from './Notice.tsx';
import { GameCtx, tellGains, useGame, useHeld, type Ctx, type Route, type Tab } from './ctx.tsx';
import { dur, errText, featInfo, featName, join, money, num, productName, short, titleName } from './fmt.ts';
import { Btn, Img, Logo, Row, Sheet } from './ui.tsx';
import { Company, Login, NewBusiness } from './Start.tsx';
import { Businesses, Home, LockedPage } from './Home.tsx';
import { BusinessPage } from './Business.tsx';
import { Ledger, Profile } from './Profile.tsx';

type Phase = 'load' | 'login' | 'company' | 'play' | 'offline' | 'block';
const TABS: [Tab, string, string][] = [['home', 'nav.home', 'i01'], ['biz', 'nav.biz', 'i02'], ['trade', 'nav.trade', 'i06'], ['clan', 'nav.clan', 'i11'], ['profile', 'nav.profile', 'i13']];

const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function App() {
  useLang();
  const [phase, setPhase] = useState<Phase>('load');
  const [s, setS] = useState<GameState | null>(null);
  const [busy, setBusy] = useState<string | null>(null), busyRef = useRef(false);
  const [stack, setStack] = useState<Route[]>([{ tab: 'home' }]);
  const [sheet, setSheet] = useState<ReactNode | null>(null);
  const [toastMsg, setToast] = useState<{ m: string; bad?: boolean; k: number } | null>(null);
  const [net, setNet] = useState(true), [block, setBlock] = useState<Block | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve()), waiting = useRef(0);
  const skew = useRef(0), level = useRef(0), seq = useRef(0);
  const now = useCallback(() => Date.now() + skew.current, []);
  const toast = useCallback((m: string, bad?: boolean) => setToast({ m, bad, k: Date.now() }), []);

  const accept = useCallback((n: GameState) => {
    skew.current = n.serverNow - Date.now();
    tellGains(n.gains);
    if (n.away && (n.away.customers || n.away.delivered || n.away.upgraded || n.away.lost)) setSheet(<Welcome a={n.away} />);
    else if (level.current && n.player.level > level.current) setSheet(<LevelUp from={level.current} to={n.player.level} />);
    level.current = n.player.level;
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
    try { const n = await api.state(); if (my === seq.current) accept(n); else tellGains(n.gains); setPhase('play'); } catch (e) { fail(e as GameError, true); }
  }, [accept, fail]);

  useEffect(() => { void api.loadGeo().catch(() => {}); if (api.hasSession()) refresh(); else setPhase('login'); }, [refresh]);
  useEffect(() => { if (phase === 'play' && newer(api.latest, APP_VERSION)) toast(t('app.newVersion', { v: api.latest })); }, [phase, toast]);
  // Uygulama öndeyken 10 saniyede bir, iş bitince hemen eşitle.
  useEffect(() => {
    if (phase !== 'play') return;
    const i = setInterval(() => { if (!document.hidden && !busyRef.current) refresh(); }, 10_000);
    const vis = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', vis); };
  }, [phase, refresh]);
  // El işi bitince kazancı hemen al; arada yeni iş başlarsa onun yanıtı zaten getirir.
  const next = s?.jobs.length ? Math.min(...s.jobs.map((j) => j.endAt)) : 0;
  useEffect(() => { if (!next) return; const i = setTimeout(refresh, Math.max(0, next - now()) + 60); return () => clearTimeout(i); }, [next, s, refresh, now]);
  useEffect(() => { if (!toastMsg) return; const i = setTimeout(() => setToast(null), 4500); return () => clearTimeout(i); }, [toastMsg]);

  const act: Ctx['act'] = async (name, body = {}, ok) => {
    // Hizmet, raf ve temizlik ekranı kilitlemez; istekler sırayla gider, en çok birkaçı bekler.
    const quick = name === 'serve' || name === 'shelve' || name === 'clean';
    if (quick ? waiting.current > 3 : busyRef.current) return false;
    if (quick) waiting.current++; else { busyRef.current = true; setBusy(name); }
    const run = line.current.then(async () => {
      seq.current++;
      try { accept((await api.action(name, body)).state); if (ok) toast(ok); return true; } catch (e) { const x = e as GameError; if (!quick || x.code !== 'JOB_RUNNING') fail(x); return false; } finally { seq.current++; if (quick) waiting.current--; else { busyRef.current = false; setBusy(null); } }
    });
    line.current = run; return run;
  };
  const route = stack[stack.length - 1];
  const go = (r: Route) => { setStack((x) => { const c = x[x.length - 1]; const same = (c.biz && c.biz === r.biz) || (c.page && c.page === r.page && c.city === r.city); return !r.biz && !r.page ? [r] : same ? [...x.slice(0, -1), r] : [...x, r]; }); if (!(route.biz && route.biz === r.biz)) window.scrollTo(0, 0); };
  const back = () => setStack((x) => (x.length > 1 ? x.slice(0, -1) : [{ tab: x[0].biz || x[0].page ? x[0].tab : 'home' }]));
  const backRef = useRef(() => {}); backRef.current = () => { if (sheet) setSheet(null); else back(); };
  useEffect(() => {
    // Android geri tuşu; web'de eklenti yoktur.
    if (!('Capacitor' in window)) return;
    let off = () => {};
    import('@capacitor/app').then(async ({ App: A }) => { const h = await A.addListener('backButton', () => backRef.current()); off = () => h.remove(); }).catch(() => {});
    return () => off();
  }, []);
  const signOut = () => setSheet(<><h2>{t(api.demo ? 'out.demoQ' : 'out.q')}</h2><p>{t(api.demo ? 'out.demoInfo' : 'out.info')}</p><div className="acts"><Btn kind="plain" onClick={() => setSheet(null)}>{t('c.cancel')}</Btn><Btn kind="bad" onClick={async () => { await api.logout(); level.current = 0; seq.current++; setSheet(null); setS(null); setStack([{ tab: 'home' }]); setPhase('login'); }}>{t(api.demo ? 'out.reset' : 'out.do')}</Btn></div></>);

  if (phase === 'load') return <main className="start slim"><p>{t('c.loading')}</p></main>;
  if (phase === 'block' && block) return <Blocked b={block} retry={refresh} out={async () => { await api.logout(); level.current = 0; setS(null); setPhase('login'); }} />;
  if (phase === 'offline') return <main className="start slim"><h1>{t('off.title')}</h1><p>{t('off.info')}</p><Btn onClick={refresh}>{t('c.retry')}</Btn></main>;
  if (phase === 'login') return api.demo ? <Company done={(n) => { accept(n); setPhase('play'); }} /> : <Login done={refresh} />;
  if (phase === 'company' || !s) return <Company done={(n) => { accept(n); setPhase('play'); }} />;

  const ctx: Ctx = { s, busy, now, refresh, act, route, go, back, sheet: setSheet, toast, signOut, accept };
  const b = route.biz ? s.businesses.find((x) => x.id === route.biz) : undefined;
  const first = !s.businesses.length;
  const page = first ? <NewBusiness first /> : route.page === 'new' ? <NewBusiness key={route.city} /> : route.page === 'map' ? <MapPage /> : route.page === 'city' && route.city ? <CityPage key={route.city} id={route.city} /> : route.page === 'ledger' ? <Ledger /> : b ? <BusinessPage b={b} tab={route.bizTab ?? 'is'} />
    : route.tab === 'home' ? <Home /> : route.tab === 'biz' ? <Businesses /> : route.tab === 'trade' ? <LockedPage id="trade" title={t('nav.trade')} /> : route.tab === 'clan' ? <LockedPage id="clan" title={t('nav.clan')} /> : <Profile />;
  return <GameCtx.Provider value={ctx}>
    {!first && <TopBar />}{!net && <p className="offline" role="status">{t('off.bar')}</p>}
    {page}
    {!first && <nav className="nav" aria-label={t('nav.main')}>{TABS.map(([k, n, i]) => <button type="button" key={k} aria-current={route.tab === k ? 'page' : undefined} onClick={() => { go({ tab: k }); window.scrollTo(0, 0); }}><Img id={i} size={34} /><span>{t(n)}</span></button>)}</nav>}
    {sheet && <Sheet label={t('c.detail')} close={() => setSheet(null)}>{sheet}</Sheet>}
    {toastMsg && <button type="button" key={toastMsg.k} className={`toast ${toastMsg.bad ? 'bad' : ''}`} role={toastMsg.bad ? 'alert' : 'status'} popover="manual" ref={(e) => e?.showPopover?.()} onClick={() => setToast(null)}>{toastMsg.m}</button>}
  </GameCtx.Provider>;
}
function TopBar() {
  const g = useGame(), { player: p, balances } = g.s, late = Object.values(useHeld()).reduce((a, x) => a + x.p, 0), b = { ...balances, usd: Math.max(0, balances.usd - late) };
  const coin = (id: string, name: string, v: string, info: ReactNode) => <button type="button" onClick={() => g.sheet(<><h2>{name}</h2>{info}</>)} aria-label={`${name}: ${v}`}><Img id={id} size={26} /><b>{v}</b></button>;
  return <header className="top"><div className="mer"><button type="button" className="me" onClick={() => g.go({ tab: 'profile' })}><Logo n={p.logo} size={48} /><span><b>{p.company}</b><small>{t('c.levelTitle', { n: p.level, title: titleName(p.level) })}</small><i className="lvl"><i style={{ transform: `scaleX(${p.expInto / p.expNeed})` }} /></i></span></button>{!api.demo && <Bell />}</div>
    <div className="coins">{coin('r01', t('cur.usd'), short(b.usd), <><Row k={t('cur.exact')} v={money(b.usd)} /><p>{t('cur.usdInfo')}</p><Btn kind="plain" onClick={() => { g.sheet(null); g.go({ tab: 'profile', page: 'ledger' }); }}>{t('led.title')}</Btn></>)}
      {coin('r02', t('cur.gold'), num(b.gold), <p>{t('cur.goldInfo')}</p>)}{coin('r03', t('cur.gem'), num(b.gem), <p>{t('cur.gemInfo')}</p>)}</div></header>;
}
function LevelUp({ from, to }: { from: number; to: number }) {
  const badge = titleOf(to)[2]; const g = useGame(); const open = FEATURES.filter((f) => f.level > from && f.level <= to && f.ready);
  return <div className="lvlup"><Img id={`r${badge}`} size={150} /><h2>{t('c.levelN', { n: to })}</h2><p>{titleName(to)}</p>{open.map((f) => <Row key={f.id} k={featName(f)} v={t('c.unlocked')} sub={featInfo(f)} tone="good" />)}<Btn kind="gold" onClick={() => g.sheet(null)}>{t('c.ok')}</Btn></div>;
}
function Welcome({ a }: { a: Away }) {
  const g = useGame(), low = a.empty.flatMap((e) => { const b = g.s.businesses.find((x) => x.id === e.businessId); return b ? [`${productName(b.sector, e.product)} (${b.name})`] : []; });
  return <><h2>{t('wb.title')}</h2><Row k={t('wb.time')} v={dur(a.ms)} /><Row k={t('wb.served')} v={num(a.customers)} sub={a.lost ? t('wb.lost', { n: num(a.lost) }) : undefined} /><Row k={t('fin.revenue')} v={money(a.revenue)} /><Row k={t('fin.must')} v={money(-a.expenses)} />{a.extra > 0 && <Row k={t('fin.over')} v={money(-a.extra)} tone="bad" />}<Row k={t('fin.net')} v={money(a.profit)} tone={a.profit < 0 ? 'bad' : 'good'} />
    {a.delivered > 0 && <Row k={t('wb.delivered')} v={num(a.delivered)} />}{a.upgraded > 0 && <Row k={t('wb.upgraded')} v={num(a.upgraded)} />}{low.length > 0 && <Row k={t('wb.empty')} v={num(low.length)} sub={join(low.slice(0, 6))} tone="warn" />}<Btn onClick={() => g.sheet(null)}>{t('c.ok')}</Btn></>;
}
void startLang(api.langs).finally(() => createRoot(document.getElementById('root')!).render(<App />));
