import { Check, Lock } from 'lucide-react';
import { FEATURES, isSystem, type LedgerTx } from '@ps/game';
import { api } from './api.ts';
import { useGame } from './ctx.tsx';
import { PromoForm } from './Notice.tsx';
import { date, money, num, short } from './fmt.ts';
import { Bar, Btn, Img, Logo, Page, Row, useAsync } from './ui.tsx';

export function Profile() {
  const g = useGame(), p = g.s.player;
  return <Page title="Profil">
    <div className="card prof"><Logo n={p.logo} size={84} /><div><h2>{p.company}</h2><p>{p.name}, {p.title}</p></div><Img id={`r${p.badge}`} size={84} alt={p.title} /></div>
    <div className="card"><Row k={`Seviye ${p.level}`} v={`${num(p.expInto)} / ${num(p.expNeed)}`} /><Bar label="Seviye ilerlemesi" v={p.expInto / p.expNeed} /></div>
    <div className="duo"><div className="card"><small>Net servet</small><strong>{short(p.netWorth)}</strong></div><div className="card"><small>Toplam ciro</small><strong>{short(p.salesTotal)}</strong></div></div>
    <div className="card"><Row k="İşletme" v={num(g.s.businesses.length)} /><Row k="Çalışan" v={num(g.s.businesses.reduce((a, b) => a + b.heads, 0))} /><Row k="Kuruluş" v={date(p.createdAt)} /><Row k="Net servetin tam tutarı" v={money(p.netWorth)} sub="Nakit, depozito, stok ve yatırımın yarısı. Kiralık bina sayılmaz." /></div>
    <Btn kind="plain" onClick={() => g.go({ tab: 'profile', page: 'ledger' })}>Para hareketleri</Btn>
    {!api.demo && <Btn kind="plain" onClick={() => g.sheet(<PromoForm />)}>Ödül kodu gir</Btn>}
    <h2>Kariyer yolu</h2><ul className="road">{FEATURES.map((f) => { const ok = p.level >= f.level; return <li key={f.id} className={ok && f.ready ? 'ok' : ''}><span>{ok && f.ready ? <Check size={16} /> : <Lock size={15} />}</span><p><b>{f.name}</b><small>{f.info}{f.ready ? '' : ' Bu sürümde henüz yok.'}</small></p><em>{f.level}</em></li>; })}</ul>
    <Btn kind="plain" onClick={g.signOut}>{api.demo ? 'Denemeyi sıfırla' : 'Çıkış yap'}</Btn></Page>;
}
const WHY: Record<string, string> = {
  baslangic_sermayesi: 'Başlangıç sermayesi', satis: 'Satış kârı', isletme_kurulus: 'İşletme kuruluşu', urun_alimi: 'Ürün alımı', ise_alim: 'İşe alım', egitim: 'Eğitim',
  gelistirme: 'Geliştirme', gelistirme_iptal: 'Geliştirme iadesi', gorev_odulu: 'Görev ödülü', kod_odulu: 'Kod ödülü', yonetici_ekleme: 'Yönetici eklemesi', yonetici_cikarma: 'Yönetici kesintisi', geri_alma: 'Geri alınan ödül', gider_acigi_kira: 'Kira açığı', gider_acigi_personel: 'Maaş açığı',
};
export function Ledger() {
  const g = useGame(); const { v, bad } = useAsync(() => api.ledger(), []);
  const cash = (t: LedgerTx) => t.entries.find((e) => !isSystem(e.account) && e.account.endsWith(':usd'))?.amount ?? 0;
  const rows = (v ?? []).filter((t) => cash(t) !== 0);
  return <Page title="Para hareketleri" back>{bad && <p className="err">Hareketler alınamadı.</p>}{v && !rows.length && <p>Son işlemlerde kasanı etkileyen hareket yok.</p>}
    {rows.length > 0 && <div className="card">{rows.map((t) => <Row key={t.id} k={WHY[t.reason] ?? t.reason} v={(cash(t) > 0 ? '+' : '') + money(cash(t))} tone={cash(t) > 0 ? 'good' : ''} sub={`${new Date(t.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${t.businessId ? `, ${g.s.businesses.find((b) => b.id === t.businessId)?.name ?? ''}` : ''}`} />)}</div>}</Page>;
}
