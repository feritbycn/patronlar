import { useEffect, useState } from 'react';
import { ArrowRight, GraduationCap, PackagePlus, UserMinus } from 'lucide-react';
import {
  BILL_KEYS, COST_KEYS, EFF, MAX_BIZ_LEVEL, ROLES, SLOTS, STAR_LEVEL, TIERS, TRAIN_H, dayOf, districtOf, hireCost, leadMs, managersNeeded, manualBatch,
  productCost, rentPerHour, revenueCap, sectorOf, stepOf, tierOf, trainCost, upgradeInfo, wagePerHour, HOUR, type Role,
} from '@ps/game';
import { api } from './api.ts';
import { useGame, useTick, type Biz, type BizTab } from './ctx.tsx';
import { at as atLv, date, dur, money, num, short } from './fmt.ts';
import { Bar, Btn, Confirm, Countdown, Img, Page, Row, Stars, Stepper, Timer, bizArt, liveQueue, useAsync } from './ui.tsx';

const TABS: [BizTab, string][] = [['is', 'İş'], ['stok', 'Stok'], ['kadro', 'Personel'], ['gelistir', 'Geliştir'], ['finans', 'Finans']];
export function BusinessPage({ b, tab }: { b: Biz; tab: BizTab }) {
  const g = useGame();
  return <Page title={b.name} back>
    <nav className="tabs" aria-label="İşletme bölümleri">{TABS.map(([k, n]) => <button type="button" key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => g.go({ tab: 'biz', biz: b.id, bizTab: k })}>{n}</button>)}</nav>
    {b.opensAt > g.now() && <div className="card"><p><b>Açılışa <Countdown end={b.opensAt} /> kaldı.</b><small>Açılıştan sonra satış ve personel alımı başlar.</small></p></div>}
    {tab === 'is' && <Work b={b} />}{tab === 'stok' && <Stock b={b} />}{tab === 'kadro' && <Staff b={b} />}{tab === 'gelistir' && <Upgrade b={b} />}{tab === 'finans' && <Finance b={b} />}
  </Page>;
}

