import { useRef, useState, type FormEvent } from 'react';
import { ChevronRight, Lock } from 'lucide-react';
import { DEPOSIT, FEATURES, GameError, LOGOS, SECTORS, START_CASH, branchCost, branchMs, cityOf, countryOf, districtsOf, favoredSectors, placeCoefs, rentPerHour, sectorAllowed, sectorOf, revenueCap, startCountries, zoneOf, type DistrictCfg, type GameState } from '@ps/game';
import { api } from './api.ts';
import { useGame } from './ctx.tsx';
import { dur, errText, featName, money, pct, perH, sectorName, short } from './fmt.ts';
import { accountLang, place, t } from './i18n.ts';
import { CityPicker, CountryPicker, Flag, LangButton } from './Places.tsx';
import { Btn, Img, Logo, Page, Row, bizArt } from './ui.tsx';

export const zoneName = (d: DistrictCfg) => { const z = zoneOf(d.id); return z ? t('zone.' + z) : d.name; };
export function Splash() {
  return <div className="splash" aria-hidden="true"><Img id="b05" className="sp1" /><Img id="b03" className="sp2" /><Img id="b01" className="sp3" /></div>;
}
export function Login({ done }: { done: () => void }) {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    if (!/^[A-Za-z0-9_.]{3,20}$/.test(u)) return setErr(t('login.badUser'));
    if (p.length < 8) return setErr(t('login.badPass'));
    setBusy(true);
    try { await api[mode](u, p); await accountLang(api.accountLang); done(); } catch (x) { setErr(errText(x as GameError)); } finally { setBusy(false); }
  };
  return <main className="start"><LangButton /><Splash /><h1>{t('app.name')}</h1><p className="lead">{t('login.lead')}</p>
    <form onSubmit={go}>
      <label htmlFor="u">{t('login.user')}</label><input id="u" dir="ltr" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" maxLength={20} />
      <label htmlFor="p">{t('login.pass')}</label><input id="p" dir="ltr" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} maxLength={128} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn go" disabled={busy}>{mode === 'login' ? t('login.in') : t('login.create')}</button>
      <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>{mode === 'login' ? t('login.noAcc') : t('login.haveAcc')}</button>
    </form></main>;
}
export function Company({ done }: { done: (s: GameState) => void }) {
  const [name, setName] = useState(''), [company, setCompany] = useState(''), [logo, setLogo] = useState(0), [cc, setCc] = useState<string | null>(() => { const l = startCountries(); return l.length === 1 ? l[0].id : null; }), [cityId, setCity] = useState<string | null>(null);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [step, setStep] = useState<'' | 'country' | 'city'>('');
  const nameRef = useRef<HTMLInputElement>(null), compRef = useRef<HTMLInputElement>(null);
  const create = async (city: string | null) => {
    setErr('');
    if (name.trim().length < 2) { setStep(''); setErr(t('co.needName')); nameRef.current?.focus(); return; }
    if (company.trim().length < 2) { setStep(''); setErr(t('co.needCompany')); compRef.current?.focus(); return; }
    if (!cc) { setErr(t('co.needCountry')); return; }
    if (!city) { setErr(t('co.needCity')); return; }
    setBusy(true);
    try { done(await api.createCompany({ name, company, logo, countryId: cc, cityId: city })); } catch (x) { const e = x as GameError; if (['COMPANY_TAKEN', 'INVALID_NAME'].includes(e.code)) setStep(''); setErr(errText(e)); } finally { setBusy(false); }
  };
  const c = cityId ? cityOf(cityId) : undefined;
  return <main className="start slim"><LangButton /><h1>{t('co.title')}</h1><p className="lead">{t('co.lead', { v: money(START_CASH) })}</p>{api.demo && <p className="note">{t('co.demo')}</p>}
    <form onSubmit={(e) => { e.preventDefault(); void create(cityId); }} noValidate>
      <label htmlFor="n">{t('co.name')}</label><input id="n" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={20} />
      <label htmlFor="c">{t('co.company')}</label><input id="c" ref={compRef} value={company} onChange={(e) => setCompany(e.target.value)} maxLength={24} />
      <fieldset><legend>{t('co.logo')}</legend><div className="logos">{LOGOS.map((_, i) => <button type="button" key={i} aria-pressed={logo === i} onClick={() => setLogo(i)} aria-label={t('co.logoN', { n: i + 1 })}><Logo n={i} size={64} /></button>)}</div></fieldset>
      <span className="lbl" id="l-cc">{t('co.country')}</span><button type="button" className="csel" aria-describedby="l-cc" onClick={() => setStep('country')}>{cc ? <><Flag id={cc} size={36} /><b>{place(countryOf(cc))}</b></> : <span>{t('geo.pickCountry')}</span>}<ChevronRight size={20} className="flip" /></button>
      <span className="lbl" id="l-ci">{t('co.city')}</span><button type="button" className="csel" aria-describedby="l-ci" disabled={!cc} onClick={() => setStep('city')}>{c ? <b>{place(c)}</b> : <span>{cc ? t('geo.pickCity') : t('co.countryFirst')}</span>}<ChevronRight size={20} className="flip" /></button>
      <p className="note">{t('co.permanent')}</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn go" disabled={busy || !cc || !cityId}>{t('co.create')}</button>
    </form>
    {step === 'country' && <CountryPicker mode="start" value={cc} back={() => setStep('')} pick={(id) => { if (id !== cc) { setCc(id); setCity(null); } setStep('city'); }} />}
    {step === 'city' && cc && <CityPicker country={cc} value={cityId} back={() => setStep('')} changeCountry={() => setStep('country')} busy={busy} err={err} yes={t('co.createHere')} pick={(id) => { setCity(id); void create(id); }} />}
  </main>;
}
export function NewBusiness({ first }: { first?: boolean }) {
  const g = useGame(), p = g.s.player;
  const owned = g.s.businesses.length, lv = p.level;
  const [city, setCity] = useState(() => (first ? undefined : g.route.city) ?? p.cityId), [pick, setPick] = useState<'' | 'city' | 'country'>(''), [cc, setCc] = useState(p.countryId);
  const c = cityOf(city) ?? cityOf(p.cityId)!, ds = districtsOf(c), can = SECTORS.filter((x) => x.active && sectorAllowed(c, x.id));
  const [sec, setSector] = useState(() => can.find((x) => x.minLevel <= lv)?.id ?? SECTORS[0].id), sector = can.some((x) => x.id === sec) ? sec : can[0]?.id ?? SECTORS[0].id;
  const [did, setDid] = useState((ds[1] ?? ds[0]).id), d = ds.find((x) => x.id === did) ?? ds[1] ?? ds[0];
  const [name, setName] = useState('');
  const s = sectorOf(sector), cost = branchCost(s, owned), wait = branchMs(owned), poor = g.s.balances.usd < cost, co = placeCoefs(c, d, sector), need = FEATURES.find((f) => f.id === 'branch')!;
  if (!first && lv < need.level) return <Page title={t('nb.title')} back><div className="lock"><Img id="i21" size={72} /><h2>{t('err.level', { what: featName(need), n: need.level })}</h2><p>{t('nb.lockInfo', { n: lv })}</p></div></Page>;
  if (!first && owned >= p.maxBusinesses) return <Page title={t('nb.title')} back><div className="lock"><Img id="i21" size={72} /><h2>{t('nb.limit')}</h2><p>{t('nb.limitInfo', { n: p.maxBusinesses })}</p></div></Page>;
  const auto = t('nb.auto', { place: zoneOf(d.id) ? place(c) : d.name, sector: sectorName(s.id) }).slice(0, 24).trim(), nm = name.trim();
  const body = <>
    <h2>{t('nb.what')}</h2>
    <div className="pick">{can.map((x) => <button type="button" key={x.id} disabled={lv < x.minLevel} aria-pressed={sector === x.id} onClick={() => setSector(x.id)}><Img id={bizArt(x.id, 1)} size={92} /><b>{sectorName(x.id)}</b><span>{lv < x.minLevel ? t('c.levelN', { n: x.minLevel }) : money(branchCost(x, owned))}</span>{favoredSectors(c).includes(x.id) && <small className="good">{t('city.advantage')}</small>}</button>)}</div>
    <h2>{t('nb.where')}</h2>
    <button type="button" className="csel" disabled={first} onClick={() => { setCc(c.country); setPick('city'); }}><Flag id={c.country} size={36} /><b>{place(c)}</b>{!first && <ChevronRight size={20} className="flip" />}</button>
    <div className="opts">{ds.map((x) => { const k = placeCoefs(c, x, sector); return <button type="button" key={x.id} aria-pressed={d.id === x.id} onClick={() => setDid(x.id)}><b>{zoneName(x)}</b><span>{t('nb.demand', { v: pct(k.demand) })}</span><span>{t('nb.rent', { v: perH(money(rentPerHour(s, 1, k.rent))) })}</span></button>; })}</div>
    <label htmlFor="bn">{t('nb.name')}</label><input id="bn" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={auto} />
    <div className="card">
      <Row k={t('nb.setup')} v={money(cost)} sub={t('nb.setupSub', { v: money(DEPOSIT) })} />
      <Row k={t('nb.rentRow')} v={perH(money(rentPerHour(s, 1, co.rent)))} sub={t('nb.rentSub')} />
      <Row k={t('nb.maxRev')} v={perH(short(Math.round(revenueCap(s, 1))))} />
      <Row k={t('nb.profit')} v={t('nb.profitV', { v: pct(0.2) })} />
      {wait > 0 && <Row k={t('nb.wait')} v={dur(wait)} />}
      <Row k={t('c.left')} v={money(g.s.balances.usd - cost)} tone={poor ? 'bad' : ''} />
    </div>
    <Btn disabled={poor} why={t('err.short', { v: money(cost - g.s.balances.usd) })} busy={!!g.busy} onClick={async () => { if (await g.act('openBusiness', { sector, districtId: d.id, name: nm || auto }, first ? undefined : t('nb.done')) && !first) g.go({ tab: 'biz' }); }}>{t(first ? 'nb.openFirst' : 'nb.open', { v: money(cost) })}</Btn>
    <p className="note"><Lock size={14} /> {t('nb.rented')}</p>
    {pick === 'city' && <CityPicker country={cc} value={city} back={() => setPick('')} home={p} level={lv} changeCountry={() => setPick('country')} yes={t('nb.pickThis')} pick={(id) => { setCity(id); const z = districtsOf(cityOf(id)!); setDid((z[1] ?? z[0]).id); setPick(''); }} />}
    {pick === 'country' && <CountryPicker mode="all" value={cc} level={lv} back={() => setPick('city')} pick={(id) => { setCc(id); setPick('city'); }} />}
  </>;
  return first ? <main className="start slim wide"><LangButton /><h1>{t('nb.first')}</h1>{body}</main> : <Page title={t('nb.title')} back>{body}</Page>;
}
