/**
 * Ekonomi yapılandırması. Para birimi: sanal dolar, tam sayı SENT.
 * Bir değer değişince CONFIG_VERSION artırılır; her defter kaydı bu sürümü taşır.
 */
export const CONFIG_VERSION = '2026-12-25.2';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const PERIOD = 30 * DAY;

export let PROFIT_PERMILLE = 200; // normal net kâr %20
export const PROFIT_MAX_PERMILLE = 300; // mutlak tavan %30

export const COST_KEYS = ['urun', 'personel', 'kira', 'vergi', 'elektrik', 'su', 'dogalgaz', 'lojistik', 'bakim', 'sigorta'] as const;
export type CostKey = (typeof COST_KEYS)[number];
/** Günlük kapanışta rezervden ödenen değişken faturalar. */
export const BILL_KEYS: CostKey[] = ['vergi', 'elektrik', 'su', 'dogalgaz', 'lojistik', 'bakim', 'sigorta'];

export let START_CASH = 5_000_00;
export let DEPOSIT = 300_00;
/** Uygulama açıkken istemci yoklar; son görülmeden sonra bu kadar süre "başında" sayılır. */
export const PRESENCE_MS = 2 * 60_000;

export interface ProductCfg { id: string; name: string; price: number; qty: number; weight: number }
export interface SectorCfg {
  id: string; name: string; setup: number;
  /** Bina görseli (b01–b09); chain: yükseltme zinciri görselleri kullanılır. */
  art: string; active: boolean; minLevel: number;
  /** 1. seviyede bir kasiyerin (%100 verim) saatte hizmet ettiği müşteri. */
  k: number;
  shares: Record<CostKey, number>; // binde, toplam 800
  products: ProductCfg[];
}

const shares = (...v: number[]) => Object.fromEntries(COST_KEYS.map((c, i) => [c, v[i]])) as Record<CostKey, number>;

export let SECTORS: SectorCfg[] = [
  {
    id: 'market', name: 'Market', setup: 2_000_00, art: 'chain', active: true, minLevel: 1, k: 120,
    shares: shares(300, 150, 100, 100, 40, 20, 20, 30, 20, 20),
    products: [
      { id: 'gida', name: 'Temel gıda', price: 600, qty: 1, weight: 0.45 },
      { id: 'icecek', name: 'İçecek', price: 250, qty: 2, weight: 0.3 },
      { id: 'atistirma', name: 'Atıştırmalık', price: 200, qty: 2, weight: 0.25 },
    ],
  },
  {
    id: 'firin', name: 'Fırın', setup: 2_200_00, art: 'b09', active: true, minLevel: 1, k: 145,
    shares: shares(260, 170, 90, 100, 45, 20, 50, 25, 20, 20),
    products: [
      { id: 'ekmek', name: 'Ekmek', price: 150, qty: 2, weight: 0.5 },
      { id: 'corek', name: 'Çörek', price: 200, qty: 2, weight: 0.3 },
      { id: 'pasta', name: 'Pasta', price: 800, qty: 1, weight: 0.2 },
    ],
  },
  {
    id: 'kafe', name: 'Kafe', setup: 2_400_00, art: 'b07', active: true, minLevel: 1, k: 100,
    shares: shares(240, 190, 120, 100, 35, 25, 20, 20, 25, 25),
    products: [
      { id: 'kahve', name: 'Kahve', price: 450, qty: 1, weight: 0.5 },
      { id: 'tatli', name: 'Tatlı', price: 750, qty: 1, weight: 0.25 },
      { id: 'sandvic', name: 'Sandviç', price: 900, qty: 1, weight: 0.25 },
    ],
  },
  {
    id: 'fastfood', name: 'Hızlı yemek', setup: 2_600_00, art: 'b08', active: true, minLevel: 1, k: 90,
    shares: shares(290, 170, 100, 100, 40, 20, 30, 15, 20, 15),
    products: [
      { id: 'burger', name: 'Burger menü', price: 900, qty: 1, weight: 0.5 },
      { id: 'durum', name: 'Tavuk dürüm', price: 700, qty: 1, weight: 0.3 },
      { id: 'patates', name: 'Patates ve içecek', price: 400, qty: 1, weight: 0.2 },
    ],
  },
];
export const sectorOf = (id: string) => {
  const s = SECTORS.find((x) => x.id === id);
  if (!s) throw new Error('unknown sector ' + id);
  return s;
};
export const productCost = (s: SectorCfg, p: ProductCfg) => Math.max(1, Math.floor((p.price * s.shares.urun) / 1000));
export const ticket = (s: SectorCfg) => s.products.reduce((a, p) => a + p.weight * p.qty * p.price, 0);
export const unitsPerCustomer = (s: SectorCfg) => s.products.reduce((a, p) => a + p.weight * p.qty, 0);