function Work({ b }: { b: Biz }) {
  const g = useGame(); useTick(500);
  const s = sectorOf(b.sector), now = g.now(), job = g.s.job, mine = job?.businessId === b.id ? job : null;
  const q = liveQueue(b, now, g.s.serverNow), shown = Math.min(20, Math.round((q / b.queueCap) * Math.min(20, b.queueCap))), of = Math.min(20, b.queueCap);
  const [pop, setPop] = useState<{ k: number; v: number } | null>(null);
  const [last, setLast] = useState(g.s.job);
  useEffect(() => { if (last && last.type === 'serve' && last.businessId === b.id && g.s.job?.id !== last.id) setPop({ k: Date.now(), v: last.revenue }); setLast(g.s.job); }, [g.s.job?.id]);
  const shelf = b.stock.reduce((a, l) => a + l.shelf, 0), depot = b.stock.reduce((a, l) => a + l.depot, 0);
  const cash = b.staff.some((x) => x.role === 'kasa'), rey = b.staff.some((x) => x.role === 'reyon'), open = b.opensAt <= now;
  const batch = manualBatch(b.level);
  const jobBtn = (type: 'serve' | 'shelve', label: string, sub: string, off: boolean) => {
    const on = mine?.type === type;
    const p = on ? Math.min(1, (now - mine.startAt) / (mine.endAt - mine.startAt)) : 0;
    return <button type="button" className={`job ${type}`} disabled={!open || !!job || !!g.busy || off} onClick={() => g.act(type, { businessId: b.id })}>
      <i style={{ transform: `scaleX(${p})` }} /><Img id={type === 'serve' ? 'i06' : 'i10'} size={48} /><span><b>{on ? (type === 'serve' ? 'Hizmet veriliyor' : 'Raflar diziliyor') : label}</b><small>{on ? dur(mine.endAt - now) : sub}</small></span></button>;
  };
  return <>
    <div className="scene"><Img id={bizArt(b.sector, b.level)} alt={TIERS[tierOf(b.level)]} />{pop && <em key={pop.k} role="status">+{money(pop.v)} satış</em>}
      <div className="queue" role="img" aria-label={`${Math.floor(q)} müşteri bekliyor, en çok ${b.queueCap}`}>{Array.from({ length: of }, (_, i) => <i key={i} className={i < shown ? 'on' : ''} />)}</div>
      <p><b>{num(Math.floor(q))} müşteri bekliyor</b><small>{q >= b.queueCap - 0.5 ? 'Sıra dolu, yeni gelenler dönüyor' : `Saatte yaklaşık ${num(Math.round(b.demandRate))} müşteri geliyor`}</small></p></div>
    {b.upgrade && <Timer start={b.upgrade.startAt} end={b.upgrade.endAt} label="Geliştirme sürüyor" />}
    {jobBtn('serve', batch > 1 ? `${batch} müşteriye hizmet et` : 'Müşteriye hizmet et', shelf < 1 ? 'Raf boş, önce ürün diz' : q < 1 ? 'Müşteri bekleniyor' : cash ? 'Kasiyerine yardım et, 8 saniye' : '8 saniye sürer', q < 1 || shelf < 1)}
    {jobBtn('shelve', 'Depodan rafa ürün diz', depot < 1 ? 'Depo boş, ürün sipariş et'   : b.stock.every((l) => l.shelf >= l.shelfCap || l.depot === 0) ? 'Raflar dolu' : rey ? 'Reyon görevlin de diziyor, 10 saniye' : '10 saniye sürer', depot < 1 || b.stock.every((l) => l.shelf >= l.shelfCap || l.depot === 0))}
    <h2>Raflar</h2><div className="card">{b.stock.map((l) => { const p = s.products.find((x) => x.id === l.product)!; const v = l.shelf / l.shelfCap; return <div className="shelf" key={l.product}><Row k={p.name} v={`${num(l.shelf)} / ${num(l.shelfCap)}`} sub={`Satış ${money(p.price)}, depoda ${num(l.depot)}`} /><Bar label={`${p.name} raf doluluğu`} v={v} tone={v < 0.15 ? 'red' : 'green'} /></div>; })}</div>
    <h2>Durum</h2><div className="card">
      <Row k="Memnuniyet" v={<Stars n={b.satisfaction} size={16} />} sub="Hızlı hizmet ve dolu raf artırır" />
      <Row k="Kasiyer kapasitesi" v={`${num(Math.round(b.serveRate))} müşteri/saat`} sub={`Talep ${num(Math.round(b.demandRate))} müşteri/saat`} tone={b.serveRate < b.demandRate * 0.8 ? 'warn' : ''} />
      <Row k="Sen yokken satış" v={b.offlineMs ? dur(b.offlineMs) : 'Yok'} sub={b.offlineMs ? (b.offlineMs < 12 * HOUR ? 'Satın almacı ve müdür bu süreyi uzatır' : 'Stok yettiği sürece') : 'Kasiyer alınca başlar'} />
      <Row k="Konum" v={`${districtOf(b.districtId).district.name}, ${districtOf(b.districtId).city.name}`} />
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
    <h2>Depo</h2><div className="card">{items.map(({ p, l, inc }) => <div className="shelf" key={p.id}><Row k={p.name} v={`${num(l.depot)} / ${num(l.depotCap)}`} sub={`Alış ${money(productCost(s, p))}, satış ${money(p.price)}${inc ? `, yolda ${num(inc)}` : ''}`} /><Bar label={`${p.name} depo doluluğu`} v={l.depot / l.depotCap} tone={l.depot / l.depotCap < 0.08 ? 'red' : 'green'} /></div>)}</div>
    {b.orders.length > 0 && <><h2>Yoldaki siparişler</h2><div className="card">{b.orders.map((o) => <Row key={o.id} k={`${s.products.find((p) => p.id === o.product)!.name}, ${num(o.qty)} adet`} v={<Countdown end={o.arriveAt} />} />)}</div></>}
    <h2>Ürün sipariş et</h2>
    <div className="seg" role="group" aria-label="Kaç saatlik stok">{[3, 6, 12].map((x) => <button type="button" key={x} aria-pressed={h === x} onClick={() => setH(x)}>{x === 12 ? 'Depoyu doldur' : `${x} saatlik`}</button>)}</div>
    <div className="card">{items.map((i) => <Row key={i.p.id} k={i.p.name} v={i.qty ? `${num(i.qty)} adet` : 'Yeterli'} />)}<hr /><Row k="Toplam" v={money(total)} /><Row k="Ürün rezervinden" v={money(res)} sub="Satışlardan ayrılan ürün payı" /><Row k="Kasadan" v={money(cash)} sub="Stoğa bağlanan sermaye" tone={poor ? 'bad' : ''} /></div>
    <Btn disabled={!total || poor} why={total ? `Kasada ${money(cash - g.s.balances.usd)} eksik. Daha az ürün seç.` : 'Bu miktar için depo zaten dolu.'} busy={!!g.busy} onClick={() => g.act('order', { businessId: b.id, items: items.filter((i) => i.qty).map((i) => ({ product: i.p.id, qty: i.qty })) }, `Sipariş yolda, ${dur(leadMs(b.level))} sonra depoda.`)}><PackagePlus size={18} /> {total ? `${money(total)} sipariş ver` : 'Sipariş ver'}</Btn>
    <div className="card"><label className="switch"><span><b>Otomatik sipariş</b><small>{buyer ? 'Satın almacın yalnız ürün rezervini kullanır, kasaya dokunmaz.' : 'Çalışması için satın almacı gerekir.'}</small></span><input type="checkbox" role="switch" checked={b.autoOrder} onChange={(e) => g.act('setAutoOrder', { businessId: b.id, on: e.target.checked })} /></label></div>
  </>;
}

