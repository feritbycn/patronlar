import type pg from 'pg';
import { DEFAULT_LANG, DEFAULT_TUNING, GameError, LANGS, normalizeTuning, setConfigTimeline, setGeo, useConfigAt, type ConfigRelease, type Dict, type GeoPatch, type Lang } from '@ps/game';

export const SWITCHES: Record<string, { name: string; actions: string[] }> = {
  isletme: { name: 'Yeni işletme açma', actions: ['openBusiness'] },
  personel: { name: 'İşe alım ve eğitim', actions: ['hire', 'train'] },
  gelistirme: { name: 'İşletme geliştirme', actions: ['upgrade'] },
  siparis: { name: 'Ürün siparişi', actions: ['order'] },
  elisi: { name: 'El işi (hizmet ve raf)', actions: ['serve', 'shelve'] },
  gorev: { name: 'Görev ödülleri', actions: ['claimQuest'] },
  kod: { name: 'Ödül kodları', actions: ['promo'] },
};
export const DEFAULT_SETTINGS = {
  maintenance: { on: false, message: '', until: null as number | null, i18n: {} as Record<string, string> },
  registration: true, minVersion: '', latestVersion: '',
  disabled: [] as string[],
  /** Bu tutarın üstündeki bakiye değişikliği ikinci yönetici onayı ister; 0 = kapalı. */
  approval: { usd: 100_000_00, gold: 10_000, gem: 1_000, exp: 10_000, config: false },
};
export type Settings = typeof DEFAULT_SETTINGS;
const older = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };

/** Bellekte tutulan canlı ayarlar; panelden değişince hemen, başka süreç değiştirdiyse en geç 15 saniyede yenilenir. */
export class Live {
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  releases: ConfigRelease[] = [];
  /** Panelden yapılan coğrafya değişiklikleri ve sürüm numarası. */
  geo: GeoPatch = { countries: [], cities: [] }; geoV = 0;
  langs: (Lang & { active: boolean; builtin: boolean })[] = LANGS.map((l) => ({ ...l, active: true, builtin: true, v: 0 }));
  defaultLang = DEFAULT_LANG;
  texts: Record<string, Dict> = {};
  private pool: pg.Pool;
  constructor(pool: pg.Pool) { this.pool = pool; }
  async reload() {
    const s = (await this.pool.query("SELECT value FROM app_setting WHERE key='main'")).rows[0]?.value;
    this.settings = { ...structuredClone(DEFAULT_SETTINGS), ...s, maintenance: { ...DEFAULT_SETTINGS.maintenance, ...s?.maintenance }, approval: { ...DEFAULT_SETTINGS.approval, ...s?.approval } };
    this.releases = (await this.pool.query('SELECT id, effective_at, data FROM config_release WHERE cancelled_at IS NULL ORDER BY effective_at, id')).rows.map((r) => ({ version: r.id, at: Number(r.effective_at), data: normalizeTuning(r.data) }));
    setConfigTimeline(this.releases);
    useConfigAt(Date.now());
    const [k, c] = [(await this.pool.query('SELECT id, data, updated_at FROM geo_country ORDER BY id')).rows, (await this.pool.query('SELECT id, data, updated_at FROM geo_city ORDER BY id')).rows];
    this.geo = { countries: k.map((r) => ({ ...r.data, id: r.id })), cities: c.map((r) => ({ ...r.data, id: r.id })) };
    this.geoV = Math.max(0, ...[...k, ...c].map((r) => Number(r.updated_at)));
    setGeo(this.geo);
    const rows = (await this.pool.query('SELECT * FROM language')).rows, tx = (await this.pool.query('SELECT lang, key, value, updated_at FROM translation')).rows;
    const v = (code: string) => tx.reduce((a, r) => (r.lang === code ? Math.max(a, Number(r.updated_at)) : a), 0);
    this.langs = [...LANGS.map((l) => ({ ...l, active: rows.find((r) => r.code === l.code)?.active ?? true, builtin: true, v: v(l.code) })), ...rows.filter((r) => !LANGS.some((l) => l.code === r.code)).map((r) => ({ code: r.code as string, name: r.name as string, rtl: r.rtl as boolean, active: r.active as boolean, builtin: false, v: v(r.code) }))];
    this.texts = {}; for (const r of tx) (this.texts[r.lang] ??= {})[r.key] = r.value;
    const dl = (await this.pool.query("SELECT value FROM app_setting WHERE key='lang'")).rows[0]?.value?.default; this.defaultLang = this.langs.some((l) => l.code === dl && l.active) ? dl : DEFAULT_LANG;
  }
  latest() { return this.releases.at(-1)?.data ?? DEFAULT_TUNING; }
  /** Oyuncu API'sine giriş koşulları. */
  gate(version: string | undefined, lang?: string) {
    const s = this.settings;
    if (s.maintenance.on) throw new GameError('MAINTENANCE', 503, { message: s.maintenance.i18n[lang ?? ''] || s.maintenance.message, until: s.maintenance.until });
    if (s.minVersion && version && /^\d+(\.\d+){0,3}$/.test(version) && older(version, s.minVersion)) throw new GameError('UPDATE_REQUIRED', 426, { version: s.latestVersion || s.minVersion });
  }
  checkSwitch(action: string) {
    for (const k of this.settings.disabled) if (SWITCHES[k]?.actions.includes(action)) throw new GameError('SWITCHED_OFF', 503, { feature: SWITCHES[k].name, key: `switch.${k}` });
  }
}