/* ---------- İşletme gelişimi: 6 kademe x 5 adım ---------- */
export const TIERS = ['Küçük dükkân', 'Geniş dükkân', 'Büyük işletme', 'Mega işletme', 'Plaza', 'Holding merkezi'];
export const STEPS = 5;
export const MAX_BIZ_LEVEL = TIERS.length * STEPS;
export const tierOf = (level: number) => Math.floor((level - 1) / STEPS); // 0..5
export const stepOf = (level: number) => ((level - 1) % STEPS) + 1; // 1..5

/** Her adımda gerçek ciro kapasitesi artışı %15–30 sınırındadır. */
const GROWTH = [0.15, 0.15, 0.246, 0.272, 0.246, 0.2];
export const CAPACITY: number[] = [1];
for (let l = 1; l < MAX_BIZ_LEVEL; l++) CAPACITY.push(CAPACITY[l - 1] * (1 + GROWTH[tierOf(l)]));
/** Ekipman: ilk kademede çalışan verimini artırır, sonra sabit kalır. */
export const equip = (level: number) => Math.pow(1.15, Math.min(level, STEPS) - 1);
export let SLOTS = [2, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 18, 22, 30, 36, 44, 54, 66, 100, 120, 145, 175, 210, 300, 340, 390, 440, 500];
let PAYBACK_H = [35, 70, 190, 520, 1500, 3600]; // hedef geri ödeme (açık saat)
let UP_HOURS = [0.5, 0.75, 1, 1.5, 3, 2, 3, 4, 5, 8, 6, 8, 10, 12, 24, 16, 20, 24, 24, 36, 30, 36, 36, 36, 48, 48, 48, 48, 48, 48];
let TIER_LEVEL = [3, 4, 10, 18, 30, 40];

export const customersCap = (s: SectorCfg, level: number) => s.k * CAPACITY[level - 1];
export const revenueCap = (s: SectorCfg, level: number) => customersCap(s, level) * ticket(s); // sent/saat
const nice = (cents: number) => {
  const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(cents)) - 1));
  return Math.max(100, Math.round(cents / p) * p);
};
export function upgradeInfo(s: SectorCfg, level: number) {
  if (level >= MAX_BIZ_LEVEL) return null;
  const to = level + 1;
  const gain = (revenueCap(s, to) - revenueCap(s, level)) * (PROFIT_PERMILLE / 1000) * 0.85;
  return { to, cost: nice(gain * PAYBACK_H[tierOf(to)]), ms: UP_HOURS[level - 1] * HOUR, playerLevel: TIER_LEVEL[tierOf(to)] };
}
export let UPGRADE_CANCEL_REFUND = 0.9;

/** Kira yalnız açık saatlerde tahakkuk eder; sent/saat. */
export const rentPerHour = (s: SectorCfg, level: number, coef: number) => Math.round((revenueCap(s, level) * 0.75 * s.shares.kira * coef) / 1000);

