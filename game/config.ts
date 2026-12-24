/**
 * Ekonomi yapılandırması. Para birimi: sanal dolar, tam sayı SENT.
 * Bir değer değişince CONFIG_VERSION artırılır; her defter kaydı bu sürümü taşır.
 */
export const CONFIG_VERSION = '2026-12-24.1';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const PERIOD = 30 * DAY;

export const PROFIT_PERMILLE = 200; // normal net kâr %20
export const PROFIT_MAX_PERMILLE = 300; // mutlak tavan %30

export const COST_KEYS = ['urun', 'personel', 'kira', 'vergi', 'elektrik', 'su', 'dogalgaz', 'lojistik', 'bakim', 'sigorta'] as const;
export type CostKey = (typeof COST_KEYS)[number];
/** Günlük kapanışta rezervden ödenen değişken faturalar. */
export const BILL_KEYS: CostKey[] = ['vergi', 'elektrik', 'su', 'dogalgaz', 'lojistik', 'bakim', 'sigorta'];

export const START_CASH = 5_000_00;
export const DEPOSIT = 300_00;
/** Uygulama açıkken istemci yoklar; son görülmeden sonra bu kadar süre "başında" sayılır. */
export const PRESENCE_MS = 2 * 60_000;

export interface ProductCfg { id: string; name: string; price: number; qty: number; weight: number }
export interface SectorCfg {
  id: string; name: string; setup: number;
  /** 1. seviyede bir kasiyerin (%100 verim) saatte hizmet ettiği müşteri. */
  k: number;
  shares: Record<CostKey, number>; // binde, toplam 800
  products: ProductCfg[];
}

const shares = (...v: number[]) => Object.fromEntries(COST_KEYS.map((c, i) => [c, v[i]])) as Record<CostKey, number>;

