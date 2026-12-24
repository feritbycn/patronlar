import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, GraduationCap, PackagePlus, Sparkles, UserMinus } from 'lucide-react';
import {
  BILL_KEYS, COST_KEYS, EFF, MANUAL_MS, MAX_BIZ_LEVEL, ROLES, SLOTS, STAR_LEVEL, TRAIN_H, dayOf, districtOf, hireCost, managersNeeded, manualBatch, roleLevel,
  productCost, UPGRADE_CANCEL_REFUND, rentPerHour, revenueCap, sectorOf, stepOf, tierOf, trainCost, upgradeInfo, wagePerHour, HOUR, type JobType, type Role,
} from '@ps/game';
import { api } from './api.ts';
import { LiveScene, roleName as roleIn, work } from './Scene.tsx';
import { onGain, useGame, useHeld, useTick, type Biz, type BizTab } from './ctx.tsx';
import { date, dur, money, num, pct, perH, productName, short, tierName } from './fmt.ts';
import { place, t, tx } from './i18n.ts';
import { zoneName } from './Start.tsx';
import { Bar, Btn, Confirm, Countdown, Img, Page, Row, Stars, Stepper, Timer, bizArt, liveQueue, useAsync } from './ui.tsx';

const TABS: BizTab[] = ['is', 'stok', 'kadro', 'gelistir', 'finans'];
export function BusinessPage({ b, tab }: { b: Biz; tab: BizTab }) {
  const g = useGame();
  return <Page title={b.name} back tight>
    <nav className="tabs" aria-label={t('tab.nav')}>{TABS.map((k) => <button type="button" key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => g.go({ tab: 'biz', biz: b.id, bizTab: k })}>{t('tab.' + k)}</button>)}</nav>
    {b.opensAt > g.now() && <div className="card"><p><b>{tx('biz.opensIn', { t: <Countdown end={b.opensAt} /> })}</b><small>{t('biz.opensInfo')}</small></p></div>}
    {tab === 'is' && <Work b={b} />}{tab === 'stok' && <Stock b={b} />}{tab === 'kadro' && <Staff b={b} />}{tab === 'gelistir' && <Upgrade b={b} />}{tab === 'finans' && <Finance b={b} />}
  </Page>;
}