const ROLE: Record<Role, { name: string; img: string; info: string }> = {
  kasa: { name: 'Kasiyer', img: 's01', info: 'Müşterilere sen yokken de hizmet verir.' },
  reyon: { name: 'Reyon görevlisi', img: 's03', info: 'Depodan rafa ürün taşır.' },
  satinalma: { name: 'Satın almacı', img: 's11', info: 'Azalan ürünü rezervden sipariş eder.' },
  mudur: { name: 'Mağaza müdürü', img: 's04', info: 'Verimi %10 artırır, yokluğundaki satış süresini uzatır.' },
};
function Staff({ b }: { b: Biz }) {
  const g = useGame(), s = sectorOf(b.sector), lv = g.s.player.level;
  const bakers: Partial<Record<Role, string>> = b.sector === 'kafe' ? { reyon: 's06' } : b.sector === 'market' ? {} : { reyon: 's05' };
  return <>
    <div className="card"><Row k="Kadro" v={`${b.heads} / ${b.slots}`} sub={`Toplam maaş ${money(b.wageRate)}/saat, yalnız işletme açıkken`} /><Bar label="Kadro doluluğu" v={b.heads / b.slots} /></div>
    {ROLES.map((r) => { const gs = b.staff.filter((x) => x.role === r), tr = b.trainings.filter((x) => x.role === r); const full = b.heads >= b.slots;
      return <div className="card role" key={r}><div className="who"><Img id={bakers[r] ?? ROLE[r].img} size={72} /><p><b>{ROLE[r].name}</b><small>{ROLE[r].info}</small>{r === 'mudur' && <small>Bu büyüklükte {managersNeeded(b.level)} müdür yeterli.</small>}</p></div>
        {gs.map((x) => <div className="grp" key={x.stars}><span><b>{x.count} kişi</b> <Stars n={x.stars} /><small>Verim %{Math.round(EFF[x.stars] * 100)}, kişi başı {money(wagePerHour(s, b.level, r, x.stars))}/saat</small></span>
          {x.stars < 5 && <button type="button" className="ic" aria-label={`${ROLE[r].name} eğit`} onClick={() => g.sheet(<Train b={b} r={r} stars={x.stars} max={x.count} />)}><GraduationCap /></button>}
          <button type="button" className="ic" aria-label={`${ROLE[r].name} işten çıkar`} onClick={() => g.sheet(<Fire b={b} r={r} stars={x.stars} max={x.count} />)}><UserMinus /></button></div>)}
        {tr.map((x) => <div className="grp" key={x.id}><span><b>{x.count} kişi eğitimde</b><small>{x.toStars} yıldız olacak, <Countdown end={x.endAt} /></small></span></div>)}
        <Btn kind="plain" disabled={lv < 2 || full || b.opensAt > g.now()} why={lv < 2 ? "Personel seviye 2'de açılır. Görevleri tamamlayarak hızlıca ulaşabilirsin." : full ? undefined : 'İşletme açılınca personel alabilirsin.'} onClick={() => g.sheet(<Hire b={b} r={r} />)}>{full ? 'Kadro dolu' : 'İşe al'}</Btn></div>; })}
  </>;
}
function Hire({ b, r }: { b: Biz; r: Role }) {
  const g = useGame(), s = sectorOf(b.sector), lv = g.s.player.level;
  const [stars, setStars] = useState(lv >= 5 ? 3 : 2), [n, setN] = useState(1);
  const one = hireCost(s, b.level, r, stars), cost = one * n, free = b.slots - b.heads;
  return <Confirm title={`${ROLE[r].name} işe al`} yes={`${money(cost)} öde`} act="hire" body={{ businessId: b.id, role: r, stars, count: n }} done={`${ROLE[r].name} işe başladı.`} disabled={cost > g.s.balances.usd} why={`Kasada ${money(cost - g.s.balances.usd)} eksik.`}>
    <div className="opts stars5">{[1, 2, 3, 4, 5].map((x) => { const no = lv < STAR_LEVEL[x]; return <button type="button" key={x} disabled={no} aria-pressed={stars === x} onClick={() => setStars(x)}><Stars n={x} size={12} /><span>{no ? `Seviye ${STAR_LEVEL[x]}` : `Verim %${Math.round(EFF[x] * 100)}`}</span></button>; })}</div>
    <Stepper label="Kişi sayısı" v={n} set={setN} max={free} />
    <Row k="İşe alım bedeli" v={money(cost)} sub="Bir kez ödenir" /><Row k="Maaş" v={`${money(wagePerHour(s, b.level, r, stars) * n)}/saat`} sub="İşletme açıkken, personel rezervinden" /></Confirm>;
}
function Train({ b, r, stars, max }: { b: Biz; r: Role; stars: number; max: number }) {
  const g = useGame(), [n, setN] = useState(1); const cost = trainCost(sectorOf(b.sector), b.level, r, stars) * n, f = Math.min(b.fund, cost), c = cost - f;
  return <Confirm title={`${ROLE[r].name} eğitimi`} yes="Eğitime gönder" act="train" body={{ businessId: b.id, role: r, stars, count: n }} done="Eğitim başladı." disabled={c > g.s.balances.usd} why={`Kasada ${money(c - g.s.balances.usd)} eksik.`}>
    <p className="center"><Stars n={stars} size={18} /> <ArrowRight size={18} /> <Stars n={stars + 1} size={18} /></p><Stepper label="Kişi sayısı" v={n} set={setN} max={max} />
    <Row k="Süre" v={dur(TRAIN_H[stars] * HOUR)} sub="Eğitimdeki personel çalışmaz, maaşı sürer" /><Row k="İşletme fonundan" v={money(f)} /><Row k="Kasadan" v={money(c)} /></Confirm>;
}
function Fire({ b, r, stars, max }: { b: Biz; r: Role; stars: number; max: number }) {
  const [n, setN] = useState(1);
  return <Confirm title={`${ROLE[r].name} işten çıkarılsın mı?`} yes={`${n} kişiyi çıkar`} kind="bad" act="fire" body={{ businessId: b.id, role: r, stars, count: n }} done="Personel işten çıkarıldı."><p>İşe alım ve eğitim bedeli geri alınmaz. Bu işi yeniden sen yapman gerekebilir.</p><Stepper label="Kişi sayısı" v={n} set={setN} max={max} /></Confirm>;
}

