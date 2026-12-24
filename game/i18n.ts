/** Çeviri altyapısı: metinler game/i18n/<dil>.json dosyalarında durur; panelden yapılan düzeltmeler üstüne gelir. */
import { DEFAULT_TUNING, SECTORS, TITLES, FEATURES } from './config.ts';

export type Dict = Record<string, string>;
export interface Lang { code: string; name: string; rtl: boolean; v?: number }
export const LANGS: Lang[] = [
  { code: 'tr', name: 'Türkçe', rtl: false }, { code: 'en', name: 'English', rtl: false }, { code: 'de', name: 'Deutsch', rtl: false },
  { code: 'fr', name: 'Français', rtl: false }, { code: 'es', name: 'Español', rtl: false }, { code: 'ar', name: 'العربية', rtl: true },
];
export const DEFAULT_LANG = 'en';
export const LANG_RE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;
export const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
export const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s);
/** Cihaz dilleri sırayla denenir; desteklenen yoksa varsayılan. */
export function pickLang(wanted: readonly string[], have: { code: string }[], fallback: string) {
  for (const w of wanted) { const l = w.toLowerCase(); const x = have.find((h) => h.code === l) ?? have.find((h) => h.code === l.split('-')[0]); if (x) return x.code; }
  return have.some((h) => h.code === fallback) ? fallback : have[0]?.code ?? DEFAULT_LANG;
}
/** Ayarlardan gelen adların anahtarları: panelden eklenen sektör, ürün ve unvanlar da çeviri listesine girer. */
export function configTexts(t: { sectors: typeof SECTORS; features: typeof FEATURES; titles: typeof TITLES } = { sectors: SECTORS, features: FEATURES, titles: TITLES }): Dict {
  const o: Dict = {};
  for (const s of t.sectors) { o[`sector.${s.id}`] = s.name; for (const p of s.products) o[`product.${s.id}.${p.id}`] = p.name; }
  for (const f of t.features) { o[`feature.${f.id}`] = f.name; o[`feature.${f.id}.info`] = f.info; }
  for (const x of t.titles) o[`title.${x[0]}`] = x[1];
  return o;
}
export const defaultConfigTexts = () => configTexts(DEFAULT_TUNING);