function Work({ b }: { b: Biz }) {
  const g = useGame(); useTick(250);
  const s = sectorOf(b.sector), now = g.now(), late = useHeld()[b.id] ?? { c: 0, p: 0 }, q = Math.min(b.queueCap, liveQueue(b, now, g.s.serverNow) + late.c), open = b.opensAt <= now;
  const shelf = b.stock.reduce((a, l) => a + l.shelf, 0), cap = b.stock.reduce((a, l) => a + l.shelfCap, 0), depot = b.stock.reduce((a, l) => a + l.depot, 0);
  const has = (r: Role) => b.staff.some((x) => x.role === r), batch = manualBatch(b.level), full = b.stock.every((l) => l.shelf >= l.shelfCap || l.depot === 0), clean = b.clean > 0.95;
  // Bugünün sonucu sunucu raporundan gelir; aradaki onaylı kazançlar üstüne eklenir.
  const [min, setMin] = useState(0), { v: rep } = useAsync(() => api.report(b.id, 1), [b.id, min]), [plus, setPlus] = useState({ c: 0, p: 0 });
  useEffect(() => { const i = setInterval(() => { if (!document.hidden) setMin((x) => x + 1); }, 60_000); return () => clearInterval(i); }, []);
  useEffect(() => { setPlus({ c: 0, p: 0 }); }, [rep]);
  useEffect(() => onGain((n) => { if (n.businessId === b.id) setPlus((x) => ({ c: x.c + n.customers, p: x.p + n.profit })); }), [b.id]);
  const day = rep?.[0], net = (day ? day.profit - day.extra : 0) + plus.p - late.p;
  const jobBtn = (type: JobType, icon: ReactNode, label: string, sub: string, off: boolean, max = 1) => {
    const l = g.s.jobs.filter((j) => j.businessId === b.id && j.type === type && j.endAt > now), j = l[0], p = j ? Math.min(1, (now - j.startAt) / (j.endAt - j.startAt)) : 0;
    return <button type="button" className={`job ${type}`} disabled={!open || off} aria-busy={l.length >= max} onClick={() => work[type](g, b)}><i style={{ transform: `scaleX(${p})` }} />{icon}<span><b>{label}</b><small>{sub}</small></span></button>;
  };
  const cell = (k: string, v: ReactNode, tone = '') => <div><small>{k}</small><b className={tone}>{v}</b></div>;
  return <>
    <LiveScene b={b} />
    <div className="stats">{cell(t('sc.waiting'), <bdi dir="ltr">{num(Math.floor(q))} / {num(b.queueCap)}</bdi>, q >= b.queueCap - 0.5 ? 'warn' : '')}{cell(t('sc.served'), num(Math.max(0, (day?.customers ?? 0) + plus.c - late.c)))}{cell(t('sc.shelf'), pct(cap ? shelf / cap : 0), shelf < cap * 0.15 ? 'bad' : '')}{cell(t('sc.net1'), short(net), net < 0 ? 'bad' : 'good')}{cell(t('sc.staff'), <bdi dir="ltr">{b.heads} / {b.slots}</bdi>)}{cell(t('sc.clean'), pct(b.clean), b.clean < 0.5 ? 'warn' : '')}</div>
    {b.upgrade && <Timer start={b.upgrade.startAt} end={b.upgrade.endAt} label={t('work.upgrading')} />}
    <div className="jobs">
      {jobBtn('serve', <Img id="i06" size={44} />, batch > 1 ? t('work.serveN', { n: batch }) : t('work.serve'), shelf < 1 ? t('work.needShelf') : q < 1 ? t('work.needCust') : b.registers > 1 ? t('work.regs', { n: b.registers }) : has('kasa') ? t('work.help', { t: dur(MANUAL_MS.serve) }) : t('work.takes', { t: dur(MANUAL_MS.serve) }), q < 1 || shelf < 1, b.registers)}
      {jobBtn('shelve', <Img id="i10" size={36} />, t('work.shelve'), depot < 1 ? t('work.needStock') : full ? t('work.shelfFull') : t('work.takes', { t: dur(MANUAL_MS.shelve) }), depot < 1 || full)}
      {jobBtn('clean', <Sparkles size={30} aria-hidden="true" />, t('work.clean'), clean ? t('work.isClean') : t('work.takes', { t: dur(MANUAL_MS.clean) }), clean)}
    </div>
    <h2>{t('work.shelves')}</h2><div className="card">{b.stock.map((l) => { const p = s.products.find((x) => x.id === l.product)!; const v = l.shelf / l.shelfCap; return <div className="shelf" key={l.product}><Row k={productName(b.sector, p.id)} v={`${num(l.shelf)} / ${num(l.shelfCap)}`} sub={t('work.shelfSub', { price: money(p.price), n: num(l.depot) })} /><Bar label={`${productName(b.sector, p.id)}: ${t('work.shelves')}`} v={v} tone={v < 0.15 ? 'red' : 'green'} /></div>; })}</div>
    <h2>{t('work.status')}</h2><div className="card">
      <Row k={t('work.happy')} v={<Stars n={b.satisfaction} size={16} />} sub={t('work.happySub')} />
      <Row k={t('work.capacity')} v={t('work.custH', { n: num(Math.round(b.serveRate)) })} sub={t('work.demandH', { n: num(Math.round(b.demandRate)) })} tone={b.serveRate < b.demandRate * 0.8 ? 'warn' : ''} />
      <Row k={t('work.offline')} v={b.offlineMs ? dur(b.offlineMs) : t('c.none')} sub={b.offlineMs ? (b.offlineMs < 12 * HOUR ? t('work.offMore') : t('work.offStock')) : t('work.offNone')} />
      <Row k={t('work.place')} v={`${zoneName(districtOf(b.districtId).district)}, ${place(districtOf(b.districtId).city)}`} />
    </div></>;
}