export const SECTORS: SectorCfg[] = [
  {
    id: 'market', name: 'Market', setup: 2_000_00, k: 120,
    shares: shares(300, 150, 100, 100, 40, 20, 20, 30, 20, 20),
    products: [
      { id: 'gida', name: 'Temel gıda', price: 600, qty: 1, weight: 0.45 },
      { id: 'icecek', name: 'İçecek', price: 250, qty: 2, weight: 0.3 },
      { id: 'atistirma', name: 'Atıştırmalık', price: 200, qty: 2, weight: 0.25 },
    ],
  },
  {
    id: 'firin', name: 'Fırın', setup: 2_200_00, k: 145,
    shares: shares(260, 170, 90, 100, 45, 20, 50, 25, 20, 20),
    products: [
      { id: 'ekmek', name: 'Ekmek', price: 150, qty: 2, weight: 0.5 },
      { id: 'corek', name: 'Çörek', price: 200, qty: 2, weight: 0.3 },
      { id: 'pasta', name: 'Pasta', price: 800, qty: 1, weight: 0.2 },
    ],
  },
  {
    id: 'kafe', name: 'Kafe', setup: 2_400_00, k: 100,
    shares: shares(240, 190, 120, 100, 35, 25, 20, 20, 25, 25),
    products: [
      { id: 'kahve', name: 'Kahve', price: 450, qty: 1, weight: 0.5 },
      { id: 'tatli', name: 'Tatlı', price: 750, qty: 1, weight: 0.25 },
      { id: 'sandvic', name: 'Sandviç', price: 900, qty: 1, weight: 0.25 },
    ],
  },
  {
    id: 'fastfood', name: 'Hızlı yemek', setup: 2_600_00, k: 90,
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
export const productCost = (s: SectorCfg, p: ProductCfg) => Math.round((p.price * s.shares.urun) / 1000);
export const ticket = (s: SectorCfg) => s.products.reduce((a, p) => a + p.weight * p.qty * p.price, 0);
export const unitsPerCustomer = (s: SectorCfg) => s.products.reduce((a, p) => a + p.weight * p.qty, 0);

/* ---------- Bölgeler: 81 il veride var, pilot iller açık ---------- */
export interface DistrictCfg { id: string; name: string; rent: number; demand: number }
export interface CityCfg { id: string; name: string; active: boolean; districts: DistrictCfg[] }
const d = (id: string, name: string, rent: number, demand: number): DistrictCfg => ({ id, name, rent, demand });
const PILOT: Record<string, DistrictCfg[]> = {
  '34': [d('34-kadikoy', 'Kadıköy', 1.2, 1.12), d('34-umraniye', 'Ümraniye', 1, 1.02), d('34-esenyurt', 'Esenyurt', 0.85, 0.95)],
  '06': [d('06-cankaya', 'Çankaya', 1.12, 1.08), d('06-kecioren', 'Keçiören', 0.92, 0.98), d('06-etimesgut', 'Etimesgut', 0.88, 0.95)],
  '35': [d('35-konak', 'Konak', 1.12, 1.08), d('35-bornova', 'Bornova', 1, 1.03), d('35-buca', 'Buca', 0.88, 0.95)],
  '16': [d('16-nilufer', 'Nilüfer', 1.05, 1.04), d('16-osmangazi', 'Osmangazi', 0.95, 1), d('16-yildirim', 'Yıldırım', 0.85, 0.94)],
  '07': [d('07-muratpasa', 'Muratpaşa', 1.12, 1.08), d('07-konyaalti', 'Konyaaltı', 1.05, 1.04), d('07-kepez', 'Kepez', 0.86, 0.94)],
};
const IL = 'Adana,Adıyaman,Afyonkarahisar,Ağrı,Amasya,Ankara,Antalya,Artvin,Aydın,Balıkesir,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,Diyarbakır,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkâri,Hatay,Isparta,Mersin,İstanbul,İzmir,Kars,Kastamonu,Kayseri,Kırklareli,Kırşehir,Kocaeli,Konya,Kütahya,Malatya,Manisa,Kahramanmaraş,Mardin,Muğla,Muş,Nevşehir,Niğde,Ordu,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Tekirdağ,Tokat,Trabzon,Tunceli,Şanlıurfa,Uşak,Van,Yozgat,Zonguldak,Aksaray,Bayburt,Karaman,Kırıkkale,Batman,Şırnak,Bartın,Ardahan,Iğdır,Yalova,Karabük,Kilis,Osmaniye,Düzce'.split(',');
export const CITIES: CityCfg[] = IL.map((name, i) => {
  const id = String(i + 1).padStart(2, '0');
  return { id, name, active: !!PILOT[id], districts: PILOT[id] ?? [] };
});
export const districtOf = (id: string) => {
  for (const c of CITIES) for (const x of c.districts) if (x.id === id) return { city: c, district: x };
  throw new Error('unknown district ' + id);
};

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
export const SLOTS = [2, 2, 3, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 18, 22, 30, 36, 44, 54, 66, 100, 120, 145, 175, 210, 300, 340, 390, 440, 500];
const PAYBACK_H = [35, 70, 190, 520, 1500, 3600]; // hedef geri ödeme (açık saat)
const UP_HOURS = [0.5, 0.75, 1, 1.5, 3, 2, 3, 4, 5, 8, 6, 8, 10, 12, 24, 16, 20, 24, 24, 36, 30, 36, 36, 36, 48, 48, 48, 48, 48, 48];
const TIER_LEVEL = [3, 4, 10, 18, 30, 40];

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
export const UPGRADE_CANCEL_REFUND = 0.9;

/** Kira yalnız açık saatlerde tahakkuk eder; sent/saat. */
export const rentPerHour = (s: SectorCfg, level: number, coef: number) => Math.round((revenueCap(s, level) * 0.75 * s.shares.kira * coef) / 1000);

/* ---------- Personel ---------- */
export const ROLES = ['kasa', 'reyon', 'satinalma', 'mudur'] as const;
export type Role = (typeof ROLES)[number];
export const EFF = [0, 0.55, 0.7, 0.85, 0.95, 1];
export const QUALITY = [0, 0.35, 0.5, 0.7, 0.88, 1];
const WAGE_F = [0, 0.55, 0.75, 1, 1.25, 1.5];
const HIRE_H = [0, 3, 5, 10, 20, 40];
export const STAR_LEVEL = [0, 2, 2, 5, 12, 20];
export const TRAIN_H = [0, 1, 2, 4, 8];
const TRAIN_COST_H = [0, 6, 10, 16, 24];
export const wagePerHour = (s: SectorCfg, level: number, role: Role, stars: number) =>
  Math.round((revenueCap(s, 1) * equip(level) * s.shares.personel * 0.29 * WAGE_F[stars] * (role === 'mudur' ? 1.3 : 1)) / 1000);
export const hireCost = (s: SectorCfg, level: number, role: Role, stars: number) => nice(wagePerHour(s, level, role, stars) * HIRE_H[stars]);
export const trainCost = (s: SectorCfg, level: number, role: Role, from: number) => nice(wagePerHour(s, level, role, from + 1) * TRAIN_COST_H[from]);
/** Bir kişi, bir kasiyer kapasitesinin kaç katı iş görür. */
export const ROLE_POWER: Record<Role, number> = { kasa: 1, reyon: 1.5, satinalma: 8, mudur: 0 };
export const managersNeeded = (level: number) => Math.max(1, Math.ceil(SLOTS[level - 1] / 40));

/* ---------- Stok ---------- */
export const shelfCap = (s: SectorCfg, level: number, p: ProductCfg) => Math.ceil(customersCap(s, level) * p.weight * p.qty * 1);
export const depotCap = (s: SectorCfg, level: number, p: ProductCfg) => Math.ceil(customersCap(s, level) * p.weight * p.qty * 12);
export const leadMs = (level: number) => (3 + tierOf(level) * 2) * 60_000;
export const OPENING_STOCK_H = 3;
export const queueCap = (s: SectorCfg, level: number) => Math.max(10, Math.ceil(customersCap(s, level) / 12));

/* ---------- El işi ---------- */
export const MANUAL_SERVE_MS = 8_000;
export const MANUAL_SHELVE_MS = 10_000;
export const manualBatch = (level: number) => 1 + tierOf(level) * 2;

/* ---------- Şube ---------- */
const BRANCH_F = [1, 3, 12, 50, 200, 700, 2200, 6000];
const BRANCH_H = [0, 1, 3, 6, 12, 24, 24, 24];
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
export const TITLES: [number, string, string][] = [
  [1, 'Yeni Girişimci', '05'], [5, 'Esnaf', '05'], [10, 'İşletme Sahibi', '06'], [15, 'Başarılı Girişimci', '06'], [20, 'İş İnsanı', '06'],
  [30, 'Büyük Patron', '07'], [40, 'Holding Sahibi', '08'], [50, 'Sanayi Devi', '09'], [75, 'Küresel Patron', '10'], [100, 'Ticaret İmparatoru', '11'],
];
export const titleOf = (level: number) => [...TITLES].reverse().find((t) => level >= t[0])!;

/** ready=false: seviye yetse bile bu sürümde oynanamaz, arayüz bunu açıkça söyler. */
export interface FeatureCfg { id: string; name: string; level: number; ready: boolean; info: string }
export const FEATURES: FeatureCfg[] = [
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
  { id: 'factory', name: 'Fabrika', level: 18, ready: false, info: 'Kendi ürününü üret.' },
  { id: 'franchise', name: 'Bayilik', level: 25, ready: false, info: 'Markanı bayilere aç.' },
  { id: 'holding', name: 'Holding', level: 40, ready: false, info: 'Şirketlerini tek çatıda topla.' },
];

/* ---------- Başlangıç görevleri ---------- */
export type Counter = 'served' | 'shelved' | 'ordered' | 'sales' | 'hired' | 'upgraded' | 'businesses';
export interface QuestCfg { id: string; title: string; counter: Counter; target: number; exp: number; cash: number }
export const QUESTS: QuestCfg[] = [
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