/* ---------- Personel ---------- */
export const ROLES = ['kasa', 'reyon', 'temizlik', 'satinalma', 'mudur'] as const;
export type Role = (typeof ROLES)[number];
/** Yıldıza göre verim: %60–100. */
export let EFF = [0, 0.6, 0.7, 0.8, 0.9, 1];
export const QUALITY = [0, 0.35, 0.5, 0.7, 0.88, 1];
let WAGE_F = [0, 0.55, 0.75, 1, 1.25, 1.5];
let HIRE_H = [0, 3, 5, 10, 20, 40];
/** Görevlerin açıldığı oyuncu seviyesi, ROLES sırasıyla. Önceden alınmış çalışan etkilenmez. */
export let ROLE_LEVEL = [2, 3, 4, 5, 8];
export const roleLevel = (r: Role) => ROLE_LEVEL[ROLES.indexOf(r)];
export let STAR_LEVEL = [0, 2, 2, 5, 12, 20];
export let TRAIN_H = [0, 1, 2, 4, 8];
let TRAIN_COST_H = [0, 6, 10, 16, 24];
export const wagePerHour = (s: SectorCfg, level: number, role: Role, stars: number) =>
  Math.round((revenueCap(s, 1) * equip(level) * s.shares.personel * 0.29 * WAGE_F[stars] * (role === 'mudur' ? 1.3 : 1)) / 1000);
export const hireCost = (s: SectorCfg, level: number, role: Role, stars: number) => nice(wagePerHour(s, level, role, stars) * HIRE_H[stars]);
export const trainCost = (s: SectorCfg, level: number, role: Role, from: number) => nice(wagePerHour(s, level, role, from + 1) * TRAIN_COST_H[from]);
/** Bir kişi, bir kasiyer kapasitesinin kaç katı iş görür. */
export const ROLE_POWER: Record<Role, number> = { kasa: 1, reyon: 1.5, temizlik: 10, satinalma: 8, mudur: 0 };
export const managersNeeded = (level: number) => Math.max(1, Math.ceil(SLOTS[level - 1] / 40));

/* ---------- Stok ---------- */
export const shelfCap = (s: SectorCfg, level: number, p: ProductCfg) => Math.ceil(customersCap(s, level) * p.weight * p.qty * 1);
export const depotCap = (s: SectorCfg, level: number, p: ProductCfg) => Math.ceil(customersCap(s, level) * p.weight * p.qty * DEPOT_H);
export let DEPOT_H = 12;
/** Sen yokken satış süresi (saat): kasiyer, tam kadro, müdür, kıdemli müdür. */
export let OFFLINE_H = [4, 8, 12, 24];
/** Tedarik süresi; coef şehrin nakliye ve üretim durumundan gelir. */
export const leadMs = (level: number, coef = 1) => Math.round((3 + tierOf(level) * 2) * 60_000 * coef);
export let OPENING_STOCK_H = 3;
export const queueCap = (s: SectorCfg, level: number) => Math.max(10, Math.ceil(customersCap(s, level) / 12));

/* ---------- El işi ---------- */
export type JobType = 'serve' | 'shelve' | 'clean';
/** Hizmet, raf ve temizlik süresi (ms). Kazancı süre değil, gelen müşteri sayısı sınırlar. */
export let MANUAL_MS: Record<JobType, number> = { serve: 1_000, shelve: 1_500, clean: 1_500 };
/** Kademeye göre kasa sayısı; aynı anda bu kadar elle satış yapılabilir. */
export let REGISTERS = [1, 1, 2, 3, 4, 5];
export const registers = (level: number) => REGISTERS[tierOf(level)];
/** Bütün işletmelerde müşteri geliş çarpanı. */
export let DEMAND_F = 1;
/** Oyuncu oyunun başındayken müşteri bu kat sık gelir; aktif oynamanın karşılığı. */
export let LIVE_DEMAND = 3;
/** Temizlik 1 (temiz) ile bu taban arasındadır; bu kadar saatlik tam kapasite müşteri dükkânı tabana indirir. */
export const CLEAN_MIN = 0.3;
export const CLEAN_H = 6;
/** Canlı sahne; parayı etkilemez. */
export let SCENE = { on: true, maxPeople: 14, sponsors: true };
export const manualBatch = (level: number) => 1 + tierOf(level) * 2;