function Stock({ b }: { b: Biz }) {
  const g = useGame(); const s = sectorOf(b.sector);
  const [h, setH] = useState(6);
  const buyer = b.staff.some((x) => x.role === 'satinalma');
  const items = s.products.map((p) => { const l = b.stock.find((x) => x.product === p.id)!; const inc = b.orders.reduce((a, o) => a + (o.product === p.id ? o.qty : 0), 0);
    return { p, l, inc, qty: Math.max(0, Math.min(l.depotCap - l.depot - inc, Math.ceil((l.depotCap * h) / 12) - l.depot - inc)) }; });
  const total = items.reduce((a, i) => a + i.qty * productCost(s, i.p), 0), res = Math.min(total, b.reserves.urun), cash = total - res, poor = cash > g.s.balances.usd;
  return <>
    <h2>{t('st.depot')}</h2><div className="card">{items.map(({ p, l, inc }) => <div className="shelf" key={p.id}><Row k={productName(b.sector, p.id)} v={`${num(l.depot)} / ${num(l.depotCap)}`} sub={`${t('st.prices', { buy: money(productCost(s, p)), sell: money(p.price) })}${inc ? ` · ${t('st.coming', { n: num(inc) })}` : ''}`} /><Bar label={`${productName(b.sector, p.id)}: ${t('st.depot')}`} v={l.depot / l.depotCap} tone={l.depot / l.depotCap < 0.08 ? 'red' : 'green'} /></div>)}</div>
    {b.orders.length > 0 && <><h2>{t('st.orders')}</h2><div className="card">{b.orders.map((o) => <Row key={o.id} k={`${productName(b.sector, o.product)} · ${t('st.pcs', { n: num(o.qty) })}`} v={<Countdown end={o.arriveAt} />} />)}</div></>}
    <h2>{t('st.order')}</h2>
    <div className="seg" role="group" aria-label={t('st.hours')}>{[3, 6, 12].map((x) => <button type="button" key={x} aria-pressed={h === x} onClick={() => setH(x)}>{x === 12 ? t('st.fill') : dur(x * HOUR)}</button>)}</div>
    <div className="card">{items.map((i) => <Row key={i.p.id} k={productName(b.sector, i.p.id)} v={i.qty ? t('st.pcs', { n: num(i.qty) }) : t('st.enough')} />)}<hr /><Row k={t('c.total')} v={money(total)} /><Row k={t('st.fromRes')} v={money(res)} sub={t('st.fromResSub')} /><Row k={t('c.fromCash')} v={money(cash)} sub={t('st.cashSub')} tone={poor ? 'bad' : ''} /></div>
    <Btn disabled={!total || poor} why={total ? `${t('err.short', { v: money(cash - g.s.balances.usd) })} ${t('st.lessItems')}` : t('st.fullAlready')} busy={!!g.busy} onClick={() => g.act('order', { businessId: b.id, items: items.filter((i) => i.qty).map((i) => ({ product: i.p.id, qty: i.qty })) }, t('st.sent', { t: dur(b.leadMs) }))}><PackagePlus size={18} /> {total ? t('st.buyV', { v: money(total) }) : t('st.buy')}</Btn>
    <div className="card"><label className="switch"><span><b>{t('st.auto')}</b><small>{buyer ? t('st.autoOn') : t('st.autoOff')}</small></span><input type="checkbox" role="switch" checked={b.autoOrder} onChange={(e) => g.act('setAutoOrder', { businessId: b.id, on: e.target.checked })} /></label></div>
  </>;
}

