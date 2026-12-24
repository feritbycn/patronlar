import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Printer, Search, X } from 'lucide-react';
import { CITIES, DEFAULT_TUNING, SECTORS, districtOf } from '@ps/game';

/** Kaynak metin Türkçedir; başka dil için sözlük eklenir. */
const DICT: Record<string, Record<string, string>> = {};
export let lang = 'tr';
export const setLang = (l: string) => { lang = l; };
export const t = (s: string) => DICT[lang]?.[s] ?? s;

export class ApiError extends Error { code: string; status: number; constructor(m: string, code: string, status: number) { super(m); this.code = code; this.status = status; } }
const ERR: Record<string, string> = { BAD_LOGIN: 'Kullanıcı adı veya parola yanlış.', BAD_CODE: 'Doğrulama kodu yanlış veya kullanılmış. Uygulamadaki yeni kodu gir.', ADMIN_LOCKED: 'Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.', WEAK_PASSWORD: 'Yeni parola en az 12 karakter olmalı.', SAME_PASSWORD: 'Yeni parola geçici parolayla aynı olamaz.', UNAUTHORIZED: 'Oturumun kapandı. Yeniden giriş yap.', TEST_ONLY: 'Test yetkilisi yalnız test sunucusunda çalışır.', ALREADY_DONE: 'Bu işlem zaten yapıldı veya sonuçlandı.', NOT_FOUND: 'Kayıt bulunamadı.', RATE_LIMITED: 'Çok hızlı denedin. Bir dakika bekle.', COMPANY_TAKEN: 'Bu şirket adı kullanılıyor.', USERNAME_TAKEN: 'Bu kullanıcı adı kullanılıyor.', SERVER_ERROR: 'Sunucuda hata oluştu. Sunucu sayfasındaki hata kaydına bak.' };
export async function call<T = any>(method: 'GET' | 'POST', path: string, body?: unknown, key?: string): Promise<T> {
  let r: Response;
  try { r = await fetch('/admin/api' + path, { method, credentials: 'same-origin', headers: { ...(method === 'POST' ? { 'x-panel': '1', 'content-type': 'application/json' } : {}), ...(key ? { 'idempotency-key': key } : {}) }, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }); }
  catch { throw new ApiError('Sunucuya ulaşılamadı. İşlemin yapılıp yapılmadığını işlem geçmişinden kontrol et.', 'NETWORK', 0); }
  const j = await r.json().catch(() => ({ error: 'SERVER_ERROR' }));
  if (!r.ok) { if (r.status === 401 && j.error === 'UNAUTHORIZED') window.dispatchEvent(new Event('ps-logout')); throw new ApiError(j.data?.message ?? (j.error === 'FORBIDDEN' ? `Yetkin yok${j.data?.perm ? `: ${j.data.perm}` : ''}.` : ERR[j.error] ?? 'İşlem tamamlanamadı.'), j.error, r.status); }
  return j;
}
export const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));

