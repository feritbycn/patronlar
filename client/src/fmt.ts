import { cfg, keyText, lang, locale, t } from './i18n.ts';
import type { QuestCfg } from '@ps/game';
import { sectorOf, titleOf } from '@ps/game';

export const num = (n: number, d = 0) => n.toLocaleString(locale(), { maximumFractionDigits: d });
/** 0.2 → %20 / 20% */
export const pct = (v: number, d = 0) => v.toLocaleString(locale(), { style: 'percent', maximumFractionDigits: d });
/** Tam tutar; küçük tutarda sent varsa gösterilir. */
export function money(cents: number) {
  const a = Math.abs(cents);
  const frac = a < 1000_00 && a % 100 !== 0 ? 2 : 0;
  return ltr(`${cents < 0 ? '-' : ''}$${(frac ? a / 100 : Math.floor(a / 100)).toLocaleString(locale(), { minimumFractionDigits: frac, maximumFractionDigits: frac })}`);
}
/** Sağdan sola yazıda işaret ve para simgesi yer değiştirmesin. */
const ltr = (s: string) => (document.documentElement.dir === 'rtl' ? `\u2066${s}\u2069` : s);
export function short(cents: number) {
  const a = Math.abs(cents) / 100;
  if (a < 100_000) return money(cents);
  const [v, u] = a >= 1e12 ? [a / 1e12, 'T'] : a >= 1e9 ? [a / 1e9, 'B'] : a >= 1e6 ? [a / 1e6, 'M'] : [a / 1e3, 'K'];
  // Aşağı yuvarla: bakiyeyi olduğundan yüksek gösterme.
  return ltr(`${cents < 0 ? '-' : ''}$${(Math.floor(v * 10) / 10).toLocaleString(locale())}${u}`);
}
const unit = (n: number, u: string) => n.toLocaleString(locale(), { style: 'unit', unit: u, unitDisplay: u === 'day' ? 'long' : 'short' });
export function dur(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return unit(s, 'second');
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 && m < 10 ? `${unit(m, 'minute')} ${unit(s % 60, 'second')}` : unit(m, 'minute');
  const h = Math.floor(m / 60);
  return h < 48 ? `${unit(h, 'hour')}${m % 60 ? ` ${unit(m % 60, 'minute')}` : ''}` : unit(Math.floor(h / 24), 'day');
}
export const perH = (v: string) => t('u.perHour', { v });
export const date = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
export const full = (ms: number) => new Date(ms).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });
export const stamp = (ms: number) => new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const join = (a: string[]) => a.join(lang === 'ar' ? '، ' : ', ');

/* ---- Ayardan gelen adlar ---- */
export const sectorName = (id: string) => cfg(`sector.${id}`, sectorOf(id).name);
export const productName = (sector: string, id: string) => cfg(`product.${sector}.${id}`, sectorOf(sector).products.find((p) => p.id === id)!.name);
export const featName = (f: { id: string; name: string }) => cfg(`feature.${f.id}`, f.name);
export const featInfo = (f: { id: string; info: string }) => cfg(`feature.${f.id}.info`, f.info);
export const titleName = (level: number) => { const x = titleOf(level); return cfg(`title.${x[0]}`, x[1]); };
export const tierName = (i: number) => t(`tier.${i}`);
/** Türkçede paneldeki görev adı; diğer dillerde hedef türünden üretilir, panelden eklenen görev de çevrilmiş olur. */
export const questTitle = (q: QuestCfg) => (lang === 'tr' ? q.title : t(`quest.${q.counter}`, { n: q.counter === 'sales' ? money(q.target) : num(q.target) }));

type Err = { code?: string; data?: { level?: number; key?: string; n?: number; city?: string; missing?: number; reason?: string; endsAt?: number | null } };
const ERR = ['JOB_RUNNING', 'NO_CUSTOMER', 'SHELF_EMPTY', 'ALREADY_CLEAN', 'SHELF_FULL', 'DEPOT_EMPTY', 'DEPOT_FULL', 'NO_SLOT', 'BUSINESS_LIMIT', 'UPGRADE_RUNNING', 'NOT_OPEN_YET', 'IN_ARREARS', 'USERNAME_TAKEN', 'COMPANY_TAKEN', 'BAD_LOGIN', 'INVALID_NAME', 'RATE_LIMITED', 'NETWORK', 'UNAUTHORIZED', 'CITY_CLOSED', 'COUNTRY_CLOSED', 'COUNTRY_MISMATCH', 'SECTOR_NOT_HERE', 'PROMO_INVALID', 'PROMO_EXPIRED', 'PROMO_USED', 'PROMO_LEVEL', 'REGISTRATION_CLOSED', 'APPEAL_EXISTS', 'ALREADY_CLAIMED', 'QUEST_INCOMPLETE', 'INSUFFICIENT_FUNDS'];
export function errText(e: Err) {
  const d = e.data ?? {}, what = d.key ? keyText(d.key, { n: d.n ?? 0 }) : t('err.thisFeature');
  if (e.code === 'LEVEL_LOCKED') return t('err.level', { what, n: d.level ?? 1 });
  if (e.code === 'RESTRICTED') return d.endsAt ? t('err.restrictedUntil', { date: date(d.endsAt), reason: d.reason ?? '' }) : t('err.restricted', { reason: d.reason ?? '' });
  if (e.code === 'SWITCHED_OFF' || e.code === 'NOT_AVAILABLE') return t('err.off', { what });
  if (e.code === 'INSUFFICIENT_FUNDS' && d.missing) return t('err.short', { v: money(d.missing) });
  return t(ERR.includes(e.code ?? '') ? `err.${e.code}` : 'err.other');
}
