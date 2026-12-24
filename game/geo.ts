/** Ülke, bölge ve şehirler. Kimlikler kayıtlarda saklanır, değiştirilmez. Sunucu, paneldeki değişiklikleri setGeo ile üstüne ekler. */
import raw from './geo-data.json' with { type: 'json' };
import { GameError } from './types.ts';

export type Names = Partial<Record<string, string>>;
export interface RegionCfg { id: string; name: string; n?: Names }
export interface CountryCfg {
  id: string; name: string; n?: Names; active: boolean;
  /** Başlangıç ülkesi olarak seçilebilir mi. */ startable: boolean;
  /** İşletme açmak için en düşük oyuncu seviyesi. */ level: number;
  rent: number; demand: number; ship: number;
  /** Bir şehirde aynı anda gösterilecek en çok sponsor. */ ads: number;
  /** Harita sürümü; 0 = harita yok, yalnız liste. */ map: number;
  regions: RegionCfg[];
}
export interface DistrictCfg { id: string; name: string; rent: number; demand: number }
export const PROFILES = ['ticaret', 'hizmet', 'liman', 'sanayi', 'turizm', 'tarim', 'lojistik'] as const;
export type Profile = (typeof PROFILES)[number];
export interface CityCfg {
  id: string; country: string; region: string; name: string; n?: Names;
  /** Haritadaki yer: genişliği 1000 olan ülke haritasında. */ x: number; y: number;
  active: boolean; big?: number; profile: Profile[];
  customer: number; trade: number; rival: number; rent: number; prod: number; ship: number;
  /** Açılabilecek sektörler; boş veya yok = hepsi. */ sectors?: string[];
  /** Panelden eklenen adlı semtler. */ districts?: DistrictCfg[];
  /** Yüklenen şehir görseli kimliği. */ img?: string; ads?: number;
}
export const COEF = ['customer', 'trade', 'rival', 'rent', 'prod', 'ship'] as const;
export type Coef = (typeof COEF)[number];
export const COEF_MIN = 0.7, COEF_MAX = 1.3;

const d = (id: string, name: string, rent: number, demand: number): DistrictCfg => ({ id, name, rent, demand });
const NAMED: Record<string, DistrictCfg[]> = {
  '34': [d('34-kadikoy', 'Kadıköy', 1.2, 1.12), d('34-umraniye', 'Ümraniye', 1, 1.02), d('34-esenyurt', 'Esenyurt', 0.85, 0.95)],
  '06': [d('06-cankaya', 'Çankaya', 1.12, 1.08), d('06-kecioren', 'Keçiören', 0.92, 0.98), d('06-etimesgut', 'Etimesgut', 0.88, 0.95)],
  '35': [d('35-konak', 'Konak', 1.12, 1.08), d('35-bornova', 'Bornova', 1, 1.03), d('35-buca', 'Buca', 0.88, 0.95)],
  '16': [d('16-nilufer', 'Nilüfer', 1.05, 1.04), d('16-osmangazi', 'Osmangazi', 0.95, 1), d('16-yildirim', 'Yıldırım', 0.85, 0.94)],
  '07': [d('07-muratpasa', 'Muratpaşa', 1.12, 1.08), d('07-konyaalti', 'Konyaaltı', 1.05, 1.04), d('07-kepez', 'Kepez', 0.86, 0.94)],
};
export const ZONES = { merkez: d('merkez', 'Şehir merkezi', 1.12, 1.07), mahalle: d('mahalle', 'Mahalle', 1, 1), cevre: d('cevre', 'Şehir çevresi', 0.87, 0.95) };
export type ZoneId = keyof typeof ZONES;
export const districtsOf = (c: CityCfg): DistrictCfg[] => {
  const named = [...(NAMED[c.id] ?? []), ...(c.districts ?? [])];
  return named.length ? named : Object.values(ZONES).map((z) => ({ ...z, id: `${c.id}-${z.id}` }));
};
/** Genel semtse çeviri anahtarı, adlı semtse null. */
export const zoneOf = (id: string): ZoneId | null => { const z = id.slice(id.lastIndexOf('-') + 1); return z in ZONES ? (z as ZoneId) : null; };

