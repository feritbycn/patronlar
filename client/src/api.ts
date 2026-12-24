import { lang, type LangServer } from './i18n.ts';
import { local } from './local.ts';
import { checkStart, setGeo, type Dict, type GeoPatch, type Lang, DEFAULT_TUNING, GameError, MemoryStore, applyTuning, dayOf, needsSettle, newAggregate, runAction, settle, validName, view, type DayStat, type GameState, type LedgerTx, type Tuning } from '@ps/game';

declare const __APP_VERSION__: string;
export const APP_VERSION = __APP_VERSION__;
export interface Inbox { items: { id: string; title: string; body: string; category: string; at: number; read: boolean }[]; sanctions: { id: string; type: string; reason: string; at: number; endsAt: number | null; revoked: boolean }[] }
export interface Rank { id: string; company: string; logo: number; level: number; value: number }
export interface CityStats { players: number; sectors: Record<string, number>; revenue7: number; customers7: number; top: Rank[]; me: string }
export interface CountryStats { top: Rank[]; counts: Record<string, number>; me: string }
export interface Sponsor { id: string; name: string; body: string; url: string | null; img: string | null }
export interface GeoMap { country: string; w: number; h: number; regions: { id: string; d: string; x: number; y: number; b: [number, number, number, number] }[] }
export interface Reward { usd: number; gold: number; gem: number; exp: number }

export interface Api {
  demo: boolean;
  /** Panelden bildirilen güncel sürüm; yoksa boş. */
  latest: string;
  hasSession(): boolean;
  register(u: string, p: string): Promise<void>;
  login(u: string, p: string): Promise<void>;
  /** Son girişte sunucudan gelen hesap dili. */
  accountLang: string | null;
  langs: LangServer | null;
  loadGeo(): Promise<void>;
  map(country: string, v: number): Promise<GeoMap>;
  /** null: sunucusuz deneme, veri yok. */
  city(id: string): Promise<CityStats | null>;
  country(id: string): Promise<CountryStats | null>;
  sponsors(city: string): Promise<Sponsor[]>;
  img(id: string): string;
  logout(): Promise<void>;
  createCompany(b: { name: string; company: string; logo: number; cityId: string; countryId: string }): Promise<GameState>;
  state(): Promise<GameState>;
  action(name: string, body: object): Promise<{ result: unknown; state: GameState }>;
  report(businessId: string | null, days: number): Promise<DayStat[]>;
  ledger(): Promise<LedgerTx[]>;
  inbox(): Promise<Inbox>;
  readInbox(): Promise<void>;
  promo(code: string): Promise<{ reward: Reward; state: GameState }>;
  appeal(id: string, text: string): Promise<void>;
}
export const uuid = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Harita dosyası bir kez indirilir; ikinci açılışta bellekten gelir. */
const maps = new Map<string, Promise<GeoMap>>();
const getMap = (url: string) => { let p = maps.get(url); if (!p) { p = fetch(url).then((r) => { if (!r.ok) throw new GameError('NETWORK', 0); return r.json() as Promise<GeoMap>; }); p.catch(() => maps.delete(url)); maps.set(url, p); } return p; };

class HttpApi implements Api, LangServer {
  demo = false;
  accountLang: string | null = null;
  langs = this;
  private base = import.meta.env.VITE_API_URL ?? '';
  private token = local.get('ps.token');
  private config = -1;
  latest = '';
  hasSession() { return !!this.token; }