/* ---------- Şube ---------- */
let BRANCH_F = [1, 3, 12, 50, 200, 700, 2200, 6000];
let BRANCH_H = [0, 1, 3, 6, 12, 24, 24, 24];
export const branchCost = (s: SectorCfg, owned: number) => s.setup * BRANCH_F[Math.min(owned, 7)];
export const branchMs = (owned: number) => BRANCH_H[Math.min(owned, 7)] * HOUR;
export const maxBusinesses = (lv: number) => (lv < 6 ? 1 : lv < 10 ? 2 : lv < 15 ? 3 : Math.min(20, 4 + Math.floor((lv - 15) / 5)));

/* ---------- Seviye ---------- */
export const EXP_PER_CENTS = 500; // her $5 geçerli satış = 1 EXP (birikimli, işlem bölme kazandırmaz)
export const expForNext = (level: number) => Math.round(60 * Math.pow(level, 1.6) * Math.pow(1.105, level - 1));
export function levelFromExp(exp: number) {
  let level = 1;
  let rest = exp;
  while (level < 100 && rest >= expForNext(level)) { rest -= expForNext(level); level++; }
  return { level, into: rest, need: expForNext(level) };
}
export let TITLES: [number, string, string][] = [
  [1, 'Yeni Girişimci', '05'], [5, 'Esnaf', '05'], [10, 'İşletme Sahibi', '06'], [15, 'Başarılı Girişimci', '06'], [20, 'İş İnsanı', '06'],
  [30, 'Büyük Patron', '07'], [40, 'Holding Sahibi', '08'], [50, 'Sanayi Devi', '09'], [75, 'Küresel Patron', '10'], [100, 'Ticaret İmparatoru', '11'],
];
export const titleOf = (level: number) => [...TITLES].reverse().find((t) => level >= t[0])!;

/** ready=false: seviye yetse bile bu sürümde oynanamaz, arayüz bunu açıkça söyler. */
export interface FeatureCfg { id: string; name: string; level: number; ready: boolean; info: string }
export let FEATURES: FeatureCfg[] = [
  { id: 'business', name: 'İlk işletme', level: 1, ready: true, info: 'Dükkânını aç, müşterilere kendin hizmet et.' },
  { id: 'staff', name: 'Personel', level: 2, ready: true, info: 'Çalışan al, görevleri otomatikleştir.' },
  { id: 'upgrade', name: 'İşletme geliştirme', level: 3, ready: true, info: 'Kapasiteyi ve kadroyu büyüt.' },
  { id: 'daily', name: 'Günlük görevler', level: 4, ready: false, info: 'Günlük görev ve başarımlar.' },
  { id: 'trade', name: 'Ticaret pazarı', level: 5, ready: false, info: 'Diğer oyuncularla ürün alıp sat.' },
  { id: 'branch', name: 'İkinci işletme', level: 6, ready: true, info: 'Yeni şube veya yeni sektör aç.' },
  { id: 'friends', name: 'Arkadaşlar', level: 7, ready: false, info: 'Arkadaş ekle, profilini paylaş.' },
  { id: 'bank', name: 'Banka', level: 8, ready: false, info: 'Kontrollü yatırım kredisi.' },
  { id: 'clan', name: 'Klana katılma', level: 10, ready: false, info: 'Ortak projeler ve ekonomik savaş.' },
  { id: 'orders', name: 'Online sipariş', level: 12, ready: false, info: 'Eve teslim siparişleri.' },
  { id: 'courier', name: 'Kurye ve motor', level: 13, ready: false, info: 'Teslimatı kuryeye devret.' },
  { id: 'branch_city', name: 'Başka şehirde şube', level: 15, ready: true, info: 'Ülkendeki diğer şehirlerde işletme aç.' },
  { id: 'factory', name: 'Fabrika', level: 18, ready: false, info: 'Kendi ürününü üret.' },
  { id: 'franchise', name: 'Bayilik', level: 25, ready: false, info: 'Markanı bayilere aç.' },
  { id: 'holding', name: 'Holding', level: 40, ready: false, info: 'Şirketlerini tek çatıda topla.' },
  { id: 'export', name: 'İhracat ve ithalat', level: 45, ready: false, info: 'Ülkeler arasında ürün alıp sat.' },
  { id: 'abroad', name: 'Yurt dışında işletme', level: 50, ready: true, info: 'Başka ülkelerin şehirlerinde işletme aç.' },
  { id: 'tender', name: 'Uluslararası ihaleler', level: 60, ready: false, info: 'Büyük ticaret ihalelerine katıl.' },
  { id: 'global', name: 'Global holding', level: 75, ready: false, info: 'Ülke şirketlerini tek merkezden yönet.' },
];