export interface GeoPatch { countries: (Partial<CountryCfg> & { id: string })[]; cities: (Partial<CityCfg> & { id: string })[] }
const BASE = raw as unknown as { countries: CountryCfg[]; cities: CityCfg[] };
export const DEFAULT_GEO = BASE;
export let COUNTRIES: CountryCfg[] = BASE.countries;
export let CITIES: CityCfg[] = BASE.cities;
let cityMap = new Map<string, CityCfg>(), countryMap = new Map<string, CountryCfg>();
const merge = <T extends { id: string }>(a: T[], b: (Partial<T> & { id: string })[]) => { const m = new Map(a.map((x) => [x.id, x])); for (const x of b) m.set(x.id, { ...m.get(x.id), ...x } as T); return [...m.values()]; };
export function setGeo(p: GeoPatch = { countries: [], cities: [] }) {
  COUNTRIES = merge(BASE.countries, p.countries); CITIES = merge(BASE.cities, p.cities);
  cityMap = new Map(CITIES.map((c) => [c.id, c])); countryMap = new Map(COUNTRIES.map((c) => [c.id, c]));
}
setGeo();
export const cityOf = (id: string) => cityMap.get(id);
export const countryOf = (id: string) => countryMap.get(id);
export const citiesIn = (country: string) => CITIES.filter((c) => c.country === country);
/** Veride bir dil yoksa o dilde yerel ad kullanılıyordur; panelden eklenen dillerde İngilizce ad gösterilir. */
const KNOWN = ['tr', 'en', 'de', 'fr', 'es', 'ar'];
export const placeName = (o: { name: string; n?: Names } | undefined, lang: string) => (o ? o.n?.[lang] ?? (KNOWN.includes(lang) ? undefined : o.n?.en) ?? o.name : '');
export function districtOf(id: string): { city: CityCfg; district: DistrictCfg } {
  for (let i = id.lastIndexOf('-'); i > 0; i = id.lastIndexOf('-', i - 1)) {
    const city = cityMap.get(id.slice(0, i)); if (!city) continue;
    const district = districtsOf(city).find((x) => x.id === id);
    if (district) return { city, district };
    // Şehre sonradan adlı semt eklenirse eski genel semtteki işletmeler geçerli kalır.
    const z = zoneOf(id); if (z && id === `${city.id}-${z}`) return { city, district: { ...ZONES[z], id } };
  }
  throw new Error('unknown district ' + id);
}

/** Şehir karakterinin öne çıkardığı sektörler: yalnız talebi artırır, kâr oranını değil. */
const FAVOR: Record<Profile, string[]> = { ticaret: ['market', 'fastfood'], hizmet: ['kafe', 'fastfood'], liman: ['market'], sanayi: ['firin', 'fastfood'], turizm: ['kafe', 'fastfood'], tarim: ['firin', 'market'], lojistik: ['fastfood'] };
export const favoredSectors = (c: CityCfg) => [...new Set(c.profile.flatMap((p) => FAVOR[p] ?? []))].filter((s) => sectorAllowed(c, s));
export const sectorAllowed = (c: CityCfg, sector: string) => !c.sectors?.length || c.sectors.includes(sector);
export const FAVOR_BONUS = 1.04;
const clamp = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v)) * 1000) / 1000;
/**
 * İşletmenin sözleşme katsayıları. Açılışta bir kez hesaplanıp işletmeyle saklanır; sonradan geriye dönük değişmez.
 * Sınırlar, hiçbir ülke veya şehrin kontrolsüz üstünlük sağlamamasını garanti eder. %20/%80 dağılımına dokunmaz.
 */
export function placeCoefs(c: CityCfg, x: { rent: number; demand: number }, sector: string) {
  const k = countryMap.get(c.country);
  return {
    demand: clamp((0.7 * c.customer + 0.3 * c.trade) * (1 - 0.2 * (c.rival - 1)) * (k?.demand ?? 1) * x.demand * (favoredSectors(c).includes(sector) ? FAVOR_BONUS : 1), 0.8, 1.25),
    rent: clamp(c.rent * (k?.rent ?? 1) * x.rent, 0.6, 1.25),
    lead: clamp((c.ship * (k?.ship ?? 1)) / (0.5 + 0.5 * c.prod), 0.6, 1.6),
  };
}
/** Şirket kuruluşu: ülke ve şehir eşleşmesi sunucuda denetlenir. */
export function checkStart(cityId: unknown, countryId?: unknown): CityCfg {
  const c = cityMap.get(String(cityId)), k = c && countryMap.get(c.country);
  if (!c || !k) throw new GameError('CITY_CLOSED', 403);
  if (countryId !== undefined && countryId !== c.country) throw new GameError('COUNTRY_MISMATCH', 400);
  if (!k.active || !k.startable || k.level > 1) throw new GameError('COUNTRY_CLOSED', 403);
  if (!c.active) throw new GameError('CITY_CLOSED', 403);
  return c;
}
export const startCountries = () => COUNTRIES.filter((c) => c.active && c.startable && c.level <= 1 && CITIES.some((x) => x.country === c.id && x.active));
/** İşletme açmak için bu şehirde eksik olan koşul; null = açılabilir. */
export function cityLock(c: CityCfg, home: { cityId: string; countryId: string }, level: number, need: { branch: number; abroad: number }): { code: 'closed' } | { code: 'branch_city' | 'abroad' | 'country'; level: number } | null {
  if (c.id === home.cityId) return null;
  const k = countryMap.get(c.country);
  if (!c.active || !k?.active) return { code: 'closed' };
  if (c.country !== home.countryId) { if (level < need.abroad) return { code: 'abroad', level: need.abroad }; if (level < k.level) return { code: 'country', level: k.level }; }
  return level < need.branch ? { code: 'branch_city', level: need.branch } : null;
}