const ROLE: Record<Role, string> = { kasa: 's01', reyon: 's03', temizlik: 's17', satinalma: 's11', mudur: 's04' };
const roleName = (r: Role, b?: Biz) => (b ? roleIn(r, b.sector) : t('role.' + r));
function Staff({ b }: { b: Biz }) {
  const g = useGame(), s = sectorOf(b.sector), lv = g.s.player.level;
  const bakers: Partial<Record<Role, string>> = b.sector === 'kafe' ? { reyon: 's06' } : b.sector === 'market' ? {} : { reyon: 's05' };
  return <>
    <div className="card"><Row k={t('hr.staff')} v={`${b.heads} / ${b.slots}`} sub={t('hr.wages', { v: perH(money(b.wageRate)) })} /><Bar label={t('hr.staff')} v={b.heads / b.slots} /></div>
    {ROLES.map((r) => { const gs = b.staff.filter((x) => x.role === r), tr = b.trainings.filter((x) => x.role === r); const full = b.heads >= b.slots, need = roleLevel(r);
      return <div className="card role" key={r}><div className="who"><Img id={bakers[r] ?? ROLE[r]} size={72} /><p><b>{roleName(r, b)}</b><small>{t(`role.${r}.info`, { v: pct(0.1) })}</small>{r === 'mudur' && <small>{t('hr.managers', { n: managersNeeded(b.level) })}</small>}</p></div>
        {gs.map((x) => <div className="grp" key={x.stars}><span><b>{t('hr.people', { n: x.count })}</b> <Stars n={x.stars} /><small>{t('hr.eff', { v: pct(EFF[x.stars]) })} · {t('hr.each', { v: perH(money(wagePerHour(s, b.level, r, x.stars))) })}</small></span>
          {x.stars < 5 && <button type="button" className="ic" aria-label={t('hr.trainA', { role: roleName(r, b) })} onClick={() => g.sheet(<Train b={b} r={r} stars={x.stars} max={x.count} />)}><GraduationCap /></button>}
          <button type="button" className="ic" aria-label={t('hr.fireA', { role: roleName(r, b) })} onClick={() => g.sheet(<Fire b={b} r={r} stars={x.stars} max={x.count} />)}><UserMinus /></button></div>)}
        {tr.map((x) => <div className="grp" key={x.id}><span><b>{t('hr.training', { n: x.count })}</b><small><Stars n={x.toStars} size={12} /> <Countdown end={x.endAt} /></small></span></div>)}
        <Btn kind="plain" disabled={lv < need || full || b.opensAt > g.now()} why={lv < need ? t('hr.lock', { n: need }) : full ? undefined : t('hr.afterOpen')} onClick={() => g.sheet(<Hire b={b} r={r} />)}>{full && lv >= need ? t('hr.full') : t('hr.hire')}</Btn></div>; })}
  </>;
}
function Hire({ b, r }: { b: Biz; r: Role }) {
  const g = useGame(), s = sectorOf(b.sector), lv = g.s.player.level;
  const [stars, setStars] = useState(lv >= 5 ? 3 : 2), [n, setN] = useState(1);
  const one = hireCost(s, b.level, r, stars), cost = one * n, free = b.slots - b.heads;
  return <Confirm title={t('hr.hireT', { role: roleName(r, b) })} yes={t('c.pay', { v: money(cost) })} act="hire" body={{ businessId: b.id, role: r, stars, count: n }} done={t('hr.hired', { role: roleName(r, b) })} disabled={cost > g.s.balances.usd} why={t('err.short', { v: money(cost - g.s.balances.usd) })}>
    <div className="opts stars5">{[1, 2, 3, 4, 5].map((x) => { const no = lv < STAR_LEVEL[x]; return <button type="button" key={x} disabled={no} aria-pressed={stars === x} onClick={() => setStars(x)}><Stars n={x} size={12} /><span>{no ? t('c.levelN', { n: STAR_LEVEL[x] }) : t('hr.eff', { v: pct(EFF[x]) })}</span></button>; })}</div>
    <Stepper label={t('hr.count')} v={n} set={setN} max={free} />
    <Row k={t('hr.fee')} v={money(cost)} sub={t('hr.once')} /><Row k={t('hr.wage')} v={perH(money(wagePerHour(s, b.level, r, stars) * n))} sub={t('hr.wageSub')} /></Confirm>;
}
function Train({ b, r, stars, max }: { b: Biz; r: Role; stars: number; max: number }) {
  const g = useGame(), [n, setN] = useState(1); const cost = trainCost(sectorOf(b.sector), b.level, r, stars) * n, f = Math.min(b.fund, cost), c = cost - f;
  return <Confirm title={t('hr.trainT', { role: roleName(r, b) })} yes={t('hr.trainYes')} act="train" body={{ businessId: b.id, role: r, stars, count: n }} done={t('hr.trainDone')} disabled={c > g.s.balances.usd} why={t('err.short', { v: money(c - g.s.balances.usd) })}>
    <p className="center"><Stars n={stars} size={18} /> <ArrowRight size={18} className="flip" /> <Stars n={stars + 1} size={18} /></p><Stepper label={t('hr.count')} v={n} set={setN} max={max} />
    <Row k={t('c.time')} v={dur(TRAIN_H[stars] * HOUR)} sub={t('hr.trainSub')} /><Row k={t('hr.fromFund')} v={money(f)} /><Row k={t('c.fromCash')} v={money(c)} /></Confirm>;
}
function Fire({ b, r, stars, max }: { b: Biz; r: Role; stars: number; max: number }) {
  const [n, setN] = useState(1);
  return <Confirm title={t('hr.fireT', { role: roleName(r, b) })} yes={t('hr.fireYes', { n })} kind="bad" act="fire" body={{ businessId: b.id, role: r, stars, count: n }} done={t('hr.fired')}><p>{t('hr.fireInfo')}</p><Stepper label={t('hr.count')} v={n} set={setN} max={max} /></Confirm>;
}

