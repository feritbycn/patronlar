import type { JobType, Role } from './config.ts';

export interface StaffGroup { role: Role; stars: number; count: number }
export interface Training { id: string; role: Role; toStars: number; count: number; endAt: number }
export interface StockLine { product: string; shelf: number; depot: number; carry: number }
export interface StockOrder { id: string; product: string; qty: number; cost: number; arriveAt: number }

export interface Business {
  id: string; name: string; sector: string; districtId: string;
  level: number; createdAt: number; opensAt: number;
  upgradeTo: number | null; upgradeStartAt: number | null; upgradeEndAt: number | null; upgradeCost: number;
  simAt: number;
  /** Açılış anındaki sözleşme katsayıları; sonradan geriye dönük değişmez. */
  rentCoef: number; demandCoef: number;
  /** Tedarik süresi katsayısı ve şehir; eski deneme kayıtlarında olmayabilir. */
  leadCoef?: number; cityId?: string;
  /** Temizlik, 0.3–1. */
  clean: number;
  queue: number; satisfaction: number; service: number; demandLevel: number;
  serveCarry: number; shelveCarry: number;
  rentRem: number; wageRem: number; // sent*ms kalanı, tam sayı
  cumRevenue: number; invested: number;
  autoOrder: boolean;
  rentDueAt: number; wageDueAt: number;
  staff: StaffGroup[]; trainings: Training[]; stock: StockLine[]; orders: StockOrder[];
}
export interface Job {
  id: string; businessId: string; type: JobType; startAt: number; endAt: number;
  customers: number; revenue: number; items: { product: string; qty: number }[];
}
/** Sunucuda kesinleşen kazanç; ekrandaki para animasyonu yalnız bundan üretilir. */
export interface Gain { id: string; businessId: string; by: 'sen' | 'personel'; type: JobType; customers: number; revenue: number; profit: number; exp: number }
/** Oyuncu yokken olanların özeti. */
export interface Away { ms: number; customers: number; lost: number; revenue: number; expenses: number; extra: number; profit: number; delivered: number; upgraded: number; empty: { businessId: string; product: string }[] }
export interface Player {
  id: string; name: string; company: string; logo: number; cityId: string; countryId?: string; createdAt: number; lastSeen: number;
  salesTotal: number; bonusExp: number;
  /** Yönetici düzeltmesi, eksi olabilir. Ciro ve kredi hesabına girmez. */
  adminExp?: number;
  /** Uygulama açıkken geçen süre (ms). */
  playMs?: number;
  served: number; shelved: number; ordered: number; hired: number; upgraded: number;
  claimed: string[];
}
export interface DayStat {
  businessId: string; day: string; revenue: number; profit: number; rent: number; wages: number; extra: number; fund: number;
  customers: number; lost: number;
}
export interface LedgerTx {
  id: string; at: number; reason: string; source: string; businessId: string | null; configVersion: string;
  entries: { account: string; amount: number }[];
}
/** Bir oyuncunun tüm yazılabilir durumu. Store bunu tek işlemde kilitleyip kaydeder. */
export interface Aggregate {
  player: Player; businesses: Business[]; jobs: Job[];
  accounts: Record<string, number>;
  /** Bu işlemde oluşan yeni kayıtlar. */
  newTx: LedgerTx[]; dayDelta: DayStat[];
  /** Son hesaplamanın sonuçları; kaydedilmez. */
  gains?: Gain[]; away?: Away | null; events?: { delivered: number; upgraded: number };
}
export interface Store {
  create(agg: Aggregate): Promise<void>;
  /** Oyuncuyu kilitler, fn'i çalıştırır, atomik kaydeder. fn hata atarsa hiçbir şey yazılmaz. */
  withPlayer<T>(playerId: string, fn: (agg: Aggregate) => T, idem?: { key: string; name: string }): Promise<T>;
  days(playerId: string, businessId: string | null, fromDay: string): Promise<DayStat[]>;
  ledger(playerId: string, limit: number): Promise<LedgerTx[]>;
}
export class GameError extends Error {
  code: string; status: number; data?: Record<string, unknown>;
  constructor(code: string, status = 400, data?: Record<string, unknown>) { super(code); this.code = code; this.status = status; this.data = data; }
}