  private async req<T>(method: string, path: string, body?: object, key?: string, tries = 2): Promise<T> {
    let r: Response;
    try {
      r = await fetch(this.base + path, {
        method, signal: AbortSignal.timeout(12_000), body: body && JSON.stringify(body),
        headers: { 'x-app-version': APP_VERSION, 'x-lang': lang, ...(body ? { 'content-type': 'application/json' } : {}), ...(this.token ? { authorization: 'Bearer ' + this.token } : {}), ...(key ? { 'idempotency-key': key } : {}) },
      });
    } catch {
      // Aynı anahtarla tekrar: sunucu işlemi yaptıysa sonucu aynen döner, ikinci kez yapmaz.
      if (tries > 1 && (key || method === 'GET')) { await new Promise((ok) => setTimeout(ok, 800)); return this.req(method, path, body, key, tries - 1); }
      throw new GameError('NETWORK', 0);
    }
    const j = await r.json().catch(() => ({ error: 'SERVER_ERROR' }));
    if (!r.ok) {
      if (r.status === 401 && j.error === 'UNAUTHORIZED') this.setToken(null);
      throw new GameError(j.error ?? 'SERVER_ERROR', r.status, j.data);
    }
    return j;
  }
  private setToken(v: string | null) { this.token = v; if (v) local.set('ps.token', v); else local.del('ps.token'); }
  private async enter(path: string, username: string, password: string) { const r = await this.req<{ token: string; lang: string | null }>('POST', path, { username, password }); this.setToken(r.token); this.accountLang = r.lang; }
  register(u: string, p: string) { return this.enter('/api/auth/register', u, p); }
  login(u: string, p: string) { return this.enter('/api/auth/login', u, p); }
  i18n() { return this.req<{ default: string; langs: Lang[] }>('GET', '/api/i18n'); }
  async texts(code: string, v: number) { return (await this.req<{ texts: Dict }>('GET', `/api/i18n/${code}?v=${v}`)).texts; }
  async saveLang(code: string) { await this.req('POST', '/api/lang', { lang: code }); }
  private geoV = 0;
  async loadGeo() { const g = await this.req<GeoPatch & { v: number }>('GET', '/api/geo/data'); if (g.v !== this.geoV) { setGeo(g); this.geoV = g.v; } }
  map(country: string, v: number) { return getMap(v === 1 ? `./geo/${country}.json` : `${this.base}/api/geo/map/${country}?v=${v}`); }
  city(id: string) { return this.req<CityStats>('GET', '/api/geo/city/' + id); }
  country(id: string) { return this.req<CountryStats>('GET', '/api/geo/country/' + id); }
  async sponsors(city: string) { return (await this.req<{ items: Sponsor[] }>('GET', '/api/sponsors?city=' + city)).items; }
  img(id: string) { return `${this.base}/api/img/${id}`; }
  async logout() { await this.req('POST', '/api/auth/logout').catch(() => {}); this.setToken(null); }
  /** Sunucudaki ekonomi sürümü değiştiyse ekrandaki fiyatları da yenile. */
  private async fresh<T extends { state: GameState }>(r: T): Promise<T> {
    if (r.state.config !== this.config) {
      const m = await this.req<{ version: number; data: Tuning | null; latestVersion: string }>('GET', '/api/meta'); await this.loadGeo().catch(() => {});
      applyTuning(m.data ?? DEFAULT_TUNING, m.version); this.config = m.version; this.latest = m.latestVersion;
    }
    return r;
  }
  async createCompany(b: object) { return (await this.fresh(await this.req<{ state: GameState }>('POST', '/api/company', b))).state; }
  async state() { return (await this.fresh(await this.req<{ state: GameState }>('GET', '/api/state'))).state; }
  async action(name: string, body: object) { return this.fresh(await this.req<{ result: unknown; state: GameState }>('POST', '/api/actions/' + name, body, uuid())); }
  inbox() { return this.req<Inbox>('GET', '/api/inbox'); }
  async readInbox() { await this.req('POST', '/api/inbox/read', {}); }
  async promo(code: string) { return this.fresh(await this.req<{ reward: Reward; state: GameState }>('POST', '/api/promo', { code })); }
  async appeal(id: string, text: string) { await this.req('POST', '/api/appeal', { id, text }); }
  async report(id: string | null, days: number) { return (await this.req<{ days: DayStat[] }>('GET', `/api/report?days=${days}${id ? '&businessId=' + id : ''}`)).days; }
  async ledger() { return (await this.req<{ items: LedgerTx[] }>('GET', '/api/ledger')).items; }
}

/** Sunucusuz deneme sürümü: aynı oyun motoru tarayıcıda çalışır. Üretim derlemesinde kullanılmaz. */
class DemoApi implements Api {
  demo = true;
  accountLang = null; langs = null;
  async loadGeo() {}
  map(country: string) { return getMap(`./geo/${country}.json`); }
  async city() { return null; }
  async country() { return null; }
  async sponsors() { return []; }
  img(id: string) { return id; }
  latest = '';
  private store = new MemoryStore();
  private ok = false;
  constructor() {
    try {
      const s = JSON.parse(local.get('ps.demo') ?? 'null');
      if (s) { s.agg.jobs ??= []; for (const b of s.agg.businesses) b.clean ??= 1; this.store.aggs = new Map([['demo', s.agg]]); this.store.dayRows = new Map(s.days); this.store.tx = new Map([['demo', s.tx]]); this.ok = true; }
    } catch { /* bozuk kayıt: baştan başla */ }
    this.store.onSave = () => local.set('ps.demo', JSON.stringify({ agg: this.store.aggs.get('demo'), days: [...this.store.dayRows], tx: this.store.tx.get('demo')?.slice(-60) }));
  }
  hasSession() { return this.ok; }
  async register() { this.ok = true; }
  async login() { this.ok = true; }
  async logout() { local.del('ps.demo'); this.store.aggs.clear(); this.store.dayRows.clear(); this.store.tx.clear(); this.ok = false; }
  async createCompany(b: { name: string; company: string; logo: number; cityId: string; countryId: string }) {
    checkStart(b.cityId, b.countryId);
    const g = newAggregate('demo', validName(b.name, 2, 20), validName(b.company, 2, 24), b.logo, b.cityId, Date.now(), uuid);
    await this.store.create(g); this.ok = true;
    return view(g, Date.now());
  }
  async state() {
    if (!this.store.aggs.has('demo')) throw new GameError('NO_COMPANY', 404);
    return this.store.withPlayer('demo', (g) => { const n = Math.max(Date.now(), g.player.lastSeen); if (needsSettle(g, n)) settle(g, n, uuid); return view(g, n); });
  }
  action(name: string, body: object) { return this.store.withPlayer('demo', (g) => runAction(g, name, body as Record<string, unknown>, Date.now(), uuid)); }
  report(id: string | null, days: number) { return this.store.days('demo', id, dayOf(Date.now() - (days - 1) * 86_400_000)); }
  ledger() { return this.store.ledger('demo', 50); }
  async inbox(): Promise<Inbox> { return { items: [], sanctions: [] }; }
  async readInbox() {}
  async promo(): Promise<never> { throw new GameError('PROMO_INVALID', 404); }
  async appeal() {}
}
export const api: Api = import.meta.env.MODE === 'demo' ? new DemoApi() : new HttpApi();
