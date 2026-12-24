/** Kaynak metin Türkçedir; başka dil için sözlük eklenir: DICT.en['Kasa'] = 'Till' */
const DICT: Record<string, Record<string, string>> = { tr: {} };
export let lang = 'tr';
export const setLang = (l: string) => { lang = l; };
export const t = (s: string) => DICT[lang]?.[s] ?? s;
export const locale = () => (lang === 'tr' ? 'tr-TR' : 'en-US');

export const num = (n: number, d = 0) => n.toLocaleString(locale(), { maximumFractionDigits: d });
/** Tam tutar; küçük tutarda sent varsa gösterilir. */
export function money(cents: number) {
  const a = Math.abs(cents);
  const frac = a < 1000_00 && a % 100 !== 0 ? 2 : 0;
  return `${cents < 0 ? '-' : ''}$${(frac ? a / 100 : Math.floor(a / 100)).toLocaleString(locale(), { minimumFractionDigits: frac, maximumFractionDigits: frac })}`;
}
export function short(cents: number) {
  const a = Math.abs(cents) / 100;
  if (a < 100_000) return money(cents);
  const [v, u] = a >= 1e12 ? [a / 1e12, 'T'] : a >= 1e9 ? [a / 1e9, 'B'] : a >= 1e6 ? [a / 1e6, 'M'] : [a / 1e3, 'K'];
  // Aşağı yuvarla: bakiyeyi olduğundan yüksek gösterme.
  return `${cents < 0 ? '-' : ''}$${(Math.floor(v * 10) / 10).toLocaleString(locale())}${u}`;
}
export function dur(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s} sn`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 && m < 10 ? `${m} dk ${s % 60} sn` : `${m} dk`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} sa${m % 60 ? ` ${m % 60} dk` : ''}` : `${Math.floor(h / 24)} gün`;
}
export const date = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });

const ERR: Record<string, string> = {
  INSUFFICIENT_FUNDS: 'Kasada yeterli para yok.', JOB_RUNNING: 'Önce elindeki işi bitir.', NO_CUSTOMER: 'Şu an bekleyen müşteri yok.',
  SHELF_EMPTY: 'Raf boş. Önce depodan ürün yerleştir.', SHELF_FULL: 'Raflar zaten dolu.', DEPOT_EMPTY: 'Depo boş. Tedarikçiden ürün sipariş et.',
  DEPOT_FULL: 'Depoda bu kadar yer yok.', NO_SLOT: 'Kadro dolu. İşletmeyi geliştirerek yer aç.', BUSINESS_LIMIT: 'Bu seviyede daha fazla işletme açamazsın.',
  UPGRADE_RUNNING: 'Devam eden bir geliştirme var.', NOT_OPEN_YET: 'İşletme henüz açılmadı.', IN_ARREARS: 'Önce birikmiş kira ve maaş açığını kapat.',
  USERNAME_TAKEN: 'Bu kullanıcı adı alınmış.', COMPANY_TAKEN: 'Bu şirket adı alınmış.', BAD_LOGIN: 'Kullanıcı adı veya parola yanlış.', INVALID_NAME: 'Ad uygun değil. 2–24 karakter kullan; emoji ve < > kullanma.',
  RATE_LIMITED: 'Çok hızlı denedin. Biraz bekle.', NETWORK: 'Sunucuya ulaşılamıyor. Bağlantını kontrol et.', UNAUTHORIZED: 'Oturumun kapandı. Yeniden giriş yap.',
  CITY_CLOSED: 'Bu şehir henüz açılmadı.', PROMO_INVALID: 'Bu kod geçerli değil.', PROMO_EXPIRED: 'Bu kodun süresi veya kullanım hakkı bitmiş.', PROMO_USED: 'Bu kodu zaten kullandın.', PROMO_LEVEL: 'Bu kod senin seviyen için değil.', REGISTRATION_CLOSED: 'Yeni kayıt şu an kapalı.', APPEAL_EXISTS: 'Bu ceza için itirazın zaten alınmış.',
  ALREADY_CLAIMED: 'Bu ödülü zaten aldın.', QUEST_INCOMPLETE: 'Görev henüz tamamlanmadı.',
};
export const errText = (e: { code?: string; data?: { level?: number; feature?: string; missing?: number; reason?: string; endsAt?: number | null } }) =>
  e.code === 'LEVEL_LOCKED' ? `${e.data?.feature}, seviye ${at(e.data?.level ?? 1)} açılır.`
  : e.code === 'RESTRICTED' ? `Bu işlem hesabında kısıtlı${e.data?.endsAt ? ` (${date(e.data.endsAt)} tarihine kadar)` : ''}. Neden: ${e.data?.reason}`
  : e.code === 'SWITCHED_OFF' ? `${e.data?.feature} geçici olarak kapalı.`
  : e.code === 'INSUFFICIENT_FUNDS' && e.data?.missing ? `Kasada ${money(e.data.missing)} eksik.`
  : ERR[e.code ?? ''] ?? 'İşlem tamamlanamadı. Tekrar dene.';

/** Sayıya gelen bulunma eki: 6'da, 8'de, 10'da, 13'te, 40'ta. */
export function at(n: number) {
  const one = ['', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'][n % 10], ten = ['', 'da', 'de', 'da', 'ta', 'de', 'ta', 'te', 'de', 'da'][Math.floor(n / 10) % 10];
  return `${n}'${n % 10 ? one : n % 100 ? ten : 'de'}`;
}