/* ---------- Başlangıç görevleri ---------- */
export type Counter = 'served' | 'shelved' | 'ordered' | 'sales' | 'hired' | 'upgraded' | 'businesses';
export interface QuestCfg { id: string; title: string; counter: Counter; target: number; exp: number; cash: number }
export let QUESTS: QuestCfg[] = [
  { id: 'q1', title: '3 müşteriye hizmet et', counter: 'served', target: 3, exp: 15, cash: 50_00 },
  { id: 'q2', title: 'Rafa ürün yerleştir', counter: 'shelved', target: 1, exp: 15, cash: 0 },
  { id: 'q3', title: 'Tedarikçiden ürün sipariş et', counter: 'ordered', target: 1, exp: 15, cash: 0 },
  { id: 'q4', title: '$250 satış yap', counter: 'sales', target: 250_00, exp: 25, cash: 100_00 },
  { id: 'q5', title: 'İlk çalışanını işe al', counter: 'hired', target: 1, exp: 30, cash: 0 },
  { id: 'q6', title: '$2.500 satışa ulaş', counter: 'sales', target: 2_500_00, exp: 60, cash: 150_00 },
  { id: 'q7', title: 'İşletmeni bir adım geliştir', counter: 'upgraded', target: 1, exp: 80, cash: 200_00 },
  { id: 'q8', title: 'İkinci işletmeni aç', counter: 'businesses', target: 2, exp: 200, cash: 500_00 },
];

/* ---------- Şirket logoları: sıra kayıtlarda saklanır, yalnız sona ekleme yapılır ---------- */
export const LOGOS = ['Büyüme Kalkanı', 'Zümrüt Dağ', 'Kırmızı Elmas', 'Mavi Kule', 'Global Ticaret', 'Bronz Güneş', 'Mor Kristal', 'Defne Büyüme', 'Gümüş Kartal', 'Altın Aslan', 'Turuncu Küpler', 'Mavi Ok', 'Bordo Şahin', 'Turkuaz Sanayi', 'Altın Taç', 'Mor Anka', 'Zümrüt Sonsuzluk', 'Bakır Pusula', 'Kırmızı Boğa', 'Yeşil Gökdelen'];

/* ---------- Yayımlanabilir ayarlar ----------
 * Panelden düzenlenen her değer burada toplanır. Kod sabitleri varsayılandır; sunucu, yayımlanan sürümleri
 * yürürlük anına göre uygular (engine.setConfigTimeline). Geçmiş süreler hep o günkü ayarla hesaplanır. */
