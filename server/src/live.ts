import type pg from 'pg';
import { DEFAULT_TUNING, GameError, setConfigTimeline, useConfigAt, type ConfigRelease } from '@ps/game';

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
  maintenance: { on: false, message: '', until: null as number | null },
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
  private pool: pg.Pool;
  constructor(pool: pg.Pool) { this.pool = pool; }
  async reload() {
    const s = (await this.pool.query("SELECT value FROM app_setting WHERE key='main'")).rows[0]?.value;
    this.settings = { ...structuredClone(DEFAULT_SETTINGS), ...s, approval: { ...DEFAULT_SETTINGS.approval, ...s?.approval } };
    this.releases = (await this.pool.query('SELECT id, effective_at, data FROM config_release WHERE cancelled_at IS NULL ORDER BY effective_at, id')).rows.map((r) => ({ version: r.id, at: Number(r.effective_at), data: r.data }));
    setConfigTimeline(this.releases);
    useConfigAt(Date.now());
  }
  latest() { return this.releases.at(-1)?.data ?? DEFAULT_TUNING; }
  /** Oyuncu API'sine giriş koşulları. */
  gate(version: string | undefined) {
    const s = this.settings;
    if (s.maintenance.on) throw new GameError('MAINTENANCE', 503, { message: s.maintenance.message, until: s.maintenance.until });
    if (s.minVersion && version && /^\d+(\.\d+){0,3}$/.test(version) && older(version, s.minVersion)) throw new GameError('UPDATE_REQUIRED', 426, { version: s.latestVersion || s.minVersion });
  }
  checkSwitch(action: string) {
    for (const k of this.settings.disabled) if (SWITCHES[k]?.actions.includes(action)) throw new GameError('SWITCHED_OFF', 503, { feature: SWITCHES[k].name });
  }
}
