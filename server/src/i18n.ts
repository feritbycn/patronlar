import { LANGS, configTexts, defaultConfigTexts, holes, type Dict } from '@ps/game';
import tr from '../../game/i18n/tr.json' with { type: 'json' };
import en from '../../game/i18n/en.json' with { type: 'json' };
import de from '../../game/i18n/de.json' with { type: 'json' };
import fr from '../../game/i18n/fr.json' with { type: 'json' };
import es from '../../game/i18n/es.json' with { type: 'json' };
import ar from '../../game/i18n/ar.json' with { type: 'json' };

export const BUILTIN: Record<string, Dict> = { tr, en, de, fr, es, ar };
export const isBuiltin = (code: string) => LANGS.some((l) => l.code === code);
/** Çevrilmesi gereken bütün metinler (Türkçe kaynak). Sektör, ürün gibi adlar yürürlükteki ayardan gelir. */
export function sourceTexts(over: Dict = {}): Dict { return { ...(tr as Dict), ...over, ...configTexts() }; }
/** Bir dilde görünen metin; yoksa undefined. Ayar adı panelden değiştiyse paketteki eski çeviri sayılmaz. */
export function textIn(lang: string, key: string, src: Dict, over: Dict): string | undefined {
  if (over[key] !== undefined) return over[key];
  if (lang === 'tr') return src[key];
  const def = defaultConfigTexts()[key];
  return def !== undefined && def !== src[key] ? undefined : BUILTIN[lang]?.[key];
}
export function missing(lang: string, src: Dict, over: Dict): string[] {
  return Object.keys(src).filter((k) => { const v = textIn(lang, k, src, over); return !v?.trim() || holes(v) !== holes(src[k]); });
}
/** Sunucuda üretilen metin (ör. otomatik duyuru). */
export const say = (lang: string, key: string, over: Dict = {}) => over[key] ?? BUILTIN[lang]?.[key] ?? BUILTIN.en[key];