export const num = (n: number, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d });
export const usd = (c: number) => `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('tr-TR', { maximumFractionDigits: Math.abs(c) < 1000_00 && c % 100 ? 2 : 0 })}`;
export const short = (c: number) => { const a = Math.abs(c) / 100; if (a < 1e5) return usd(c); const [v, u] = a >= 1e12 ? [a / 1e12, 'T'] : a >= 1e9 ? [a / 1e9, 'B'] : a >= 1e6 ? [a / 1e6, 'M'] : [a / 1e3, 'K']; return `${c < 0 ? '-' : ''}$${num(v, 1)}${u}`; };
export const when = (ms: number | null | undefined) => (ms ? new Date(Number(ms)).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '');
export const ago = (ms: number, now = Date.now()) => { const m = Math.round((now - ms) / 60_000); return m < 2 ? 'şimdi' : m < 60 ? `${m} dk önce` : m < 1440 ? `${Math.floor(m / 60)} sa önce` : `${Math.floor(m / 1440)} gün önce`; };
export const dur = (ms: number) => { const m = Math.round(ms / 60_000); return m < 60 ? `${m} dk` : m < 2880 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${Math.floor(m / 1440)} gün`; };
export const bytes = (b: number) => (b >= 2 ** 30 ? `${num(b / 2 ** 30, 1)} GB` : `${num(b / 2 ** 20, 0)} MB`);

export const NAMES: Record<string, string> = {
  uyari: 'Uyarı', hesap: 'Hesap yasağı', gelistirme: 'Geliştirme kısıtı', odul: 'Ödül kısıtı', siralama: 'Sıralama yasağı', bekliyor: 'Bekliyor', kabul: 'Kabul', red: 'Reddedildi', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi',
  acik: 'Açık', inceleniyor: 'İnceleniyor', dogrulandi: 'Doğrulandı', temiz: 'Hile yok', duyuru: 'Duyuru', bakim: 'Bakım', guncelleme: 'Güncelleme', kampanya: 'Kampanya', etkinlik: 'Etkinlik',
  usd: 'Dolar', gold: 'Altın', gem: 'Elmas', exp: 'Deneyim', normal_oyun: 'Oyun', yatirim: 'Yatırım', gorev: 'Görev', kod: 'Ödül kodu', yonetici: 'Yönetici', sistem: 'Sistem',
  baslangic_sermayesi: 'Başlangıç sermayesi', satis: 'Satış', isletme_kurulus: 'İşletme kuruluşu', urun_alimi: 'Ürün alımı', ise_alim: 'İşe alım', egitim: 'Eğitim', gelistirme_iptal: 'Geliştirme iadesi', gorev_odulu: 'Görev ödülü', gider_acigi_kira: 'Kira açığı', gider_acigi_personel: 'Maaş açığı', kod_odulu: 'Kod ödülü', yonetici_ekleme: 'Yönetici ekledi', yonetici_cikarma: 'Yönetici çıkardı', geri_alma: 'Geri alma',
  'player.adjust': 'Bakiye değişikliği', 'player.setLevel': 'Seviye değişikliği', 'player.rename': 'Kimlik düzenleme', 'player.setQuest': 'Görev düzeltme', 'player.resetPassword': 'Parola sıfırlama', 'player.endSessions': 'Oturum kapatma', 'player.reverseTx': 'Ödülü geri alma', 'sanction.add': 'Ceza verme', 'sanction.update': 'Ceza süresi değiştirme', 'sanction.revoke': 'Ceza kaldırma', 'appeal.decide': 'İtiraz kararı', 'risk.review': 'Risk inceleme', 'business.finishUpgrade': 'Geliştirmeyi bitirme', 'business.cancelUpgrade': 'Geliştirmeyi iptal', 'business.setLevel': 'İşletme adımı', 'business.rename': 'İşletme adı', 'config.publish': 'Ayar yayımlama', 'config.cancel': 'Ayar iptali', 'promo.save': 'Kod oluşturma', 'promo.toggle': 'Kod açma/kapama', 'notice.send': 'Duyuru gönderme', 'notice.cancel': 'Duyuru kaldırma', 'settings.save': 'Uygulama kontrolü', 'geo.country': 'Ülke düzenleme', 'geo.city': 'Şehir düzenleme', 'geo.map': 'Harita yükleme', 'lang.save': 'Dil ayarı', 'lang.default': 'Varsayılan dil', 'lang.texts': 'Çeviri düzenleme', 'sponsor.save': 'Sponsor düzenleme', 'admin.create': 'Yönetici ekleme', 'admin.update': 'Yönetici yetkisi', 'admin.reset': 'Yönetici girişini sıfırlama', 'backup.create': 'Yedek alma', 'report.export': 'Rapor indirme',
};
export let rules: Record<string, string> = {};
export const setRules = (r: Record<string, string>) => { rules = r; };
const districtName = (id: string) => { try { return districtOf(id).district.name; } catch { return id; } };
const TONE: Record<string, string> = { Yayında: 'good', Planlandı: 'info', 'Süresi bitti': '', Yasaklı: 'bad', Kısıtlı: 'warn', Çevrimiçi: 'good', acik: 'warn', inceleniyor: 'info', dogrulandi: 'bad', temiz: 'good', bekliyor: 'warn', kabul: 'good', red: 'bad', hesap: 'bad', onaylandi: 'good', reddedildi: 'bad' };
export const Tag = ({ v }: { v: string }) => <span className={`tag ${TONE[v] ?? ''}`}>{NAMES[v] ?? v}</span>;
export const riskTone = (n: number) => (n >= 80 ? 'bad' : n >= 60 ? 'bad' : n >= 30 ? 'warn' : '');
export const riskName = (n: number) => (n >= 80 ? 'Kritik' : n >= 60 ? 'Yüksek' : n >= 30 ? 'İncelenmeli' : 'Düşük');
export const Logo = ({ n, size = 28 }: { n: number; size?: number }) => <img src={`./assets/l${String((n ?? 0) + 1).padStart(2, '0')}.webp`} width={size} height={size} alt="" />;
const KEYN: Record<string, string> = { hesap: 'Hesap', onceki: 'Defter toplamı', sonraki: 'Bakiye', isletme: 'İşletme', gun: 'Gün', ciro: 'Ciro', kar: 'Net kâr', sinir: 'Sınır', adet: 'Adet', turler: 'Türler', iz: 'Bağlantı izi', hesaplar: 'Hesaplar', aciklama: 'Not', islem: 'İşlem', toplam: 'Toplam', seviye: 'Seviye', adim: 'Adım', ceza: 'Ceza', bitis: 'Bitiş', durum: 'Durum', rol: 'Rol', ad: 'Ad', sirket: 'Şirket', logo: 'Logo', sehir: 'Şehir', yururluk: 'Yürürlük', iade_usd: 'İade', cezaId: 'Ceza ID', yetki: 'Yetki', kapali: 'Kapalı', hedef: 'Hedef', baslangic: 'Başlangıç', risk: 'Bulgu', itiraz: 'İtiraz', karar: 'Karar', neden: 'Neden', islem_id: 'İşlem', disabled: 'Kapatılan özellikler', registration: 'Yeni kayıt', minVersion: 'En düşük sürüm', latestVersion: 'Güncel sürüm', 'maintenance.on': 'Bakım', 'maintenance.message': 'Bakım açıklaması', 'maintenance.until': 'Bakım bitişi', satir: 'Satır', bicim: 'Biçim', tamamlandi: 'Tamamlandı', parola: 'Parola', oturumlar: 'Oturumlar', oturum: 'Oturum', giris: 'Giriş', aktif: 'Açık', max: 'Sınır', herkes: 'Herkes', name: 'Ad', active: 'Açık', startable: 'Başlangıç ülkesi', level: 'Seviye', rent: 'Kira', demand: 'Talep', ship: 'Nakliye', customer: 'Müşteri', trade: 'Ticaret', rival: 'Rekabet', prod: 'Üretim', region: 'Bölge', profile: 'Karakter', sectors: 'Sektörler', ads: 'Reklam alanı', bolge: 'Bölge', harita: 'Harita sürümü', varsayilan: 'Varsayılan', ulkeler: 'Ülkeler', sehirler: 'Şehirler' };
const MONEY = ['usd', 'onceki', 'sonraki', 'ciro', 'kar', 'sinir', 'toplam', 'iade_usd'];
export const Obj = ({ v }: { v: unknown }) => {
  if (!v || typeof v !== 'object') return <>{v === null || v === undefined ? '' : String(v)}</>;
  const all = Object.entries(v).filter(([, x]) => x !== null), more = all.length - 8;
  return <span className="obj">{all.slice(0, more > 1 ? 8 : 99).map(([k, x]) => <span key={k}><i>{KEYN[k] ?? NAMES[k] ?? k}</i> {typeof x === 'number' && MONEY.includes(k) ? usd(x) : typeof x === 'number' && x > 1e12 ? when(x) : Array.isArray(x) ? (x.length > 3 ? `${x.length} adet` : x.map((y) => NAMES[y] ?? y).join(', ') || 'yok') : typeof x === 'object' ? Object.entries(x as object).map(([a, b]) => `${a} ${b}`).join(', ') : k === 'risk' ? rules[String(x)] ?? String(x) : typeof x === 'boolean' ? (x ? 'evet' : 'hayır') : NAMES[String(x)] ?? String(x)}</span>)}{more > 1 && <i>ve {more} değer daha</i>}</span>;
};

/* ---------- Bağlam ---------- */
export interface Me { id: string; name: string; role: string; roleName: string; perms: string[]; env: string; version: string; permNames: Record<string, string>; roles: { id: string; name: string; perms: string[] }[]; switches: { id: string; name: string }[]; langs: { code: string; name: string }[]; badges: { approvals: number; appeals: number; risks: number } }
export interface Field { k: string; label: string; type?: 'text' | 'area' | 'int' | 'usd' | 'when' | 'select' | 'check' | 'num'; opts?: [string, string][]; init?: unknown; hint?: string; need?: boolean; show?: (v: Record<string, any>) => boolean }
export interface OpSpec { op: string; title: string; fields?: Field[]; fixed?: Record<string, unknown>; map?: (v: Record<string, any>) => Record<string, unknown>; reason?: boolean | string; yes?: string; danger?: boolean; body?: (v: Record<string, any>) => ReactNode; done?: (r: any) => void; ok?: string }
interface Ctx { me: Me; go: (h: string) => void; open: (s: OpSpec) => void; show: (n: ReactNode | null) => void; toast: (m: string, bad?: boolean) => void; can: (p: string) => boolean; tick: number; bump: () => void }
export const C = createContext<Ctx>(null as unknown as Ctx);
export const useC = () => useContext(C);

export function useGet<T = any>(path: string | null, deps: unknown[] = [], every = 0) {
  const { tick } = useC(); const [v, set] = useState<T | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!path) return; let on = true;
    const f = () => { setBusy(true); call<T>('GET', path).then((x) => { if (on) { set(x); setErr(''); } }, (e) => on && setErr(e.message)).finally(() => on && setBusy(false)); };
    f(); const i = every ? setInterval(() => { if (!document.hidden) f(); }, every) : 0;
    return () => { on = false; clearInterval(i); };
  }, [path, tick, ...deps]);
  return { v, err, busy };
}
export function Modal({ close, children, wide }: { close: () => void; children: ReactNode; wide?: boolean }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={r} className={wide ? 'wide' : ''} onCancel={(e) => { e.preventDefault(); close(); }}><div className="modal"><button type="button" className="ic x" onClick={close} aria-label="Kapat"><X size={18} /></button>{children}</div></dialog>;
}
const local = (ms: number) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
export function FieldIn({ f, v, set, all }: { f: Field; v: any; set: (x: any) => void; all?: Record<string, any> }) {
  if (f.show && all && !f.show(all)) return null;
  const id = 'f-' + f.k;
  if (f.type === 'check') return <label className="chk"><input type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked)} /> <span>{f.label}{f.hint && <small>{f.hint}</small>}</span></label>;
  return <div className="fld"><label htmlFor={id}>{f.label}</label>
    {f.type === 'area' ? <textarea id={id} rows={4} value={v ?? ''} onChange={(e) => set(e.target.value)} />
      : f.type === 'select' ? <select id={id} value={v ?? ''} onChange={(e) => set(e.target.value)}>{f.opts!.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      : f.type === 'when' ? <input id={id} type="datetime-local" value={v ? local(v) : ''} onChange={(e) => set(e.target.value ? new Date(e.target.value).getTime() : null)} />
      : <input id={id} inputMode={f.type === 'int' ? 'numeric' : f.type === 'usd' || f.type === 'num' ? 'decimal' : undefined} value={v ?? ''} onChange={(e) => set(e.target.value)} autoComplete="off" />}
    {f.hint && <small>{f.hint}</small>}</div>;
}
/** "1.250,50" veya "1250.5" kabul edilir. Geçersizse null. */
export function parseNum(s: unknown): number | null {
  if (typeof s === 'number') return s; let x = String(s ?? '').trim().replace(/[$\s]/g, ''); if (!x) return null;
  if (x.includes(',')) x = x.replaceAll('.', '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(x)) x = x.replaceAll('.', '');
  return /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : null;
}
export function OpForm({ s, close }: { s: OpSpec; close: () => void }) {
  const c = useC(); const [v, setV] = useState<Record<string, any>>(() => Object.fromEntries((s.fields ?? []).map((f) => [f.k, f.init ?? (f.type === 'select' ? f.opts![0][0] : f.type === 'check' ? false : f.type === 'when' ? null : '')])));
  const [reason, setR] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false); const key = useRef(uuid());
  const parsed = () => { const o: Record<string, any> = {}; for (const f of s.fields ?? []) { if (f.show && !f.show(v)) continue; const x = v[f.k]; if (['int', 'usd', 'num'].includes(f.type ?? '')) { const n = parseNum(x); if (n === null) { if (f.need) throw new Error(`${f.label}: geçerli bir sayı gir.`); if (String(x ?? '').trim()) throw new Error(`${f.label}: sayı anlaşılamadı.`); o[f.k] = null; } else o[f.k] = f.type === 'usd' ? Math.round(n * 100) : f.type === 'int' ? Math.round(n) : n; } else { if (f.need && !String(x ?? '').trim()) throw new Error(`${f.label} gerekli.`); o[f.k] = x; } } return o; };
  let live: Record<string, any> = {}; try { live = parsed(); } catch { live = { ...v, _bad: true }; }
  const go = async () => {
    setErr(''); let p: Record<string, unknown>;
    try { const o = parsed(); p = s.map ? s.map(o) : o; } catch (e) { return setErr((e as Error).message); }
    if (s.reason !== false && reason.trim().length < 5) return setErr('Gerekçe en az 5 karakter olmalı.');
    setBusy(true);
    try { const r = await call('POST', '/ops/' + s.op, { ...s.fixed, ...p, reason }, key.current); c.bump(); close(); if (r.pending) c.toast('İstek ikinci yönetici onayına gönderildi.'); else { c.toast(s.ok ?? 'İşlem tamamlandı.'); s.done?.(r.result); } }
    catch (e) { const x = e as ApiError; if (x.status && x.code !== 'ALREADY_DONE') key.current = uuid(); setErr(x.message); } finally { setBusy(false); }
  };
  return <><h2>{s.title}</h2>{(s.fields ?? []).map((f) => <FieldIn key={f.k} f={f} v={v[f.k]} all={v} set={(x) => setV((o) => ({ ...o, [f.k]: x }))} />)}{s.body?.(live)}
    {s.reason !== false && <div className="fld"><label htmlFor="f-reason">{typeof s.reason === 'string' ? s.reason : 'Gerekçe'}</label><textarea id="f-reason" rows={2} value={reason} maxLength={500} onChange={(e) => setR(e.target.value)} /></div>}
    {err && <p className="err" role="alert">{err}</p>}<div className="acts"><button type="button" className="btn" onClick={close}>Vazgeç</button><button type="button" className={`btn ${s.danger ? 'red' : 'pri'}`} disabled={busy} onClick={go}>{busy ? 'İşleniyor…' : s.yes ?? 'Onayla'}</button></div></>;
}
export function secretBox(show: (n: ReactNode) => void, r: { secret: string; username: string }) {
  show(<><h2>Geçici parola</h2><p>Bu parola yalnız şimdi gösterilir. Kişiye güvenli bir yoldan ilet.</p><dl className="kv"><dt>Kullanıcı adı</dt><dd>{r.username}</dd><dt>Parola</dt><dd><code>{r.secret}</code></dd></dl><button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(r.secret).catch(() => {})}>Kopyala</button></>);
}

/* ---------- Tablo: sunucuda arama, süzme, sıralama, sayfalama ---------- */
interface ListRes { name: string; total: number; page: number; size: number; rows: Record<string, any>[]; cols: { key: string; label: string; type?: string }[]; filters: { key: string; label: string }[]; hasDate: boolean; sort: string; dir: string }
const HIDE = ['player_id', 'logo', 'target_id'];
export function cell(list: string, k: string, type: string | undefined, v: any, r: Record<string, any>): ReactNode {
  if (v === null || v === undefined || v === '') return <span className="dim">–</span>;
  if (list === 'ledger' && k === 'amount') return <span className={v < 0 ? 'bad' : 'good'}>{v > 0 ? '+' : ''}{r.currency === 'usd' ? usd(v) : num(v)}</span>;
  if (type === 'usd') return usd(v); if (type === 'date') return when(v); if (type === 'dur') return dur(v); if (type === 'bool') return v ? 'Evet' : 'Hayır';
  if (k === 'risk' || k === 'total') return <span className={`tag ${riskTone(v)}`}>{v} {riskName(v)}</span>;
  if (k === 'company' && 'logo' in r) return <span className="who"><Logo n={r.logo} />{v}</span>;
  if (k === 'rule') return rules[v] ?? v; if (k === 'sector') return SECTORS.find((s) => s.id === v)?.name ?? DEFAULT_TUNING.sectors.find((s) => s.id === v)?.name ?? v; if (k === 'district') return districtName(v);
  if (k === 'level' && list === 'businesses') return `${Math.floor((v - 1) / 5) + 1}. kademe, ${((v - 1) % 5) + 1}/5`;
  if (['status', 'type', 'category', 'state'].includes(k)) return <Tag v={v} />; if (['op', 'reason', 'source', 'currency'].includes(k)) return NAMES[v] ?? v;
  if (typeof v === 'object') return <Obj v={v} />; return type === 'int' ? num(v, 1) : String(v);
}
export function List({ k, player, onRow, actions, hide = [], filter: f0 = '' }: { k: string; player?: string; onRow?: (r: Record<string, any>) => void; actions?: (r: Record<string, any>) => ReactNode; hide?: string[]; filter?: string }) {
  const c = useC(); const [q, setQ] = useState(''), [typed, setTyped] = useState(''), [filter, setF] = useState(f0), [sort, setSort] = useState(''), [dir, setDir] = useState('desc'), [page, setPage] = useState(1), [from, setFrom] = useState(''), [to, setTo] = useState('');
  useEffect(() => { const i = setTimeout(() => { setQ(typed); setPage(1); }, 300); return () => clearTimeout(i); }, [typed]);
  useEffect(() => setF(f0), [f0]);
  const qs = new URLSearchParams(Object.entries({ q, filter, sort, dir, player: player ?? '', from: from ? String(new Date(from + 'T00:00').getTime()) : '', to: to ? String(new Date(to + 'T00:00').getTime() + 86_400_000) : '' }).filter(([, v]) => v));
  const { v, err, busy } = useGet<ListRes>(`/list/${k}?${qs}&page=${page}`);
  const cols = (v?.cols ?? []).filter((x) => !HIDE.includes(x.key) && !hide.includes(x.key));
  const pages = v ? Math.max(1, Math.ceil(v.total / v.size)) : 1;
  const dl = (fmt: string) => { const a = document.createElement('a'); a.href = `/admin/api/export/${k}?${qs}&format=${fmt}`; a.download = ''; a.click(); };
  return <div className="list" aria-busy={busy}>
    <div className="bar no-print"><div className="srch"><Search size={16} /><input aria-label="Ara" placeholder="Ara" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
      {!!v?.filters.length && <select aria-label="Süz" value={filter} onChange={(e) => { setF(e.target.value); setPage(1); }}><option value="">Tümü</option>{v.filters.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>}
      {v?.hasDate && <><input type="date" aria-label="Başlangıç tarihi" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /><input type="date" aria-label="Bitiş tarihi" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></>}
      {c.can('report.export') && <span className="exp"><button type="button" className="btn sm" onClick={() => dl('csv')}><Download size={15} /> CSV</button><button type="button" className="btn sm" onClick={() => dl('xlsx')}><Download size={15} /> Excel</button><button type="button" className="btn sm" onClick={() => window.print()} title="Yazdırma penceresinde PDF olarak kaydet"><Printer size={15} /> PDF</button></span>}</div>
    {err && <p className="err">{err}</p>}
    <div className="scroll"><table><thead><tr>{cols.map((x) => <th key={x.key} className={['usd', 'int'].includes(x.type ?? '') ? 'r' : ''} aria-sort={v!.sort === x.key ? (v!.dir === 'asc' ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => { setDir(v!.sort === x.key && v!.dir === 'desc' ? 'asc' : 'desc'); setSort(x.key); setPage(1); }}>{x.label}{v!.sort === x.key && (v!.dir === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}</button></th>)}{actions && <th className="no-print"><span className="sr">İşlemler</span></th>}</tr></thead>
      <tbody>{v?.rows.map((r) => <tr key={r.id + (r.currency ?? '')} className={onRow ? 'click' : ''} onClick={() => onRow?.(r)}>{cols.map((x, i) => <td key={x.key} className={['usd', 'int'].includes(x.type ?? '') ? 'r' : x.type === 'date' ? 'd' : ['reason', 'text', 'body', 'evidence', 'note', 'detail', 'before', 'after', 'district', 'company', 'name', 'title', 'rule'].includes(x.key) ? 't' : ''}>{i === 0 && onRow ? <button type="button" className="lnk">{cell(k, x.key, x.type, r[x.key], r)}</button> : cell(k, x.key, x.type, r[x.key], r)}</td>)}{actions && <td className="act no-print" onClick={(e) => e.stopPropagation()}>{actions(r)}</td>}</tr>)}</tbody></table>
      {v && !v.rows.length && <p className="empty">Bu koşullara uyan kayıt yok.</p>}</div>
    {v && <div className="pg no-print"><span>{num(v.total)} kayıt</span><button type="button" className="ic" aria-label="Önceki sayfa" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></button><span>{page} / {pages}</span><button type="button" className="ic" aria-label="Sonraki sayfa" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={18} /></button></div>}
  </div>;
}

/* ---------- Grafik ---------- */
export function Chart({ days, series, fmt }: { days: string[]; series: { name: string; data: number[]; c: string }[]; fmt: (n: number) => string }) {
  const [h, setH] = useState<number | null>(null), box = useRef<HTMLDivElement>(null), [w, setW] = useState(500);
  useEffect(() => { const o = new ResizeObserver(() => setW(box.current!.clientWidth)); o.observe(box.current!); return () => o.disconnect(); }, []);
  const H = 170, top = 10, bot = 22, max = Math.max(1, ...series.flatMap((s) => s.data)), min = Math.min(0, ...series.flatMap((s) => s.data)), x = (i: number) => 4 + (i * (w - 8)) / Math.max(1, days.length - 1), y = (v: number) => top + (1 - (v - min) / (max - min)) * (H - top - bot), i = h ?? days.length - 1;
  const lbl = (d: string) => `${Number(d.slice(8))}.${d.slice(5, 7)}`;
  return <div className="chart" ref={box}><div className="lg"><b>{h === null ? 'Bugün' : lbl(days[i])}</b>{series.map((s) => <span key={s.name}><i style={{ background: s.c }} />{s.name} <b>{fmt(s.data[i] ?? 0)}</b></span>)}</div>
    <svg width={w} height={H} role="img" aria-label={series.map((s) => `${s.name}: bugün ${fmt(s.data.at(-1) ?? 0)}`).join(', ')} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setH(Math.max(0, Math.min(days.length - 1, Math.round(((e.clientX - r.left - 4) / (w - 8)) * (days.length - 1))))); }} onPointerLeave={() => setH(null)}>
      {[0, 0.5, 1].map((p) => <line key={p} x1="0" x2={w} y1={top + p * (H - top - bot)} y2={top + p * (H - top - bot)} className="gl" />)}<text x="2" y={top + 11} className="ax">{fmt(max)}</text>
      {series.map((s, k) => <g key={s.name}>{k === 0 && <path d={`M${x(0)} ${y(min)}${s.data.map((v, j) => `L${x(j)} ${y(v)}`).join('')}L${x(days.length - 1)} ${y(min)}Z`} fill={s.c} opacity=".13" />}<path d={s.data.map((v, j) => `${j ? 'L' : 'M'}${x(j)} ${y(v)}`).join('')} fill="none" stroke={s.c} strokeWidth="2" strokeLinejoin="round" /><circle cx={x(i)} cy={y(s.data[i] ?? 0)} r="4" fill={s.c} /></g>)}
      {[0, Math.floor((days.length - 1) / 2), days.length - 1].map((j, n) => <text key={j} x={x(j)} y={H - 5} className="ax" textAnchor={n === 0 ? 'start' : n === 2 ? 'end' : 'middle'}>{lbl(days[j])}</text>)}
    </svg></div>;
}
export const Bars = ({ rows, fmt = num }: { rows: { k: string; n: number }[]; fmt?: (n: number) => string }) => { const m = Math.max(1, ...rows.map((r) => r.n)); return <div className="bars">{rows.map((r) => <div key={r.k}><span>{r.k}</span><i><b style={{ width: `${(r.n / m) * 100}%` }} /></i><em>{fmt(r.n)}</em></div>)}</div>; };
export const Tabs = ({ v, set, items }: { v: string; set: (k: string) => void; items: [string, string][] }) => <div className="tabs" role="tablist">{items.map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={v === k} onClick={() => set(k)}>{n}</button>)}</div>;
export const cityName = (id: string) => CITIES.find((c) => c.id === id)?.name ?? id;