const readTuning = () => ({
  startCash: START_CASH, deposit: DEPOSIT, profitPermille: PROFIT_PERMILLE, openingStockH: OPENING_STOCK_H, depotH: DEPOT_H, offlineH: OFFLINE_H,
  payback: PAYBACK_H, upHours: UP_HOURS, tierLevel: TIER_LEVEL, slots: SLOTS, cancelRefund: UPGRADE_CANCEL_REFUND,
  hireH: HIRE_H, starLevel: STAR_LEVEL, wageF: WAGE_F, trainH: TRAIN_H, trainCostH: TRAIN_COST_H, branchF: BRANCH_F, branchH: BRANCH_H,
  demandF: DEMAND_F, liveDemand: LIVE_DEMAND, manualMs: MANUAL_MS, registers: REGISTERS, eff: EFF, roleLevel: ROLE_LEVEL, scene: SCENE,
  sectors: SECTORS, features: FEATURES, quests: QUESTS, titles: TITLES,
});
export type Tuning = ReturnType<typeof readTuning>;
export const DEFAULT_TUNING: Tuning = structuredClone(readTuning());
/** Eski sürümde yayımlanan ayarı bugünkü yapıya getirir: şehirler ayrı yönetilir, yeni özellikler varsayılanla eklenir. */
export function normalizeTuning(x: Tuning): Tuning {
  const { cities: _, ...t } = x as Tuning & { cities?: unknown };
  return { ...DEFAULT_TUNING, ...t, features: DEFAULT_TUNING.features.map((f) => ({ ...(t.features.find((o) => o.id === f.id) ?? f), ready: f.ready })) };
}
let activeVersion = 0;
export const configVersion = () => (activeVersion ? `${CONFIG_VERSION}+${activeVersion}` : CONFIG_VERSION);
export function applyTuning(t: Tuning, version: number) {
  START_CASH = t.startCash; DEPOSIT = t.deposit; PROFIT_PERMILLE = t.profitPermille; OPENING_STOCK_H = t.openingStockH; DEPOT_H = t.depotH; OFFLINE_H = t.offlineH;
  PAYBACK_H = t.payback; UP_HOURS = t.upHours; TIER_LEVEL = t.tierLevel; SLOTS = t.slots; UPGRADE_CANCEL_REFUND = t.cancelRefund;
  HIRE_H = t.hireH; STAR_LEVEL = t.starLevel; WAGE_F = t.wageF; TRAIN_H = t.trainH; TRAIN_COST_H = t.trainCostH; BRANCH_F = t.branchF; BRANCH_H = t.branchH;
  DEMAND_F = t.demandF; LIVE_DEMAND = t.liveDemand; MANUAL_MS = t.manualMs; REGISTERS = t.registers; EFF = t.eff; ROLE_LEVEL = t.roleLevel; SCENE = t.scene;
  SECTORS = t.sectors; FEATURES = t.features; QUESTS = t.quests; TITLES = t.titles;
  activeVersion = version;
}
export const COUNTERS: Counter[] = ['served', 'shelved', 'ordered', 'sales', 'hired', 'upgraded', 'businesses'];