function Upgrade({ b }: { b: Biz }) {
  const g = useGame(), s = sectorOf(b.sector), u = upgradeInfo(s, b.level), lv = g.s.player.level;
  if (b.upgrade) return <><div className="scene up"><Img id={bizArt(b.sector, b.upgrade.to)} /></div><Timer start={b.upgrade.startAt} end={b.upgrade.endAt} label={t('biz.step', { tier: tierName(tierOf(b.upgrade.to)), n: stepOf(b.upgrade.to) })} /><p>{t('up.running')}</p>
    <Btn kind="plain" onClick={() => g.sheet(<Confirm title={t('up.cancelQ')} yes={t('up.cancelYes')} kind="bad" act="cancelUpgrade" body={{ businessId: b.id }} done={t('up.cancelled')}><Row k={t('up.paid')} v={money(b.upgrade!.cost)} /><Row k={t('up.refund', { v: pct(UPGRADE_CANCEL_REFUND) })} v={money(Math.floor(b.upgrade!.cost * UPGRADE_CANCEL_REFUND))} /></Confirm>)}>{t('up.cancel')}</Btn></>;
  if (!u) return <div className="lock"><Img id="r11" size={96} /><h2>{t('up.max')}</h2><p>{t('up.maxInfo', { n: MAX_BIZ_LEVEL })}</p></div>;
  const need = lv < u.playerLevel, poor = g.s.balances.usd < u.cost, tierUp = tierOf(u.to) > tierOf(b.level);
  const cmp = (k: string, a: string, c: string, up = false) => <div className="cmp"><span>{k}</span><b>{a}</b><ArrowRight size={16} aria-hidden="true" className="flip" /><b className={up && a !== c ? 'good' : ''}>{c}</b></div>;
  const gain = (revenueCap(s, u.to) - revenueCap(s, b.level)) * 0.2;
  return <>
    <div className="ba"><figure><Img id={bizArt(b.sector, b.level)} /><figcaption>{tierName(tierOf(b.level))}<small>{t('up.step', { n: stepOf(b.level) })}</small></figcaption></figure><ArrowRight aria-hidden="true" className="flip" /><figure className="new"><Img id={bizArt(b.sector, u.to)} /><figcaption>{tierName(tierOf(u.to))}<small>{t('up.step', { n: stepOf(u.to) })}</small></figcaption></figure></div>
    <div className="card">{cmp(t('up.rev'), perH(short(b.revenueCap)), perH(short(Math.round(revenueCap(s, u.to)))), true)}{cmp(t('up.slots'), num(b.slots), num(SLOTS[u.to - 1]), true)}{cmp(t('cost.kira'), perH(money(b.rentRate)), perH(money(rentPerHour(s, u.to, b.rentCoef))))}{cmp(t('up.margin'), pct(0.2), pct(0.2))}</div>
    <div className="card"><Row k={t('up.cost')} v={money(u.cost)} tone={poor ? 'bad' : ''} /><Row k={t('c.time')} v={dur(u.ms)} /><Row k={t('up.payback')} v={t('up.openHours', { n: num(Math.ceil(u.cost / gain)) })} sub={t('up.paybackSub')} /></div>
    <Btn disabled={need || poor} why={need ? `${t('lock.at', { n: u.playerLevel })} ${t('lock.now', { n: lv })}` : t('err.short', { v: money(u.cost - g.s.balances.usd) })} onClick={() => g.sheet(<Confirm title={tierUp ? t('up.toTier', { tier: tierName(tierOf(u.to)) }) : t('up.title')} yes={t('c.pay', { v: money(u.cost) })} act="upgrade" body={{ businessId: b.id }} done={t('up.started')}><Row k={t('up.cost')} v={money(u.cost)} /><Row k={t('c.time')} v={dur(u.ms)} /><Row k={t('c.left')} v={money(g.s.balances.usd - u.cost)} /><p className="note">{t('up.note', { v: pct(UPGRADE_CANCEL_REFUND) })}</p></Confirm>)}>{t('up.go', { v: money(u.cost) })}</Btn></>;
}

