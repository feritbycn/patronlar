import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, Globe, List as ListIcon, Lock, Map as MapIcon, Search, X } from 'lucide-react';
import { CITIES, COUNTRIES, FEATURES, SECTORS, branchCost, citiesIn, cityOf, countryOf, favoredSectors, featureLevel, lockOf, placeCoefs, sectorAllowed, startCountries, type CityCfg, type CountryCfg, type Coef } from '@ps/game';
import { api, type CityStats, type GeoMap, type Rank, type Sponsor } from './api.ts';
import { CityArt } from './CityArt.tsx';
import { MapView, type Mark } from './Map.tsx';
import { useGame, type Biz } from './ctx.tsx';
import { chooseLang, fold, lang, langs, place, t } from './i18n.ts';
import { featName, join, money, num, sectorName, short } from './fmt.ts';
import { Btn, Img, Logo, Page, Row, Sheet, bizArt, useAsync } from './ui.tsx';
import { BizRow } from './Home.tsx';

export const Flag = ({ id, size = 32 }: { id: string; size?: number }) => <img className="flag" src={`./flags/${id}.webp`} width={size} height={size * 0.75} alt="" loading="lazy" />;

/* ---------- Dil ---------- */
export function LangButton() {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="langb" onClick={() => setOpen(true)} aria-label={`${t('lang.change')}: ${langs.find((l) => l.code === lang)?.name ?? lang}`}><Globe size={18} /><b>{lang.split('-')[0].toUpperCase()}</b></button>
    {open && <Sheet label={t('lang.title')} close={() => setOpen(false)}><LangList done={() => setOpen(false)} /></Sheet>}</>;
}
export function LangList({ done }: { done: () => void }) {
  return <><h2>{t('lang.title')}</h2><div className="lngs">{langs.map((l) => <button type="button" key={l.code} lang={l.code} aria-pressed={l.code === lang} onClick={() => { void chooseLang(l.code); done(); }}><b>{l.code.split('-')[0].toUpperCase()}</b><span dir={l.rtl ? 'rtl' : 'ltr'}>{l.name}</span></button>)}</div></>;
}

/* ---------- Tam ekran seçim ---------- */
function Full({ title, back, side, children }: { title: string; back: () => void; side?: ReactNode; children: ReactNode }) {
  // Pencere katmanı: alttaki sayfa kaymaz, geri tuşu ve Escape kapatır.
  return <Sheet label={title} close={back} full><header className="ph"><button type="button" className="ic" onClick={back} aria-label={t('c.back')}><ArrowLeft className="flip" /></button><h1>{title}</h1>{side}</header>{children}</Sheet>;
}
const SearchBox = ({ v, set, label }: { v: string; set: (s: string) => void; label: string }) => <div className="find"><Search size={18} aria-hidden="true" /><input type="search" value={v} onChange={(e) => set(e.target.value)} placeholder={label} aria-label={label} autoComplete="off" />{v && <button type="button" className="ic" onClick={() => set('')} aria-label={t('c.clear')}><X size={18} /></button>}</div>;

export function CountryPicker({ value, pick, back, mode, level = 1 }: { value: string | null; pick: (id: string) => void; back: () => void; mode: 'start' | 'all'; level?: number }) {
  const [q, setQ] = useState(''), ok = new Set(startCountries().map((c) => c.id)), need = (c: CountryCfg) => Math.max(c.level, featureLevel('abroad'));
  const list = COUNTRIES.filter((c) => !q || [place(c), c.name, ...Object.values(c.n ?? {}), c.id].some((x) => x && fold(x).includes(fold(q.trim())))).sort((a, b) => Number(!a.active) - Number(!b.active) || place(a).localeCompare(place(b), lang));
  return <Full title={mode === 'start' ? t('geo.pickCountry') : t('geo.countries')} back={back}><SearchBox v={q} set={setQ} label={t('geo.searchCountry')} />
    <ul className="clist">{list.map((c) => { const no = mode === 'start' ? !ok.has(c.id) : !c.active, n = citiesIn(c.id).filter((x) => x.active).length; return <li key={c.id}><button type="button" disabled={no} aria-pressed={value === c.id} onClick={() => pick(c.id)}><Flag id={c.id} size={44} /><span><b>{place(c)}</b><small>{!c.active ? t('geo.soon') : mode === 'start' && no ? t('geo.lockedStart', { n: need(c) }) : t('geo.cityCount', { n: num(n) })}</small></span>{no ? <Lock size={17} /> : <ChevronRight size={20} className="flip" />}</button></li>; })}{!list.length && <li className="empty">{t('c.noResult')}</li>}</ul>
    {mode === 'start' && level < 2 && <p className="note">{t('geo.startNote', { n: featureLevel('abroad') })}</p>}</Full>;
}

