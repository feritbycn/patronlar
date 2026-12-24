import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { CITIES, DEPOSIT, GameError, LOGOS, SECTORS, START_CASH, branchCost, branchMs, rentPerHour, sectorOf, revenueCap, type GameState } from '@ps/game';
import { api } from './api.ts';
import { useGame } from './ctx.tsx';
import { dur, errText, money, short } from './fmt.ts';
import { Btn, Img, Logo, Page, Row, bizArt } from './ui.tsx';

export function Splash() {
  return <div className="splash" aria-hidden="true"><Img id="b05" className="sp1" /><Img id="b03" className="sp2" /><Img id="b01" className="sp3" /></div>;
}
export function Login({ done }: { done: () => void }) {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    if (!/^[A-Za-z0-9_.]{3,20}$/.test(u)) return setErr('Kullanıcı adı 3–20 karakter olmalı: harf (Türkçe karaktersiz), rakam, nokta, alt çizgi.');
    if (p.length < 8) return setErr('Parola en az 8 karakter olmalı.');
    setBusy(true);
    try { await api[mode](u, p); done(); } catch (x) { setErr(errText(x as GameError)); } finally { setBusy(false); }
  };
  return <main className="start"><Splash /><h1>Patronlar Savaşı</h1><p className="lead">Küçük bir dükkânla başla, kendi holdingini kur.</p>
    <form onSubmit={go}>
      <label htmlFor="u">Kullanıcı adı</label><input id="u" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" maxLength={20} />
      <label htmlFor="p">Parola</label><input id="p" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} maxLength={128} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn go" disabled={busy}>{mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}</button>
      <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>{mode === 'login' ? 'Hesabım yok' : 'Zaten hesabım var'}</button>
    </form></main>;
}
export function Company({ done }: { done: (s: GameState) => void }) {
  const [name, setName] = useState(''), [company, setCompany] = useState(''), [logo, setLogo] = useState(0), [cityId, setCity] = useState('34');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { done(await api.createCompany({ name, company, logo, cityId })); } catch (x) { setErr(errText(x as GameError)); } finally { setBusy(false); }
  };
  return <main className="start slim"><h1>Şirketini kur</h1><p className="lead">Başlangıç sermayen {money(START_CASH)}.</p>{api.demo && <p className="note">Deneme sürümü: ilerlemen yalnız bu tarayıcıda saklanır, gerçek hesapla birleşmez.</p>}
    <form onSubmit={go}>
      <label htmlFor="n">Adın</label><input id="n" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required minLength={2} />
      <label htmlFor="c">Şirket adı</label><input id="c" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={24} required minLength={2} />
      <fieldset><legend>Logo</legend><div className="logos">{LOGOS.map((name, i) => <button type="button" key={i} aria-pressed={logo === i} onClick={() => setLogo(i)} aria-label={name} title={name}><Logo n={i} size={64} /></button>)}</div></fieldset>
      <label htmlFor="ci">Başlangıç şehri</label>
      <select id="ci" value={cityId} onChange={(e) => setCity(e.target.value)}>
        <optgroup label="Açık şehirler">{CITIES.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
        <optgroup label="Yakında açılacak">{CITIES.filter((c) => !c.active).map((c) => <option key={c.id} disabled>{c.name}</option>)}</optgroup>
      </select>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn go" disabled={busy}>Devam et</button>
    </form></main>;
}
export function NewBusiness({ first }: { first?: boolean }) {
  const g = useGame();
  const owned = g.s.businesses.length;
  const [sector, setSector] = useState(() => SECTORS.find((x) => x.active && x.minLevel <= g.s.player.level)!.id);
  const [city, setCity] = useState(g.s.player.cityId);
  const c = CITIES.find((x) => x.id === city && x.active) ?? CITIES.find((x) => x.active)!;
  const [did, setDid] = useState((c.districts[1] ?? c.districts[0]).id);
  const d = c.districts.find((x) => x.id === did) ?? c.districts[0];
  const [name, setName] = useState('');
  const s = sectorOf(sector), cost = branchCost(s, owned), wait = branchMs(owned), poor = g.s.balances.usd < cost;
  const lv = g.s.player.level;
  if (!first && lv < 6) return <Page title="Yeni işletme" back><div className="lock"><Img id="i21" size={72} /><h2>Seviye 6'da açılır</h2><p>Şu an seviye {lv}. İkinci işletmeyi açmadan önce ilk dükkânını oturt.</p></div></Page>;
  if (!first && owned >= g.s.player.maxBusinesses) return <Page title="Yeni işletme" back><div className="lock"><Img id="i21" size={72} /><h2>İşletme sınırına ulaştın</h2><p>Bu seviyede en çok {g.s.player.maxBusinesses} işletme yönetebilirsin. Seviyen yükseldikçe sınır artar.</p></div></Page>;
  const nm = name.trim();
  const body = <>
    <h2>Ne iş yapacaksın?</h2>
    <div className="pick">{SECTORS.filter((x) => x.active).map((x) => <button type="button" key={x.id} disabled={lv < x.minLevel} aria-pressed={sector === x.id} onClick={() => setSector(x.id)}><Img id={bizArt(x.id, 1)} size={92} /><b>{x.name}</b><span>{lv < x.minLevel ? `Seviye ${x.minLevel}` : money(branchCost(x, owned))}</span></button>)}</div>
    <h2>Nerede?</h2>
    {!first && <select aria-label="Şehir" value={city} onChange={(e) => { setCity(e.target.value); setDid(CITIES.find((x) => x.id === e.target.value)!.districts[0].id); }}>{CITIES.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
    <div className="opts">{c.districts.map((x) => <button type="button" key={x.id} aria-pressed={d.id === x.id} onClick={() => setDid(x.id)}><b>{x.name}</b><span>Müşteri %{Math.round(x.demand * 100)}</span><span>Kira {money(rentPerHour(s, 1, x.rent))}/saat</span></button>)}</div>
    <label htmlFor="bn">İşletme adı</label><input id="bn" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={`${d.name} ${s.name}`} />
    <div className="card">
      <Row k="Kuruluş bedeli" v={money(cost)} sub={`${money(DEPOSIT)} depozito ve açılış stoku dahil`} />
      <Row k="Kira" v={`${money(rentPerHour(s, 1, d.rent))}/saat`} sub="Yalnız işletme açıkken işler" />
      <Row k="Tam kapasitede ciro" v={`${short(Math.round(revenueCap(s, 1)))}/saat`} />
      <Row k="Normal net kâr" v="Cironun %20'si" />
      {wait > 0 && <Row k="Açılış süresi" v={dur(wait)} />}
      <Row k="Kasada kalacak" v={money(g.s.balances.usd - cost)} tone={poor ? 'bad' : ''} />
    </div>
    <Btn disabled={poor} why={`Kasada ${money(cost - g.s.balances.usd)} eksik.`} busy={!!g.busy} onClick={async () => { if (await g.act('openBusiness', { sector, districtId: d.id, name: nm || `${d.name} ${s.name}`.slice(0, 24) }, first ? undefined : 'Yeni işletmen hazırlanıyor.') && !first) g.go({ tab: 'biz' }); }}>{money(cost)} ile {first ? 'dükkânı aç' : 'işletmeyi aç'}</Btn>
    <p className="note"><Lock size={14} /> Dükkân kiralıktır; bina servetine eklenmez.</p>
  </>;
  return first ? <main className="start slim wide"><h1>İlk dükkânını aç</h1>{body}</main> : <Page title="Yeni işletme" back>{body}</Page>;
}
