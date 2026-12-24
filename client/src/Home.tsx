import { AlertTriangle, ChevronRight, Lock } from 'lucide-react';
import { FEATURES, dayOf, tierOf, stepOf, TIERS, sectorOf, districtOf } from '@ps/game';
import { api } from './api.ts';
import { useGame, useTick, type Biz, type BizTab, type Route } from './ctx.tsx';
import { at, money, num, short } from './fmt.ts';
import { Bar, Btn, Countdown, Img, Page, Stars, bizArt, liveQueue, useAsync } from './ui.tsx';

export function alerts(b: Biz, now: number): { text: string; tab: BizTab }[] {
  const a: { text: string; tab: BizTab }[] = [];
  if (b.opensAt > now) return a;
  const has = (r: string) => b.staff.some((g) => g.role === r);
  if (b.suspended) a.push({ text: 'Kira ve maaş açığı büyüdü, işletme durdu', tab: 'finans' });
  if (b.stock.every((l) => l.shelf + l.depot === 0) && !b.orders.length) a.push({ text: 'Ürün kalmadı, satış durdu', tab: 'stok' });
  else {
    const low = b.stock.filter((l) => l.depot < l.depotCap * 0.08 && !b.orders.some((o) => o.product === l.product));
    if (low.length) a.push({ text: `${low.map((l) => sectorOf(b.sector).products.find((p) => p.id === l.product)!.name).join(', ')} azalıyor`, tab: 'stok' });
  }
  if (!has('reyon') && b.stock.some((l) => l.shelf < l.shelfCap * 0.1 && l.depot > 0)) a.push({ text: 'Raf boşalıyor, depoda ürün var', tab: 'is' });
  return a;
}
export function BizRow({ b }: { b: Biz }) {
  const g = useGame(); const now = g.now();
  const al = alerts(b, now)[0];
  const st = b.opensAt > now ? <>Açılışa <Countdown end={b.opensAt} /></> : b.upgrade ? <>Geliştiriliyor, <Countdown end={b.upgrade.endAt} /></> : al ? <span className="warn">{al.text}</span> : b.staff.some((x) => x.role === 'kasa') ? 'Kasiyer satış yapıyor' : 'Kasada sen varsın';
  return <button type="button" className="biz" onClick={() => g.go({ tab: 'biz', biz: b.id, bizTab: 'is' })}>
    <Img id={bizArt(b.sector, b.level)} size={84} />
    <span><b>{b.name}</b><small>{TIERS[tierOf(b.level)]}, adım {stepOf(b.level)}/5, {districtOf(b.districtId).district.name}</small><Stars n={b.satisfaction} /><small>{st}</small></span><ChevronRight aria-hidden="true" />
  </button>;
}
const Quest = () => {
  const g = useGame(); const q = g.s.quests[0];
  if (!q) return null;
  const done = q.progress >= q.target, m = q.counter === 'sales';
  return <div className="card quest"><div><Img id="i17" size={44} /><p><b>{q.title}</b><small>{m ? `${money(q.progress)} / ${money(q.target)}` : `${q.progress} / ${q.target}`}. Ödül: {q.exp} deneyim{q.cash ? ` ve ${money(q.cash)}` : ''}</small></p></div>
    {done ? <Btn kind="gold" busy={!!g.busy} onClick={() => g.act('claimQuest', { questId: q.id }, `Ödül alındı: ${q.exp} deneyim${q.cash ? ` ve ${money(q.cash)}` : ''}`)}>Ödülü al</Btn> : <Bar label="Görev ilerlemesi" v={q.progress / q.target} />}</div>;
};
export function Home() {
  const g = useGame(), { s } = g; useTick(5000);
  const { v } = useAsync(() => api.report(null, 7), [s.player.salesTotal]);
  const days = Array.from({ length: 7 }, (_, i) => dayOf(s.serverNow - (6 - i) * 86_400_000));
  const net = days.map((d) => (v ?? []).filter((x) => x.day === d).reduce((a, x) => a + x.profit - x.extra, 0));
  const max = Math.max(1, ...net.map(Math.abs));
  const now = g.now();
  const al = s.businesses.flatMap((b) => alerts(b, now).map((a) => ({ ...a, b }))).slice(0, 3);
  const manual = s.businesses.find((b) => b.opensAt <= now && !b.staff.some((x) => x.role === 'kasa'));
  const next = FEATURES.find((f) => f.level > s.player.level && f.ready) ?? FEATURES.find((f) => f.level > s.player.level);
  const show = s.businesses.slice(0, 5);
  const quick: { icon: string; name: string; to?: Route; f?: string }[] = [
    { icon: 'i04', name: 'Personel', f: 'staff', to: { tab: 'biz', biz: s.businesses[0].id, bizTab: 'kadro' } }, { icon: 'i19', name: 'Finans', to: { tab: 'biz', biz: s.businesses[0].id, bizTab: 'finans' } },
    { icon: 'i18', name: 'Görevler', f: 'daily' }, { icon: 'i07', name: 'Banka', f: 'bank' }, { icon: 'i08', name: 'Siparişler', f: 'orders' }, { icon: 'i05', name: 'Fabrika', f: 'factory' },
  ];
  return <section className="page home">
    <div className={`street n${show.length}`}><Skyline />{show.map((b) => <button type="button" key={b.id} onClick={() => g.go({ tab: 'biz', biz: b.id, bizTab: 'is' })} aria-label={b.name}><Img id={bizArt(b.sector, b.level)} /><span>{b.name}</span></button>)}</div>
    <div className="card profit"><div><span>Bugünkü net kâr</span><strong className={net[6] < 0 ? 'bad' : ''}>{money(net[6])}</strong></div>
      <div className="mini" role="img" aria-label={`Son 7 gün net kâr: ${net.map(money).join(', ')}`}>{net.map((x, i) => <i key={i} className={x < 0 ? 'neg' : i === 6 ? 'today' : ''} style={{ height: `${Math.max(4, (Math.abs(x) / max) * 100)}%` }} />)}</div></div>
    {manual && <button type="button" className="card cta" onClick={() => g.go({ tab: 'biz', biz: manual.id, bizTab: 'is' })}><span><b>{num(Math.floor(liveQueue(manual, now, s.serverNow)))} müşteri bekliyor</b><small>{manual.name}. Kasiyerin yok, hizmeti sen veriyorsun.</small></span><ChevronRight /></button>}
    {al.map((a, i) => <button type="button" key={i} className="alert" onClick={() => g.go({ tab: 'biz', biz: a.b.id, bizTab: a.tab })}><AlertTriangle size={20} /><span>{a.b.name}: {a.text}</span><ChevronRight size={18} /></button>)}
    <Quest />
    {next && <div className="card goal"><p><b>Sıradaki hedef: seviye {next.level}</b><small>{next.name} açılır{next.ready ? '' : ' (bu sürümde henüz yok)'}</small></p><small>{num(s.player.expInto)} / {num(s.player.expNeed)} deneyim</small><Bar label="Seviye ilerlemesi" v={s.player.expInto / s.player.expNeed} /></div>}
    <h2>İşletmelerim</h2>{s.businesses.map((b) => <BizRow key={b.id} b={b} />)}
    <h2>Kısayollar</h2>
    <div className="grid">{quick.map((q) => { const f = FEATURES.find((x) => x.id === q.f); const locked = f && (s.player.level < f.level || !f.ready);
      return <button type="button" key={q.name} className={locked ? 'locked' : ''} onClick={() => (locked ? g.sheet(<Locked id={f.id} />) : g.go(q.to!))}><Img id={q.icon} size={54} /><b>{q.name}</b>{locked && <small><Lock size={12} /> {s.player.level < f.level ? `Seviye ${f.level}` : 'Hazırlanıyor'}</small>}</button>; })}</div>
  </section>;
}
export function Locked({ id }: { id: string }) {
  const g = useGame(); const f = FEATURES.find((x) => x.id === id)!; const lv = g.s.player.level;
  return <div className="lock"><Img id="i21" size={80} /><h2>{f.name}</h2><p>{f.info}</p>
    {lv < f.level ? <><p><b>Seviye {at(f.level)} açılır.</b> Şu an seviye {lv}.</p><Bar label="Seviye ilerlemesi" v={(lv - 1 + g.s.player.expInto / g.s.player.expNeed) / (f.level - 1)} /></> : <p><b>Seviyen yetiyor.</b></p>}
    {!f.ready && <p className="note">Bu bölüm bu sürümde henüz oynanamıyor. Sonraki geliştirme aşamalarında eklenecek.</p>}</div>;
}
export const LockedPage = ({ id, title }: { id: string; title: string }) => <Page title={title}><Locked id={id} /></Page>;
export function Businesses() {
  const g = useGame(), { s } = g; useTick(5000);
  const lv = s.player.level;
  return <Page title="İşletmeler"><p className="sub">{s.businesses.length} / {s.player.maxBusinesses} işletme. Toplam ciro {short(s.player.salesTotal)}.</p>
    {s.businesses.map((b) => <BizRow key={b.id} b={b} />)}
    <Btn kind="plain" onClick={() => g.go({ tab: 'biz', page: 'new' })}>{lv < 6 ? <><Lock size={16} /> Yeni işletme, seviye 6</> : 'Yeni işletme aç'}</Btn></Page>;
}
/** Özgün, hafif şehir silueti. */
const Skyline = () => <svg viewBox="0 0 430 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="#16304a"><path d="M0 150V84h26V60h30v30h18V44h34v50h20V70h28v24h16V30h12V18h6v12h12v64h22V62h34v28h18V48h30v46h20V74h32v20h16V56h28v28h28v66z" /></g><g fill="#f2cf83" opacity=".8">{Array.from({ length: 34 }, (_, i) => <rect key={i} x={(i * 47) % 424} y={74 + ((i * 29) % 58)} width="3" height="4" />)}</g></svg>;