/** Ülke haritası; dosya yüklenemezse şehir listesi gelir. */
export function CountryMap({ country, city, setCity, marks, listed, fallback }: { country: CountryCfg; city: string | null; setCity: (id: string | null) => void; marks: Mark[]; listed: boolean; fallback: ReactNode }) {
  const [shape, setShape] = useState<GeoMap | null>(null), [bad, setBad] = useState(country.map === 0), [region, setRegion] = useState<string | null>(null), [again, setAgain] = useState(0);
  useEffect(() => { let on = true; setShape(null); setRegion(null); setBad(country.map === 0); if (country.map) api.map(country.id, country.map).then((m) => { if (on) { if (m.country === country.id) setShape(m); else setBad(true); } }, () => on && setBad(true)); return () => { on = false; }; }, [country.id, country.map, again]);
  const whole = useMemo(() => { const n = new Map<string, number>(); for (const c of citiesIn(country.id)) n.set(c.region, (n.get(c.region) ?? 0) + 1); return n.size > 0 && [...n.values()].every((x) => x === 1); }, [country.id, CITIES]);
  const sel = city ? cityOf(city) : undefined;
  if (bad || listed) return <>{bad && <p className="note pad">{t('geo.noMap')} {country.map > 0 && <button type="button" className="link in" onClick={() => setAgain((x) => x + 1)}>{t('c.retry')}</button>}</p>}{fallback}</>;
  if (!shape) return <div className="map wait" role="status">{t('c.loading')}</div>;
  const inRegion = (r: string) => marks.filter((m) => m.region === r), reg = sel?.region ?? region, rn = country.regions.find((r) => r.id === reg);
  return <MapView shape={shape} marks={marks} whole={whole} region={reg} mark={city} label={t('geo.mapOf', { country: place(country) })} text={{ in: t('geo.zoomIn'), out: t('geo.zoomOut'), center: t('geo.center') }}
    onMark={setCity} onRegion={(r) => { const l = inRegion(r); if (l.length === 1) { setRegion(r); setCity(l[0].id); } else { setRegion(r); setCity(null); } }}>
    {!sel && <p className="hint">{!whole && rn ? inRegion(rn.id).length ? place(rn) : t('geo.noCity', { region: place(rn) }) : t(whole ? 'geo.tapCity' : 'geo.tapRegion')}</p>}</MapView>;
}
export function CityList({ country, q, pick, value, note }: { country: string; q: string; pick: (id: string) => void; value: string | null; note?: (c: CityCfg) => ReactNode }) {
  const k = countryOf(country), regions = new Map(k?.regions.map((r) => [r.id, r]) ?? []), f = fold(q.trim());
  const list = citiesIn(country).filter((c) => !f || [place(c), c.name, place(regions.get(c.region))].some((x) => fold(x).includes(f))).sort((a, b) => place(a).localeCompare(place(b), lang));
  return <ul className="clist">{list.map((c) => { const r = place(regions.get(c.region)), n = note?.(c); return <li key={c.id}><button type="button" aria-pressed={value === c.id} onClick={() => pick(c.id)}><span><b>{place(c)}</b>{(r !== place(c) || n) && <small>{r !== place(c) ? r : ''}{n && <> {n}</>}</small>}</span><ChevronRight size={20} className="flip" /></button></li>; })}{!list.length && <li className="empty">{t('c.noResult')}</li>}</ul>;
}

