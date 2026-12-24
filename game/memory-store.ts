import { GameError, type Aggregate, type DayStat, type LedgerTx, type Store } from './types.ts';

/** Bellek deposu: denge simülasyonu ve tarayıcı içi demo için. Üretimde PgStore kullanılır. */
export class MemoryStore implements Store {
  aggs = new Map<string, Aggregate>();
  dayRows = new Map<string, DayStat>();
  tx = new Map<string, LedgerTx[]>();
  maxTx = 300;
  private idem = new Map<string, { name: string; result: unknown }>();
  onSave?: () => void;

  private commit(g: Aggregate) {
    const id = g.player.id;
    const list = this.tx.get(id) ?? [];
    list.push(...g.newTx);
    if (list.length > this.maxTx) list.splice(0, list.length - this.maxTx);
    this.tx.set(id, list);
    for (const d of g.dayDelta) {
      const k = `${d.businessId}|${d.day}`;
      const row = this.dayRows.get(k);
      if (!row) this.dayRows.set(k, { ...d });
      else for (const f of ['revenue', 'profit', 'rent', 'wages', 'extra', 'fund', 'customers', 'lost'] as const) row[f] += d[f];
    }
    g.newTx = []; g.dayDelta = []; g.gains = []; g.away = null;
    this.aggs.set(id, g);
    this.onSave?.();
  }
  async create(g: Aggregate) { this.commit(structuredClone(g)); }
  async withPlayer<T>(playerId: string, fn: (g: Aggregate) => T, idem?: { key: string; name: string }): Promise<T> {
    const cur = this.aggs.get(playerId);
    if (!cur) throw new GameError('NOT_FOUND', 404);
    const k = idem && `${playerId}|${idem.key}`;
    if (k && this.idem.has(k)) {
      const old = this.idem.get(k)!;
      if (old.name !== idem!.name) throw new GameError('IDEMPOTENCY_CONFLICT', 409);
      return old.result as T;
    }
    const g = structuredClone(cur);
    const result = fn(g);
    this.commit(g);
    if (k) { if (this.idem.size > 500) this.idem.clear(); this.idem.set(k, { name: idem!.name, result }); }
    return result;
  }
  async days(playerId: string, businessId: string | null, fromDay: string) {
    const own = new Set(this.aggs.get(playerId)?.businesses.map((b) => b.id));
    return [...this.dayRows.values()].filter((d) => own.has(d.businessId) && (!businessId || d.businessId === businessId) && d.day >= fromDay).sort((a, b) => a.day.localeCompare(b.day));
  }
  async ledger(playerId: string, limit: number) { return (this.tx.get(playerId) ?? []).slice(-limit).reverse(); }
}