function Upgrade({ b }: { b: Biz }) {
  const g = useGame(), s = sectorOf(b.sector), u = upgradeInfo(s, b.level), lv = g.s.player.level;
  if (b.upgrade) return <><div className="scene up"><Img id={bizArt(b.sector, b.upgrade.to)} /></div><Timer start={b.upgrade.startAt} end={b.upgrade.endAt} label={`${TIERS[tierOf(b.upgrade.to)]}, adım ${stepOf(b.upgrade.to)}`} /><p>İşletmen bu sırada çalışmaya devam eder.</p>
    <Btn kind="plain" onClick={() => g.sheet(<Confirm title="Geliştirme iptal edilsin mi?" yes="İptal et" kind="bad" act="cancelUpgrade" body={{ businessId: b.id }} done="Geliştirme iptal edildi."><Row k="Ödenen" v={money(b.upgrade!.cost)} /><Row k="İade (%90)" v={money(Math.floor(b.upgrade!.cost * 0.9))} /></Confirm>)}>Geliştirmeyi iptal et</Btn></>;
  if (!u) return <div className="lock"><Img id="r11" size={96} /><h2>En üst kademe</h2><p>Bu işletme {MAX_BIZ_LEVEL} adımın tamamını bitirdi.</p></div>;
  const need = lv < u.playerLevel, poor = g.s.balances.usd < u.cost, tierUp = tierOf(u.to) > tierOf(b.level);
  const cmp = (k: string, a: string, c: string, up = false) => <div className="cmp"><span>{k}</span><b>{a}</b><ArrowRight size={16} aria-label="yeni değer" /><b className={up && a !== c ? 'good' : ''}>{c}</b></div>;
  const gain = (revenueCap(s, u.to) - revenueCap(s, b.level)) * 0.2;
  return <>
    <div className="ba"><figure><Img id={bizArt(b.sector, b.level)} /><figcaption>{TIERS[tierOf(b.level)]}<small>Adım {stepOf(b.level)} / 5</small></figcaption></figure><ArrowRight aria-hidden="true" /><figure className="new"><Img id={bizArt(b.sector, u.to)} /><figcaption>{TIERS[tierOf(u.to)]}<small>Adım {stepOf(u.to)} / 5</small></figcaption></figure></div>
    <div className="card">{cmp('En çok ciro', `${short(b.revenueCap)}/sa`, `${short(Math.round(revenueCap(s, u.to)))}/sa`, true)}{cmp('Personel yeri', num(b.slots), num(SLOTS[u.to - 1]), true)}{cmp('Kira', `${money(b.rentRate)}/sa`, `${money(rentPerHour(s, u.to, b.rentCoef))}/sa`)}{cmp('Net kâr oranı', '%20', '%20')}</div>
    <div className="card"><Row k="Geliştirme bedeli" v={money(u.cost)} tone={poor ? 'bad' : ''} /><Row k="Süre" v={dur(u.ms)} /><Row k="Tam doluyken geri dönüş" v={`${num(Math.ceil(u.cost / gain))} açık saat`} sub="Yeni kapasite talep, stok ve personelle zamanla dolar" /></div>
    <Btn disabled={need || poor} why={need ? `Seviye ${atLv(u.playerLevel)} açılır. Şu an seviye ${lv}.` : `Kasada ${money(u.cost - g.s.balances.usd)} eksik.`} onClick={() => g.sheet(<Confirm title={tierUp ? `${TIERS[tierOf(u.to)]} kademesine geç` : 'İşletmeyi geliştir'} yes={`${money(u.cost)} öde`} act="upgrade" body={{ businessId: b.id }} done="Geliştirme başladı."><Row k="Bedel" v={money(u.cost)} /><Row k="Süre" v={dur(u.ms)} /><Row k="Kasada kalacak" v={money(g.s.balances.usd - u.cost)} /><p className="note">Yeni kapasite için ek stok da gerekir. İptal edersen %90 iade alırsın.</p></Confirm>)}>Geliştir, {money(u.cost)}</Btn></>;
}