/* ---------- Şehir bilgisi ---------- */
const GOOD: Record<Coef, boolean> = { customer: true, trade: true, prod: true, rent: false, rival: false, ship: false }, ORDER: Coef[] = ['customer', 'trade', 'prod', 'rent', 'rival', 'ship'];
/** Gösterge aralığı oyundaki gerçek şehir değerlerinin aralığıdır. */
const RANGE: Record<Coef, [number, number]> = { customer: [0.9, 1.13], trade: [0.9, 1.13], prod: [0.97, 1.13], rent: [0.72, 1.2], rival: [0.83, 1.23], ship: [0.83, 1.03] };
export function Meters({ c }: { c: CityCfg }) {
  return <div className="meters">{ORDER.map((k) => { const [a, b] = RANGE[k], p = Math.max(0.06, Math.min(1, (c[k] - a) / (b - a))), g = GOOD[k] ? p : 1 - p, lv = p < 0.36 ? 'low' : p < 0.7 ? 'mid' : 'high'; return <div key={k}><span>{t('ind.' + k)}</span><b>{t('ind.' + lv)}</b><div className={`bar ${g > 0.6 ? 'green' : g > 0.3 ? 'gold' : 'red'}`} role="img" aria-label={`${t('ind.' + k)}: ${t('ind.' + lv)}`}><i style={{ transform: `scaleX(${p})` }} /></div></div>; })}</div>;
}
export const CityPic = ({ c }: { c: CityCfg }) => (c.img ? <img className="art" src={api.img(c.img)} alt={place(c)} /> : <CityArt c={c} />);
export function CityHead({ c, stats }: { c: CityCfg; stats?: CityStats | null }) {
  const k = countryOf(c.country), r = k?.regions.find((x) => x.id === c.region), fav = favoredSectors(c);
  return <><div className="chead"><CityPic c={c} /><div><h2>{place(c)}</h2><p>{k && <Flag id={k.id} size={24} />} {place(k)}{r && place(r) !== place(c) && `, ${place(r)}`}</p></div></div>
    <p className="tags">{c.profile.map((p) => <span key={p}>{t('prof.' + p)}</span>)}</p>
    <Meters c={c} />
    {fav.length > 0 && <div className="fav"><small>{t('city.favored')}</small><b>{join(fav.map(sectorName))}</b><small>{t('city.favoredSub')}</small></div>}
    {stats && <div className="duo"><div className="card mini2"><small>{t('city.players')}</small><strong>{num(stats.players)}</strong></div><div className="card mini2"><small>{t('city.businesses')}</small><strong>{num(Object.values(stats.sectors).reduce((a, b) => a + b, 0))}</strong></div></div>}</>;
}
export const lockText = (l: NonNullable<ReturnType<typeof lockOf>>, c: CityCfg) => { if (l.code === 'closed') return t('err.CITY_CLOSED'); if (l.code === 'country') return t('err.level', { what: place(countryOf(c.country)), n: l.level }); const f = FEATURES.find((x) => x.id === l.code)!; return t('err.level', { what: featName(f), n: l.level }); };

/** Harita, arama, liste ve bilgi kartı. Şirket kuruluşu ve yeni işletme aynı ekranı kullanır. */
export function CityPicker({ country, value, pick, back, yes, home, level, busy, err, changeCountry }: { country: string; value: string | null; pick: (id: string) => void; back: () => void; yes: string; home?: { cityId: string; countryId: string }; level?: number; busy?: boolean; err?: string; changeCountry?: () => void }) {
  const k = countryOf(country)!, [id, setId] = useState<string | null>(value && cityOf(value)?.country === country ? value : null), [q, setQ] = useState(''), [listed, setListed] = useState(false);
  useEffect(() => { setId((o) => (o && cityOf(o)?.country === country ? o : null)); setQ(''); }, [country]);
  const c = id ? cityOf(id) : undefined, lock = (x: CityCfg) => (home ? lockOf(x, home, level ?? 1) : x.active ? null : { code: 'closed' as const });
  const { v: stats } = useAsync(() => (id ? api.city(id) : Promise.resolve(null)), [id]);
  const marks = useMemo<Mark[]>(() => citiesIn(country).map((x) => ({ id: x.id, region: x.region, x: x.x, y: x.y, name: place(x), big: !!x.big, dim: !!lock(x) })), [country, CITIES, lang, level]);
  const l = c && lock(c), list = <CityList country={country} q={q} value={id} pick={(x) => { setId(x); setQ(''); setListed(false); }} note={(x) => { const z = lock(x); return z && <span className="warn"><Lock size={12} /> {z.code === 'closed' ? t('geo.soon') : t('c.levelN', { n: z.level })}</span>; }} />;
  return <Full title={place(k)} back={back} side={<><Flag id={country} size={36} />{changeCountry && <button type="button" className="ic" onClick={changeCountry} aria-label={t('geo.changeCountry')}><Globe /></button>}<button type="button" className="ic" onClick={() => setListed(!listed)} aria-label={listed ? t('geo.showMap') : t('geo.showList')}>{listed ? <MapIcon /> : <ListIcon />}</button></>}>
    <SearchBox v={q} set={setQ} label={t('geo.searchCity')} />
    <CountryMap country={k} city={id} setCity={setId} marks={marks} listed={listed || !!q} fallback={list} />
    {c && !q && !listed && <div className="ccard" key={c.id}><div className="cscroll"><CityHead c={c} stats={stats} /></div>{err && <p className="err" role="alert">{err}</p>}
      {l ? <p className="why"><Lock size={14} /> {lockText(l, c)}</p> : <Btn busy={busy} onClick={() => pick(c.id)}>{yes}</Btn>}</div>}</Full>;
}