/** Yayımdan önceki denetim: hata listesi boşsa ayar güvenle uygulanabilir. */
export function validateTuning(t: Tuning, prev: Tuning): string[] {
  const e: string[] = [];
  const same = (a: unknown, b: unknown): boolean => {
    // Karışık türlü kısa dizi (unvan satırı) sıra sıra, tek türlü liste örnek elemana göre denetlenir.
    if (Array.isArray(b) && new Set(b.map((x) => typeof x)).size > 1) return Array.isArray(a) && a.length === b.length && b.every((x, i) => same(a[i], x));
    if (Array.isArray(b)) return Array.isArray(a) && a.every((x) => b.length === 0 || same(x, b[0]));
    if (b && typeof b === 'object') return !!a && typeof a === 'object' && Object.keys(b).every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) && Object.keys(a).every((k) => k in b);
    return typeof a === typeof b && (typeof a !== 'number' || Number.isFinite(a));
  };
  if (!same(t, DEFAULT_TUNING)) return ['Ayar yapısı geçersiz.'];
  const rng = (n: string, v: number, lo: number, hi: number, whole = true) => { if (v < lo || v > hi || (whole && !Number.isInteger(v))) e.push(`${n}: ${lo}–${hi} arasında${whole ? ' tam sayı' : ''} olmalı.`); };
  const list = (n: string, v: number[], len: number, lo: number, hi: number, whole = false) => { if (v.length !== len) e.push(`${n}: ${len} değer olmalı.`); v.forEach((x, i) => rng(`${n} ${i + 1}`, x, lo, hi, whole)); };
  rng('Başlangıç sermayesi', t.startCash, 0, 1_000_000_00); rng('Depozito', t.deposit, 0, 100_000_00);
  rng('Net kâr (binde)', t.profitPermille, 10, PROFIT_MAX_PERMILLE);
  rng('Açılış stoku (saat)', t.openingStockH, 0, 24, false); rng('Depo (saat)', t.depotH, 1, 72, false); rng('İptal iadesi', t.cancelRefund, 0, 1, false);
  list('Çevrimdışı süre', t.offlineH, 4, 0, 24); list('Geri ödeme süresi', t.payback, 6, 1, 100_000); list('Geliştirme süresi', t.upHours, 30, 0.01, 336);
  list('Kademe seviyesi', t.tierLevel, 6, 1, 100, true); list('Personel yeri', t.slots, 30, 1, 5000, true);
  list('İşe alım bedeli', t.hireH, 6, 0, 1000); list('Yıldız seviyesi', t.starLevel, 6, 0, 100, true); list('Maaş katsayısı', t.wageF, 6, 0, 10);
  list('Eğitim süresi', t.trainH, 5, 0, 336); list('Eğitim bedeli', t.trainCostH, 5, 0, 1000); list('Şube maliyeti', t.branchF, 8, 0.1, 1e6); list('Şube açılışı', t.branchH, 8, 0, 336);
  rng('Müşteri çarpanı', t.demandF, 0.1, 5, false); rng('Oyun açıkken müşteri çarpanı', t.liveDemand, 1, 10, false); for (const [k, n] of [['serve', 'Hizmet süresi'], ['shelve', 'Raf süresi'], ['clean', 'Temizlik süresi']] as const) rng(n + ' (ms)', t.manualMs[k], 500, 60_000);
  list('Kasa sayısı', t.registers, 6, 1, 5, true); list('Yıldız verimi', t.eff, 6, 0, 1); list('Görev seviyesi', t.roleLevel, ROLES.length, 1, 100, true); rng('Ekrandaki müşteri', t.scene.maxPeople, 0, 30);
  if (t.eff.some((x, i) => i && x <= t.eff[i - 1])) e.push('Yıldız arttıkça verim artmalı.');
  if (t.registers.some((x, i) => i && x < t.registers[i - 1])) e.push('Kasa sayısı kademe arttıkça azalamaz.');
  if (t.slots.some((x, i) => i && x < t.slots[i - 1])) e.push('Personel yeri seviye arttıkça azalamaz.');
  const uniq = (n: string, ids: string[]) => { if (new Set(ids).size !== ids.length) e.push(`${n}: aynı kimlik iki kez kullanılmış.`); for (const i of ids) if (!/^[a-z0-9-]{1,30}$/.test(i)) e.push(`${n}: "${i}" kimliği geçersiz (a-z, 0-9, -).`); };
  const kept = (n: string, a: string[], b: string[]) => { for (const i of b) if (!a.includes(i)) e.push(`${n}: "${i}" silinemez, pasif yap.`); };
  const nm = (n: string, v: string, max = 60) => { if (!v.trim() || v.length > max || /[<>]/.test(v)) e.push(`${n}: ad 1–${max} karakter olmalı.`); };
  uniq('Sektör', t.sectors.map((x) => x.id)); kept('Sektör', t.sectors.map((x) => x.id), prev.sectors.map((x) => x.id));
  if (!t.sectors.some((x) => x.active && x.minLevel <= 1)) e.push('Seviye 1 için en az bir aktif sektör gerekir.');
  for (const s of t.sectors) {
    nm(s.id, s.name, 24); rng(`${s.name} kuruluş`, s.setup, 1, 1e12); rng(`${s.name} müşteri/saat`, s.k, 1, 10_000, false); rng(`${s.name} seviye`, s.minLevel, 1, 100);
    if (!/^(chain|b0[1-9])$/.test(s.art)) e.push(`${s.name}: görsel geçersiz.`);
    for (const k of COST_KEYS) rng(`${s.name} ${k}`, s.shares[k], 0, 1000);
    const sum = COST_KEYS.reduce((a, k) => a + s.shares[k], 0);
    if (sum !== 1000 - t.profitPermille) e.push(`${s.name}: giderlerin toplamı %${(1000 - t.profitPermille) / 10} olmalı, şu an %${sum / 10}.`);
    if (s.shares.urun < 50) e.push(`${s.name}: ürün payı en az %5 olmalı.`);
    if (!s.products.length || s.products.length > 8) e.push(`${s.name}: 1–8 ürün olmalı.`);
    uniq(s.name + ' ürün', s.products.map((x) => x.id)); kept(s.name + ' ürün', s.products.map((x) => x.id), prev.sectors.find((x) => x.id === s.id)?.products.map((x) => x.id) ?? []);
    for (const p of s.products) { nm(p.id, p.name, 30); rng(`${p.name} fiyat`, p.price, 10, 1e9); rng(`${p.name} adet`, p.qty, 1, 100); rng(`${p.name} ağırlık`, p.weight, 0.01, 1, false); }
    if (Math.abs(s.products.reduce((a, p) => a + p.weight, 0) - 1) > 1e-6) e.push(`${s.name}: ürün ağırlıklarının toplamı 1 olmalı.`);
    const stock = s.products.reduce((a, p) => a + Math.ceil(s.k * p.weight * p.qty * t.openingStockH + 12) * Math.max(1, Math.floor((p.price * s.shares.urun) / 1000)), 0);
    if (s.setup * Math.min(...t.branchF) < t.deposit + stock) e.push(`${s.name}: kuruluş bedeli depozito ve açılış stokunu karşılamıyor.`);
  }
  if (Math.min(...t.sectors.filter((s) => s.active && s.minLevel <= 1).map((s) => s.setup)) * t.branchF[0] > t.startCash) e.push('Başlangıç sermayesi hiçbir ilk işletmeye yetmiyor.');
  const fid = DEFAULT_TUNING.features;
  if (t.features.length !== fid.length || t.features.some((f, i) => f.id !== fid[i].id || f.ready !== fid[i].ready)) e.push('Özellik listesi değiştirilemez, yalnız seviye ve metin düzenlenir.');
  for (const f of t.features) { nm(f.id, f.name); nm(f.id + ' açıklama', f.info, 160); rng(`${f.name} seviye`, f.level, 1, 100); }
  if (t.features.find((f) => f.id === 'business')?.level !== 1) e.push('İlk işletme seviye 1 olmalı.');
  uniq('Görev', t.quests.map((x) => x.id));
  for (const q of t.quests) { nm(q.id, q.title, 80); if (!COUNTERS.includes(q.counter)) e.push(`${q.title}: hedef türü geçersiz.`); rng(`${q.title} hedef`, q.target, 1, 1e13); rng(`${q.title} deneyim`, q.exp, 0, 1e6); rng(`${q.title} para`, q.cash, 0, 1_000_000_00); }
  if (!t.titles.length || t.titles[0][0] !== 1 || t.titles.some((x, i) => i && x[0] <= t.titles[i - 1][0])) e.push('Unvanlar seviye 1 ile başlamalı ve artmalı.');
  for (const x of t.titles) { nm('Unvan', x[1], 40); if (!/^(0[5-9]|1[01])$/.test(x[2])) e.push(`${x[1]}: rozet geçersiz.`); }
  return [...new Set(e)];
}
