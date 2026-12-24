import { Fragment, createElement, useSyncExternalStore, type ReactNode } from 'react';
import { DEFAULT_LANG, LANGS, configTexts, defaultConfigTexts, fill, pickLang, placeName, type Dict, type Lang, type Names } from '@ps/game';
import tr from '../../game/i18n/tr.json';
import { local } from './local.ts';

/** Türkçe pakette hazırdır; diğer diller yalnız seçilince yüklenir. */
const LOAD: Record<string, () => Promise<{ default: Dict }>> = {
  en: () => import('../../game/i18n/en.json'), de: () => import('../../game/i18n/de.json'), fr: () => import('../../game/i18n/fr.json'),
  es: () => import('../../game/i18n/es.json'), ar: () => import('../../game/i18n/ar.json'),
};
export let lang = 'tr';
export let langs: Lang[] = LANGS;
let base: Dict = tr, spare: Dict = {}, over: Dict = {}, tick = 0;
const subs = new Set<() => void>();
const changed = () => { tick++; subs.forEach((f) => f()); };
export const useLang = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => tick);

const raw = (k: string) => over[k] ?? base[k] ?? spare[k] ?? (tr as Dict)[k] ?? k;
export const t = (k: string, v?: Record<string, string | number>) => fill(raw(k), v);
/** Metnin içine bileşen yerleştirir. */
export const tx = (k: string, v: Record<string, ReactNode>): ReactNode => raw(k).split(/(\{\w+\})/).map((p, i) => createElement(Fragment, { key: i }, /^\{\w+\}$/.test(p) ? v[p.slice(1, -1)] : p));
/** Ayardan gelen adlar (sektör, ürün, özellik, unvan). Türkçede paneldeki ad geçerlidir; ad değiştiyse paketteki eski çeviri kullanılmaz. */
export function cfg(k: string, name: string) {
  if (lang === 'tr') return name;
  return over[k] ?? (defaultConfigTexts()[k] === name ? base[k] ?? spare[k] : undefined) ?? name;
}
/** Sunucu hatasındaki anahtar. */
export const keyText = (k: string, v?: Record<string, string | number>) => { const n = configTexts()[k]; return n !== undefined ? cfg(k, n) : t(k, v); };
export const place = (o: { name: string; n?: Names } | undefined) => placeName(o, lang);
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i').replace(/ß/g, 'ss');
/** Arapçada da rakamlar 0-9 kalır; tutarlar bütün oyuncularda aynı okunur. */
export const locale = () => (lang === 'tr' ? 'tr-TR' : lang === 'ar' ? 'ar-u-nu-latn' : lang);

export interface LangServer { i18n(): Promise<{ default: string; langs: Lang[] }>; texts(code: string, v: number): Promise<Dict>; saveLang(code: string): Promise<void>; hasSession(): boolean }
let server: LangServer | null = null, fallback = DEFAULT_LANG;
const read = <T>(k: string): T | null => { try { return JSON.parse(local.get(k) ?? 'null'); } catch { return null; } };
export const chosen = () => local.get('ps.lang');
let want = '';
async function apply(code: string) {
  want = code;
  const [a, b] = await Promise.all([code === 'tr' ? { default: tr as Dict } : LOAD[code]?.() ?? { default: {} as Dict }, code === 'tr' || code === 'en' ? { default: {} as Dict } : LOAD.en()]);
  const info = langs.find((l) => l.code === code), kept = read<{ v: number; texts: Dict }>('ps.i18n.' + code);
  if (want !== code) return; // bu arada başka dil seçildi
  base = a.default; spare = b.default; over = kept?.texts ?? {}; lang = code;
  document.documentElement.lang = code; document.documentElement.dir = info?.rtl ? 'rtl' : 'ltr';
  document.title = t('app.name');
  changed();
  if (server && info?.v && kept?.v !== info.v) server.texts(code, info.v).then((texts) => { local.set('ps.i18n.' + code, JSON.stringify({ v: info.v, texts })); if (lang === code) { over = texts; changed(); } }, () => {});
}
const auto = () => pickLang(navigator.languages?.length ? navigator.languages : [navigator.language ?? ''], langs, fallback);
/** Açılış: önce oyuncunun seçimi, yoksa telefon dili. Sunucudaki dil listesi arkadan gelir. */
export async function startLang(s: LangServer | null) {
  server = s;
  const kept = read<{ default: string; langs: Lang[] }>('ps.langs'); if (kept?.langs?.length && s) { langs = kept.langs; fallback = kept.default; }
  const pick = () => { const c = chosen(); return c && langs.some((l) => l.code === c) ? c : auto(); };
  await apply(pick()).catch(() => apply('tr'));
  s?.i18n().then((r) => { if (!r.langs.length) return; langs = r.langs; fallback = r.default; local.set('ps.langs', JSON.stringify(r)); return apply(pick()); }, () => {});
}
export async function chooseLang(code: string) {
  local.set('ps.lang', code); await apply(code);
  if (server?.hasSession()) server.saveLang(code).catch(() => {});
}
/** Girişten sonra: bu cihazda seçim yapılmadıysa hesaptaki dil geçerli olur. */
export async function accountLang(code: string | null) {
  if (chosen()) { if (code !== lang) server?.saveLang(lang).catch(() => {}); }
  else if (code && code !== lang && langs.some((l) => l.code === code)) { local.set('ps.lang', code); await apply(code); }
}