function Finance({ b }: { b: Biz }) {
  const g = useGame(), s = sectorOf(b.sector), [n, setN] = useState(7);
  const { v, bad } = useAsync(() => api.report(b.id, n), [b.id, n, b.totalRevenue]);
  const days = Array.from({ length: n }, (_, i) => dayOf(g.s.serverNow - (n - 1 - i) * 86_400_000));
  const at = (d: string) => v?.find((x) => x.day === d);
  const net = days.map((d) => { const x = at(d); return x ? x.profit - x.extra : 0; });
  const sum = (k: 'revenue' | 'profit' | 'extra' | 'rent' | 'wages' | 'customers' | 'lost' | 'fund') => (v ?? []).reduce((a, x) => a + x[k], 0);
  const rev = sum('revenue'), pro = sum('profit'), ext = sum('extra'), max = Math.max(1, ...net.map(Math.abs));
  const bills = BILL_KEYS.reduce((a, k) => a + b.reserves[k], 0);
  if (bad) return <p className="err">{t('fin.bad')}</p>;
  return <>
    <div className="seg" role="group" aria-label={t('fin.period')}>{[1, 7, 30].map((x) => <button type="button" key={x} aria-pressed={n === x} onClick={() => setN(x)}>{x === 1 ? t('fin.today') : dur(x * 24 * HOUR)}</button>)}</div>
    <div className="card fin"><span>{t('fin.net')}</span><strong className={pro - ext < 0 ? 'bad' : ''}>{money(pro - ext)}</strong><small>{rev ? t('fin.ratio', { v: pct((pro - ext) / rev, 1), n: pct(0.2) }) : t('fin.none')}</small>
      {n > 1 && <div className="chart" role="img" aria-label={t('fin.daily')}>{net.map((x, i) => <div key={i}>{(n === 7 && x !== 0) && <span>{short(Math.trunc(x / 100) * 100)}</span>}<i className={x < 0 ? 'neg' : ''} style={{ height: `${Math.max(x ? 3 : 1, (Math.abs(x) / max) * 76)}%` }} />{(n === 7 || i % 7 === 1) && <small>{Number(days[i].slice(8))}</small>}</div>)}</div>}</div>
    <div className="card"><Row k={t('fin.revenue')} v={money(rev)} sub={t('fin.cust', { n: num(sum('customers')), lost: num(sum('lost')) })} /><Row k={t('fin.must')} v={money(-(rev - pro))} sub={t('fin.mustSub', { v: pct(0.8) })} />{ext > 0 && <Row k={t('fin.over')} v={money(-ext)} sub={t('fin.overSub')} tone="bad" />}<hr /><Row k={t('fin.net')} v={money(pro - ext)} tone={pro - ext < 0 ? 'bad' : 'good'} />
      {sum('fund') > 0 && <Row k={t('fin.fundPaid')} v={money(sum('fund'))} />}</div>
    {b.gap > 0 && <div className="alert static"><span>{t('fin.gap', { v: money(b.gap) })}</span></div>}
    <h2>{t('fin.reserves')}</h2><div className="card"><Row k={t('fin.rProduct')} v={money(b.reserves.urun)} sub={t('fin.rProductSub')} /><Row k={t('fin.rRent')} v={money(b.reserves.kira + b.payable.kira)} sub={t('fin.due', { date: date(b.rentDueAt) })} /><Row k={t('fin.rWage')} v={money(b.reserves.personel + b.payable.personel)} sub={t('fin.due', { date: date(b.wageDueAt) })} /><Row k={t('fin.rBills')} v={money(bills)} sub={t('fin.rBillsSub')} /><Row k={t('fin.fund')} v={money(b.fund)} sub={t('fin.fundSub')} /></div>
    <h2>{t('fin.split', { v: money(1000_00) })}</h2><div className="card">{COST_KEYS.map((k) => <Row key={k} k={t('cost.' + k)} v={money(s.shares[k] * 100)} />)}<hr /><Row k={t('fin.net')} v={money(200_00)} tone="good" /></div></>;
}