/* ---------- Oyun içi harita ---------- */
const Ranks = ({ rows, me, empty, f }: { rows: Rank[]; me: string; empty: string; f: (n: number) => string }) => (rows.length ? <ol className="ranks">{rows.map((r, i) => <li key={r.id} className={r.id === me ? 'me' : ''}><em>{i + 1}</em><Logo n={r.logo} size={34} /><span><b>{r.company}</b><small>{t('c.levelN', { n: r.level })}</small></span><b>{f(r.value)}</b></li>)}</ol> : <p className="note">{empty}</p>);
const logoUrl = (n: number) => `./assets/l${String(n + 1).padStart(2, '0')}.webp`;
export function MapPage() {
  const g = useGame(), p = g.s.player, [cc, setCc] = useState(() => cityOf(g.route.city ?? '')?.country ?? p.countryId), [pick, setPick] = useState(false), [listed, setListed] = useState(false), [q, setQ] = useState(''), [tab, setTab] = useState<'c' | 'w'>('c');
  useEffect(() => { void api.loadGeo().catch(() => {}); }, []);
  const k = countryOf(cc) ?? countryOf(p.countryId)!, own = new Map<string, Biz[]>(); for (const b of g.s.businesses) own.set(b.cityId, [...(own.get(b.cityId) ?? []), b]);
  const { v: st } = useAsync(() => api.country(tab === 'w' ? 'dunya' : k.id), [k.id, tab]), { v: cnt } = useAsync(() => api.country(k.id), [k.id]);
  const marks = citiesIn(k.id).map((c): Mark => ({ id: c.id, region: c.region, x: c.x, y: c.y, name: place(c), big: !!c.big, dim: !!lockOf(c, p, p.level), ...(own.has(c.id) ? { img: logoUrl(p.logo), count: own.get(c.id)!.length } : {}) }));
  const open = (id: string | null) => { if (id) g.go({ tab: 'biz', page: 'city', city: id }); };
  const list = <CityList country={k.id} q={q} value={null} pick={open} note={(c) => (cnt?.counts[c.id] ? t('city.nBiz', { n: num(cnt.counts[c.id]) }) : null)} />;
  return <Page title={t('geo.map')} back>
    <div className="mapbar"><button type="button" className="csel" onClick={() => setPick(true)}><Flag id={k.id} size={36} /><b>{place(k)}</b><ChevronRight size={18} className="flip" /></button><button type="button" className="ic" onClick={() => setListed(!listed)} aria-label={listed ? t('geo.showMap') : t('geo.showList')}>{listed ? <MapIcon /> : <ListIcon />}</button></div>
    <SearchBox v={q} set={setQ} label={t('geo.searchCity')} />
    <div className="mapin"><CountryMap country={k} city={null} setCity={open} marks={marks} listed={listed || !!q} fallback={list} /></div>
    {own.size > 0 && <><h2>{t('geo.myCities')}</h2><div className="card">{[...own].map(([id, l]) => { const c = cityOf(id); return <button type="button" key={id} className="rowb" onClick={() => open(id)}>{c && <Flag id={c.country} size={30} />}<span><b>{place(c)}</b><small>{t('city.nBiz', { n: l.length })}</small></span><ChevronRight size={18} className="flip" /></button>; })}</div></>}
    <h2>{t('rank.title')}</h2>{api.demo ? <p className="note">{t('geo.onlineOnly')}</p> : <><div className="seg" role="group" aria-label={t('rank.title')}><button type="button" aria-pressed={tab === 'c'} onClick={() => setTab('c')}>{place(k)}</button><button type="button" aria-pressed={tab === 'w'} onClick={() => setTab('w')}>{t('rank.world')}</button></div><div className="card"><small>{t('rank.byWorth')}</small>{st && <Ranks rows={st.top} me={st.me} empty={t('rank.empty')} f={short} />}</div></>}
    <h2>{t('geo.next')}</h2><Later ids={['orders', 'trade', 'factory', 'export', 'tender', 'global', 'clan']} />
    {pick && <CountryPicker mode="all" value={k.id} back={() => setPick(false)} pick={(id) => { setCc(id); setPick(false); }} />}
  </Page>;
}
/** Haritaya sonradan bağlanacak bölümler: ne zaman açılacağı ve bu sürümde olmadığı açıkça yazılır. */
function Later({ ids }: { ids: string[] }) {
  const lv = useGame().s.player.level;
  return <div className="card">{ids.map((id) => FEATURES.find((f) => f.id === id)!).map((f) => <Row key={f.id} k={<><Lock size={14} /> {featName(f)}</>} v={lv < f.level ? t('c.levelN', { n: f.level }) : t('c.preparing')} sub={f.ready ? undefined : t('c.notYet')} />)}</div>;
}
export function Sponsors({ city }: { city: string }) {
  const { v } = useAsync(() => api.sponsors(city), [city, lang]);
  if (!v?.length) return null;
  return <>{v.map((s: Sponsor) => { const b = <>{s.img && <img src={api.img(s.img)} width="56" height="56" alt="" />}<span><small>{t('ad.label')}</small><b>{s.name}</b><small>{s.body}</small></span></>; return s.url ? <a key={s.id} className="card ad" href={s.url} target="_blank" rel="noopener noreferrer nofollow sponsored">{b}</a> : <div key={s.id} className="card ad">{b}</div>; })}</>;
}
export function CityPage({ id }: { id: string }) {
  const g = useGame(), p = g.s.player, c = cityOf(id), { v: st } = useAsync(() => api.city(id), [id]);
  if (!c) return <Page title={t('geo.map')} back><p>{t('err.CITY_CLOSED')}</p></Page>;
  const mine = g.s.businesses.filter((b) => b.cityId === id), lock = lockOf(c, p, p.level), n = g.s.businesses.length, co = placeCoefs(c, { rent: 1, demand: 1 }, '-');
  const need = featureLevel('branch'), few = p.level < need;
  return <Page title={place(c)} back><div className="card">
      <CityHead c={c} stats={st} /></div>
    <Sponsors city={id} />
    {mine.length > 0 && <><h2>{t('city.mine')}</h2>{mine.map((b) => <BizRow key={b.id} b={b} />)}</>}
    <h2>{t('city.rentable')}</h2><div className="card">{SECTORS.filter((s) => s.active).map((s) => { const no = !sectorAllowed(c, s.id); return <div className="srow" key={s.id}><Img id={bizArt(s.id, 1)} size={52} /><span><b>{sectorName(s.id)}</b><small>{no ? t('err.SECTOR_NOT_HERE') : money(branchCost(s, n))}{favoredSectors(c).includes(s.id) && <em> {t('city.advantage')}</em>}</small></span>{st && <small>{t('city.nBiz', { n: num(st.sectors[s.id] ?? 0) })}</small>}</div>; })}
      <Row k={t('city.leadTime')} v={co.lead < 0.95 ? t('city.fast') : co.lead > 1.05 ? t('city.slow') : t('city.normal')} sub={t('city.leadSub')} /></div>
    {lock ? <p className="why"><Lock size={14} /> {lockText(lock, c)}</p> : <Btn disabled={few || n >= p.maxBusinesses} why={few ? t('err.level', { what: featName(FEATURES.find((f) => f.id === 'branch')!), n: need }) : t('err.BUSINESS_LIMIT')} onClick={() => g.go({ tab: 'biz', page: 'new', city: id })}>{t('city.openHere')}</Btn>}
    {!api.demo && <><h2>{t('city.trade')}</h2><div className="card">{st && <><Row k={t('city.rev7')} v={short(st.revenue7)} /><Row k={t('city.cust7')} v={num(st.customers7)} /></>}</div><h2>{t('city.best')}</h2><div className="card"><small>{t('rank.byCity')}</small>{st && <Ranks rows={st.top} me={st.me} empty={t('rank.empty')} f={short} />}</div></>}
    {api.demo && <p className="note">{t('geo.onlineOnly')}</p>}
    <h2>{t('geo.next')}</h2><Later ids={['courier', 'factory', 'clan']} />
  </Page>;
}