const COST: Record<string, string> = { urun: 'Ürün', personel: 'Personel', kira: 'Kira', vergi: 'Vergi', elektrik: 'Elektrik', su: 'Su', dogalgaz: 'Doğal gaz', lojistik: 'Lojistik', bakim: 'Bakım', sigorta: 'Sigorta' };
function Finance({ b }: { b: Biz }) {
  const g = useGame(), s = sectorOf(b.sector), [n, setN] = useState(7);
  const { v, bad } = useAsync(() => api.report(b.id, n), [b.id, n, b.totalRevenue]);
  const days = Array.from({ length: n }, (_, i) => dayOf(g.s.serverNow - (n - 1 - i) * 86_400_000));
  const at = (d: string) => v?.find((x) => x.day === d);
  const net = days.map((d) => { const x = at(d); return x ? x.profit - x.extra : 0; });
  const sum = (k: 'revenue' | 'profit' | 'extra' | 'rent' | 'wages' | 'customers' | 'lost' | 'fund') => (v ?? []).reduce((a, x) => a + x[k], 0);
  const rev = sum('revenue'), pro = sum('profit'), ext = sum('extra'), max = Math.max(1, ...net.map(Math.abs));
  const bills = BILL_KEYS.reduce((a, k) => a + b.reserves[k], 0);
  if (bad) return <p className="err">Rapor alınamadı. Bağlantını kontrol edip yeniden aç.</p>;
  return <>
    <div className="seg" role="group" aria-label="Dönem">{[1, 7, 30].map((x) => <button type="button" key={x} aria-pressed={n === x} onClick={() => setN(x)}>{x === 1 ? 'Bugün' : `${x} gün`}</button>)}</div>
    <div className="card fin"><span>Net kâr</span><strong className={pro - ext < 0 ? 'bad' : ''}>{money(pro - ext)}</strong><small>{rev ? `Ciroya oranı %${num(((pro - ext) / rev) * 100, 1)}. Normal hedef %20.` : 'Bu dönemde satış yok.'}</small>
      {n > 1 && <div className="chart" role="img" aria-label="Günlük net kâr">{net.map((x, i) => <div key={i}>{(n === 7 && x !== 0) && <span>{short(Math.trunc(x / 100) * 100)}</span>}<i className={x < 0 ? 'neg' : ''} style={{ height: `${Math.max(x ? 3 : 1, (Math.abs(x) / max) * 76)}%` }} />{(n === 7 || i % 7 === 1) && <small>{Number(days[i].slice(8))}</small>}</div>)}</div>}</div>
    <div className="card"><Row k="Ciro" v={money(rev)} sub={`${num(sum('customers'))} müşteri, ${num(sum('lost'))} kayıp müşteri`} /><Row k="Zorunlu giderlere ayrılan" v={money(-(rev - pro))} sub="Cironun %80'i, aşağıdaki rezervlere" />{ext > 0 && <Row k="Bütçeyi aşan kira ve maaş" v={money(-ext)} sub="Rezerv yetmeyince kasadan" tone="bad" />}<hr /><Row k="Net kâr" v={money(pro - ext)} tone={pro - ext < 0 ? 'bad' : 'good'} />
      {sum('fund') > 0 && <Row k="Fonun karşıladığı açık" v={money(sum('fund'))} />}</div>
    {b.gap > 0 && <div className="alert static"><span>Bugün kira ve maaş, ayrılan paydan {money(b.gap)} fazla. Gün sonunda önce fondan, sonra kasadan kapanır.</span></div>}
    <h2>Rezervler</h2><div className="card"><Row k="Ürün rezervi" v={money(b.reserves.urun)} sub="Yeni ürün siparişinde kullanılır" /><Row k="Kira için ayrılan" v={money(b.reserves.kira + b.payable.kira)} sub={`Ödeme ${date(b.rentDueAt)}`} /><Row k="Maaş için ayrılan" v={money(b.reserves.personel + b.payable.personel)} sub={`Ödeme ${date(b.wageDueAt)}`} /><Row k="Faturalar, vergi, bakım" v={money(bills)} sub="Her gün sonunda ödenir" /><Row k="İşletme fonu" v={money(b.fund)} sub="Artan rezerv. Açık kapatır, eğitim öder; kasaya aktarılmaz" /></div>
    <h2>$1.000 satışın dağılımı</h2><div className="card">{COST_KEYS.map((k) => <Row key={k} k={COST[k]} v={money(s.shares[k] * 100)} />)}<hr /><Row k="Net kâr" v={money(200_00)} tone="good" /></div></>;
}
