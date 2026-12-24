import { Check, Globe, Lock } from 'lucide-react';
import { FEATURES, cityOf, countryOf, isSystem, type LedgerTx } from '@ps/game';
import { api } from './api.ts';
import { useGame } from './ctx.tsx';
import { PromoForm } from './Notice.tsx';
import { date, featInfo, featName, money, num, short, stamp, titleName } from './fmt.ts';
import { lang, langs, place, t } from './i18n.ts';
import { Flag, LangList } from './Places.tsx';
import { Bar, Btn, Img, Logo, Page, Row, useAsync } from './ui.tsx';

export function Profile() {
  const g = useGame(), p = g.s.player;
  return <Page title={t('nav.profile')}>
    <div className="card prof"><Logo n={p.logo} size={84} /><div><h2>{p.company}</h2><p>{p.name}, {titleName(p.level)}</p></div><Img id={`r${p.badge}`} size={84} alt={titleName(p.level)} /></div>
    <div className="card"><Row k={t('c.levelN', { n: p.level })} v={`${num(p.expInto)} / ${num(p.expNeed)}`} /><Bar label={t('c.levelBar')} v={p.expInto / p.expNeed} /></div>
    <div className="duo"><div className="card"><small>{t('pro.worth')}</small><strong>{short(p.netWorth)}</strong></div><div className="card"><small>{t('pro.sales')}</small><strong>{short(p.salesTotal)}</strong></div></div>
    <div className="card"><Row k={t('pro.homeCity')} v={<span className="fl"><Flag id={p.countryId} size={24} /> {place(cityOf(p.cityId))}</span>} sub={place(countryOf(p.countryId))} /><Row k={t('pro.businesses')} v={num(g.s.businesses.length)} /><Row k={t('pro.staff')} v={num(g.s.businesses.reduce((a, b) => a + b.heads, 0))} /><Row k={t('pro.founded')} v={date(p.createdAt)} /><Row k={t('pro.worthExact')} v={money(p.netWorth)} sub={t('pro.worthSub')} /></div>
    <Btn kind="plain" onClick={() => g.go({ tab: 'profile', page: 'ledger' })}>{t('led.title')}</Btn>
    <button type="button" className="csel" onClick={() => g.sheet(<LangList done={() => g.sheet(null)} />)}><Globe size={22} /><b>{t('lang.title')}</b><span>{langs.find((l) => l.code === lang)?.name}</span></button>
    {!api.demo && <Btn kind="plain" onClick={() => g.sheet(<PromoForm />)}>{t('promo.enter')}</Btn>}
    <h2>{t('pro.road')}</h2><ul className="road">{FEATURES.map((f) => { const ok = p.level >= f.level; return <li key={f.id} className={ok && f.ready ? 'ok' : ''}><span>{ok && f.ready ? <Check size={16} /> : <Lock size={15} />}</span><p><b>{featName(f)}</b><small>{featInfo(f)}{f.ready ? '' : ` ${t('c.notYet')}`}</small></p><em>{f.level}</em></li>; })}</ul>
    <Btn kind="plain" onClick={g.signOut}>{t(api.demo ? 'out.demo' : 'out.do')}</Btn></Page>;
}
const why = (r: string) => { const k = `why.${r}`, v = t(k); return v === k ? r : v; };
export function Ledger() {
  const g = useGame(); const { v, bad } = useAsync(() => api.ledger(), []);
  const cash = (x: LedgerTx) => x.entries.find((e) => !isSystem(e.account) && e.account.endsWith(':usd'))?.amount ?? 0;
  const rows = (v ?? []).filter((x) => cash(x) !== 0);
  return <Page title={t('led.title')} back>{bad && <p className="err">{t('led.bad')}</p>}{v && !rows.length && <p>{t('led.empty')}</p>}
    {rows.length > 0 && <div className="card">{rows.map((x) => <Row key={x.id} k={why(x.reason)} v={(cash(x) > 0 ? '+' : '') + money(cash(x))} tone={cash(x) > 0 ? 'good' : ''} sub={`${stamp(x.at)}${x.businessId ? ` · ${g.s.businesses.find((b) => b.id === x.businessId)?.name ?? ''}` : ''}`} />)}</div>}</Page>;
}
