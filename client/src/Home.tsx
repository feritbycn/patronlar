import { AlertTriangle, ChevronRight, Lock } from 'lucide-react';
import { FEATURES, cityOf, dayOf, districtOf, stepOf, tierOf } from '@ps/game';
import { api } from './api.ts';
import { useGame, useTick, type Biz, type BizTab, type Route } from './ctx.tsx';
import { featInfo, featName, join, money, num, productName, questTitle, short, tierName } from './fmt.ts';
import { place, t, tx } from './i18n.ts';
import { Flag, Sponsors } from './Places.tsx';
import { zoneName } from './Start.tsx';
import { Bar, Btn, Countdown, Img, Page, Stars, bizArt, liveQueue, useAsync } from './ui.tsx';

export function alerts(b: Biz, now: number): { text: string; tab: BizTab }[] {
  const a: { text: string; tab: BizTab }[] = [];
  if (b.opensAt > now) return a;
  const has = (r: string) => b.staff.some((g) => g.role === r);
  if (b.suspended) a.push({ text: t('al.debt'), tab: 'finans' });
  if (b.stock.every((l) => l.shelf + l.depot === 0) && !b.orders.length) a.push({ text: t('al.empty'), tab: 'stok' });
  else {
    const low = b.stock.filter((l) => l.depot < l.depotCap * 0.08 && !b.orders.some((o) => o.product === l.product));
    if (low.length) a.push({ text: t('al.low', { what: join(low.map((l) => productName(b.sector, l.product))) }), tab: 'stok' });
  }
  if (!has('reyon') && b.stock.some((l) => l.shelf < l.shelfCap * 0.1 && l.depot > 0)) a.push({ text: t('al.shelf'), tab: 'is' });
  return a;
}
export function BizRow({ b }: { b: Biz }) {
  const g = useGame(); const now = g.now();
  const al = alerts(b, now)[0];
  const st = b.opensAt > now ? tx('biz.opensIn', { t: <Countdown end={b.opensAt} /> }) : b.upgrade ? tx('biz.upgrading', { t: <Countdown end={b.upgrade.endAt} /> }) : al ? <span className="warn">{al.text}</span> : b.staff.some((x) => x.role === 'kasa') ? t('biz.cashier') : t('biz.you');
  return <button type="button" className="biz" onClick={() => g.go({ tab: 'biz', biz: b.id, bizTab: 'is' })}>
    <Img id={bizArt(b.sector, b.level)} size={84} />
    <span><b>{b.name}</b><small>{t('biz.step', { tier: tierName(tierOf(b.level)), n: stepOf(b.level) })} · {zoneName(districtOf(b.districtId).district)}, {place(cityOf(b.cityId))}</small><Stars n={b.satisfaction} /><small>{st}</small></span><ChevronRight aria-hidden="true" className="flip" />
  </button>;
}
const Quest = () => {
  const g = useGame(); const q = g.s.quests[0];
  if (!q) return null;
  const done = q.progress >= q.target, m = q.counter === 'sales', reward = join([t('c.nExp', { n: num(q.exp) }), ...(q.cash ? [money(q.cash)] : [])]);
  return <div className="card quest"><div><Img id="i17" size={44} /><p><b>{questTitle(q)}</b><small>{m ? `${money(q.progress)} / ${money(q.target)}` : `${q.progress} / ${q.target}`} · {t('q.reward', { v: reward })}</small></p></div>
    {done ? <Btn kind="gold" busy={!!g.busy} onClick={() => g.act('claimQuest', { questId: q.id }, t('q.got', { v: reward }))}>{t('q.claim')}</Btn> : <Bar label={t('q.bar')} v={q.progress / q.target} />}</div>;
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
    { icon: 'i04', name: t('tab.kadro'), f: 'staff', to: { tab: 'biz', biz: s.businesses[0].id, bizTab: 'kadro' } }, { icon: 'i19', name: t('tab.finans'), to: { tab: 'biz', biz: s.businesses[0].id, bizTab: 'finans' } },
    { icon: 'i18', name: t('home.quests'), f: 'daily' }, { icon: 'i07', name: t('home.bank'), f: 'bank' }, { icon: 'i08', name: t('home.orders'), f: 'orders' }, { icon: 'i05', name: t('home.factory'), f: 'factory' },
  ];
  return <section className="page home">
    <div className={`street n${show.length}`}><Skyline />{show.map((b) => <button type="button" key={b.id} onClick={() => g.go({ tab: 'biz', biz: b.id, bizTab: 'is' })} aria-label={b.name}><Img id={bizArt(b.sector, b.level)} /><span>{b.name}</span></button>)}</div>
    <div className="card profit"><div><span>{t('home.today')}</span><strong className={net[6] < 0 ? 'bad' : ''}>{money(net[6])}</strong></div>
      <div className="mini" role="img" aria-label={`${t('home.week')}: ${net.map(money).join(', ')}`}>{net.map((x, i) => <i key={i} className={x < 0 ? 'neg' : i === 6 ? 'today' : ''} style={{ height: `${Math.max(4, (Math.abs(x) / max) * 100)}%` }} />)}</div></div>
    {manual && <button type="button" className="card cta" onClick={() => g.go({ tab: 'biz', biz: manual.id, bizTab: 'is' })}><span><b>{t('work.waiting', { n: num(Math.floor(liveQueue(manual, now, s.serverNow))) })}</b><small>{manual.name} · {t('home.noCashier')}</small></span><ChevronRight className="flip" /></button>}
    {al.map((a, i) => <button type="button" key={i} className="alert" onClick={() => g.go({ tab: 'biz', biz: a.b.id, bizTab: a.tab })}><AlertTriangle size={20} /><span>{a.b.name}: {a.text}</span><ChevronRight size={18} className="flip" /></button>)}
    <Quest />
    {next && <div className="card goal"><p><b>{t('home.next', { n: next.level })}</b><small>{featName(next)}{next.ready ? '' : ` · ${t('c.notYet')}`}</small></p><small>{t('c.nExp', { n: `${num(s.player.expInto)} / ${num(s.player.expNeed)}` })}</small><Bar label={t('c.levelBar')} v={s.player.expInto / s.player.expNeed} /></div>}
    <h2>{t('home.mine')}</h2>{s.businesses.map((b) => <BizRow key={b.id} b={b} />)}
    <button type="button" className="card mapcard" onClick={() => g.go({ tab: 'biz', page: 'map' })}><Flag id={s.player.countryId} size={48} /><span><b>{t('geo.map')}</b><small>{t('home.mapSub', { city: place(cityOf(s.player.cityId)) })}</small></span><ChevronRight className="flip" /></button>
    <Sponsors city={s.player.cityId} />
    <h2>{t('home.shortcuts')}</h2>
    <div className="grid">{quick.map((q) => { const f = FEATURES.find((x) => x.id === q.f); const locked = f && (s.player.level < f.level || !f.ready);
      return <button type="button" key={q.name} className={locked ? 'locked' : ''} onClick={() => (locked ? g.sheet(<Locked id={f.id} />) : g.go(q.to!))}><Img id={q.icon} size={54} /><b>{q.name}</b>{locked && <small><Lock size={12} /> {s.player.level < f.level ? t('c.levelN', { n: f.level }) : t('c.preparing')}</small>}</button>; })}</div>
  </section>;
}
export function Locked({ id }: { id: string }) {
  const g = useGame(); const f = FEATURES.find((x) => x.id === id)!; const lv = g.s.player.level;
  return <div className="lock"><Img id="i21" size={80} /><h2>{featName(f)}</h2><p>{featInfo(f)}</p>
    {lv < f.level ? <><p><b>{t('lock.at', { n: f.level })}</b> {t('lock.now', { n: lv })}</p><Bar label={t('c.levelBar')} v={(lv - 1 + g.s.player.expInto / g.s.player.expNeed) / (f.level - 1)} /></> : <p><b>{t('lock.enough')}</b></p>}
    {!f.ready && <p className="note">{t('lock.notYet')}</p>}</div>;
}
export const LockedPage = ({ id, title }: { id: string; title: string }) => <Page title={title}><Locked id={id} /></Page>;
export function Businesses() {
  const g = useGame(), { s } = g; useTick(5000);
  const lv = s.player.level, need = FEATURES.find((f) => f.id === 'branch')!.level;
  return <Page title={t('nav.biz')}><p className="sub">{t('biz.count', { n: s.businesses.length, max: s.player.maxBusinesses, v: short(s.player.salesTotal) })}</p>
    {s.businesses.map((b) => <BizRow key={b.id} b={b} />)}
    <Btn kind="plain" onClick={() => g.go({ tab: 'biz', page: 'new' })}>{lv < need ? <><Lock size={16} /> {t('biz.newLocked', { n: need })}</> : t('biz.new')}</Btn>
    <Btn kind="plain" onClick={() => g.go({ tab: 'biz', page: 'map' })}>{t('geo.openMap')}</Btn></Page>;
}
/** Özgün, hafif şehir silueti. */
const Skyline = () => <svg viewBox="0 0 430 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="#16304a"><path d="M0 150V84h26V60h30v30h18V44h34v50h20V70h28v24h16V30h12V18h6v12h12v64h22V62h34v28h18V48h30v46h20V74h32v20h16V56h28v28h28v66z" /></g><g fill="#f2cf83" opacity=".8">{Array.from({ length: 34 }, (_, i) => <rect key={i} x={(i * 47) % 424} y={74 + ((i * 29) % 58)} width="3" height="4" />)}</g></svg>;
