import { DEFAULT_TUNING, GameError, MemoryStore, applyTuning, dayOf, needsSettle, newAggregate, runAction, settle, validName, view, type DayStat, type GameState, type LedgerTx, type Tuning } from '@ps/game';

declare const __APP_VERSION__: string;
export const APP_VERSION = __APP_VERSION__;
export interface Inbox { items: { id: string; title: string; body: string; category: string; at: number; read: boolean }[]; sanctions: { id: string; type: string; reason: string; at: number; endsAt: number | null; revoked: boolean }[] }
export interface Reward { usd: number; gold: number; gem: number; exp: number }

export interface Api {
  demo: boolean;
  /** Panelden bildirilen güncel sürüm; yoksa boş. */
  latest: string;
  hasSession(): boolean;
  register(u: string, p: string): Promise<void>;
  login(u: string, p: string): Promise<void>;
  logout(): Promise<void>;
  createCompany(b: { name: string; company: string; logo: number; cityId: string }): Promise<GameState>;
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
export const local = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* özel mod */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* özel mod */ } },
};

class HttpApi implements Api {
  demo = false;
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
        headers: { 'x-app-version': APP_VERSION, ...(body ? { 'content-type': 'application/json' } : {}), ...(this.token ? { authorization: 'Bearer ' + this.token } : {}), ...(key ? { 'idempotency-key': key } : {}) },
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
  async register(username: string, password: string) { this.setToken((await this.req<{ token: string }>('POST', '/api/auth/register', { username, password })).token); }
  async login(username: string, password: string) { this.setToken((await this.req<{ token: string }>('POST', '/api/auth/login', { username, password })).token); }
  async logout() { await this.req('POST', '/api/auth/logout').catch(() => {}); this.setToken(null); }
  /** Sunucudaki ekonomi sürümü değiştiyse ekrandaki fiyatları da yenile. */
  private async fresh<T extends { state: GameState }>(r: T): Promise<T> {
    if (r.state.config !== this.config) {
      const m = await this.req<{ version: number; data: Tuning | null; latestVersion: string }>('GET', '/api/meta');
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
  latest = '';
  private store = new MemoryStore();
  private ok = false;
  constructor() {
    try {
      const s = JSON.parse(local.get('ps.demo') ?? 'null');
      if (s) { this.store.aggs = new Map([['demo', s.agg]]); this.store.dayRows = new Map(s.days); this.store.tx = new Map([['demo', s.tx]]); this.ok = true; }
    } catch { /* bozuk kayıt: baştan başla */ }
    this.store.onSave = () => local.set('ps.demo', JSON.stringify({ agg: this.store.aggs.get('demo'), days: [...this.store.dayRows], tx: this.store.tx.get('demo')?.slice(-60) }));
  }
  hasSession() { return this.ok; }
  async register() { this.ok = true; }
  async login() { this.ok = true; }
  async logout() { local.del('ps.demo'); this.store.aggs.clear(); this.store.dayRows.clear(); this.store.tx.clear(); this.ok = false; }
  async createCompany(b: { name: string; company: string; logo: number; cityId: string }) {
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
