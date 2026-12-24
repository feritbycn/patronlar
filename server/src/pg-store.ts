import type pg from 'pg';
import { GameError, dayOf, districtOf, view, type Aggregate, type Business, type DayStat, type LedgerTx, type Player, type Store } from '@ps/game';

const num = (v: unknown) => {
  const n = Number(v);
  if (typeof v === 'string' && /^-?\d+$/.test(v) && !Number.isSafeInteger(n)) throw new Error('unsafe integer from database');
  return n;
};
const orNull = (v: unknown) => (v === null ? null : num(v));

/** [sütun, alan] eşlemesi: kayıt ve okuma tek listeden üretilir. */
const BIZ: [string, keyof Business][] = [
  ['level', 'level'], ['opens_at', 'opensAt'], ['upgrade_to', 'upgradeTo'], ['upgrade_start_at', 'upgradeStartAt'], ['upgrade_end_at', 'upgradeEndAt'],
  ['upgrade_cost', 'upgradeCost'], ['sim_at', 'simAt'], ['rent_coef', 'rentCoef'], ['demand_coef', 'demandCoef'], ['lead_coef', 'leadCoef'], ['queue', 'queue'], ['clean', 'clean'],
  ['satisfaction', 'satisfaction'], ['service', 'service'], ['demand_level', 'demandLevel'], ['serve_carry', 'serveCarry'], ['shelve_carry', 'shelveCarry'],
  ['rent_rem', 'rentRem'], ['wage_rem', 'wageRem'], ['cum_revenue', 'cumRevenue'], ['invested', 'invested'], ['created_at', 'createdAt'],
  ['rent_due_at', 'rentDueAt'], ['wage_due_at', 'wageDueAt'],
];
const COUNTERS: [string, keyof Player][] = [
  ['last_seen', 'lastSeen'], ['sales_total', 'salesTotal'], ['bonus_exp', 'bonusExp'], ['served', 'served'], ['shelved', 'shelved'],
  ['ordered', 'ordered'], ['hired', 'hired'], ['upgraded', 'upgraded'], ['admin_exp', 'adminExp'], ['play_ms', 'playMs'],
];

export async function loadPlayer(c: pg.PoolClient, id: string): Promise<Aggregate> {
  // Oyuncu satırı kilidi, aynı oyuncunun bütün işlemlerini sıraya sokar.
  const pr = (await c.query('SELECT * FROM player WHERE id=$1 FOR UPDATE', [id])).rows[0];
  if (!pr) throw new GameError('NO_COMPANY', 404);
  const q = async (sql: string) => (await c.query(sql, [id])).rows;
  const bizRows = await q('SELECT * FROM business WHERE player_id=$1 ORDER BY created_at, id');
  const own = 'business_id IN (SELECT id FROM business WHERE player_id=$1)';
  const staff = await q(`SELECT * FROM staff_group WHERE ${own} ORDER BY role, stars`);
  const tr = await q(`SELECT * FROM training WHERE ${own} ORDER BY end_at`);
  const stock = await q(`SELECT * FROM stock WHERE ${own}`);
  const orders = await q(`SELECT * FROM stock_order WHERE ${own} ORDER BY arrive_at`);
  const jobs = await q('SELECT * FROM manual_job WHERE player_id=$1 ORDER BY end_at, id');
  const accounts = await q('SELECT id, balance FROM account WHERE player_id=$1');
  const claims = await q('SELECT quest_id FROM quest_claim WHERE player_id=$1');
  return {
    player: {
      id: pr.id, name: pr.name, company: pr.company, logo: pr.logo, cityId: pr.city_id, countryId: pr.country_id, createdAt: num(pr.created_at),
      ...(Object.fromEntries(COUNTERS.map(([k, f]) => [f, num(pr[k])])) as Pick<Player, 'lastSeen' | 'salesTotal' | 'bonusExp' | 'served' | 'shelved' | 'ordered' | 'hired' | 'upgraded' | 'adminExp' | 'playMs'>),
      claimed: claims.map((r) => r.quest_id),
    },
    businesses: bizRows.map((r) => ({
      ...Object.fromEntries(BIZ.map(([k, f]) => [f, orNull(r[k])])),
      id: r.id, name: r.name, sector: r.sector, districtId: r.district_id, cityId: r.city_id, autoOrder: r.auto_order,
      staff: staff.filter((x) => x.business_id === r.id).map((x) => ({ role: x.role, stars: x.stars, count: x.count })),
      trainings: tr.filter((x) => x.business_id === r.id).map((x) => ({ id: x.id, role: x.role, toStars: x.to_stars, count: x.count, endAt: num(x.end_at) })),
      stock: stock.filter((x) => x.business_id === r.id).map((x) => ({ product: x.product, shelf: num(x.shelf), depot: num(x.depot), carry: x.carry })),
      orders: orders.filter((x) => x.business_id === r.id).map((x) => ({ id: x.id, product: x.product, qty: num(x.qty), cost: num(x.cost), arriveAt: num(x.arrive_at) })),
    })) as unknown as Business[],
    jobs: jobs.map((j) => ({ id: j.id, businessId: j.business_id, type: j.type, startAt: num(j.start_at), endAt: num(j.end_at), customers: j.customers, revenue: num(j.revenue), items: j.items })),
    accounts: Object.fromEntries(accounts.map((a) => [a.id, num(a.balance)])),
    newTx: [], dayDelta: [],
  };
}

export async function savePlayer(c: pg.PoolClient, g: Aggregate, before: Aggregate | null, requestKey: string | null) {
  const p = g.player, id = p.id;
  await c.query(`UPDATE player SET ${COUNTERS.map(([k], i) => `${k}=$${i + 2}`).join(',')} WHERE id=$1`, [id, ...COUNTERS.map(([, f]) => p[f])]);
  // Yönetim listeleri için özet; hesap motorla aynı işlevden gelir.
  const v = view(g, Math.max(p.lastSeen, ...g.businesses.map((b) => b.simAt))).player;
  await c.query('UPDATE player SET level=$2, net_worth=$3 WHERE id=$1', [id, v.level, v.netWorth]);
  if (!before || dayOf(before.player.lastSeen) !== dayOf(p.lastSeen)) await c.query('INSERT INTO player_day VALUES ($1,$2) ON CONFLICT DO NOTHING', [dayOf(p.lastSeen), id]);
  for (const q of before?.player.claimed ?? []) if (!p.claimed.includes(q)) await c.query('DELETE FROM quest_claim WHERE player_id=$1 AND quest_id=$2', [id, q]);
  for (const q of p.claimed) if (!before?.player.claimed.includes(q)) await c.query('INSERT INTO quest_claim VALUES ($1,$2,$3)', [id, q, p.lastSeen]);

  for (const b of g.businesses) {
    const old = before?.businesses.find((x) => x.id === b.id);
    const vals = BIZ.map(([, f]) => b[f]);
    if (old) await c.query(`UPDATE business SET auto_order=$2,${BIZ.map(([k], i) => `${k}=$${i + 3}`).join(',')} WHERE id=$1`, [b.id, b.autoOrder, ...vals]);
    else
      await c.query(
        `INSERT INTO business(id,player_id,name,sector,district_id,city_id,auto_order,${BIZ.map(([k]) => k).join(',')}) VALUES (${Array.from({ length: 7 + BIZ.length }, (_, i) => '$' + (i + 1)).join(',')})`,
        [b.id, id, b.name, b.sector, b.districtId, b.cityId ?? districtOf(b.districtId).city.id, b.autoOrder, ...vals],
      );
    const changed = (k: 'staff' | 'trainings' | 'stock' | 'orders') => !old || JSON.stringify(old[k]) !== JSON.stringify(b[k]);
    if (changed('staff')) {
      await c.query('DELETE FROM staff_group WHERE business_id=$1', [b.id]);
      for (const s of b.staff) await c.query('INSERT INTO staff_group VALUES ($1,$2,$3,$4)', [b.id, s.role, s.stars, s.count]);
    }
    if (changed('trainings')) {
      await c.query('DELETE FROM training WHERE business_id=$1', [b.id]);
      for (const t of b.trainings) await c.query('INSERT INTO training VALUES ($1,$2,$3,$4,$5,$6)', [t.id, b.id, t.role, t.toStars, t.count, t.endAt]);
    }
    if (changed('stock'))
      for (const l of b.stock)
        await c.query('INSERT INTO stock VALUES ($1,$2,$3,$4,$5) ON CONFLICT (business_id,product) DO UPDATE SET shelf=EXCLUDED.shelf, depot=EXCLUDED.depot, carry=EXCLUDED.carry', [b.id, l.product, l.shelf, l.depot, l.carry]);
    if (changed('orders')) {
      await c.query('DELETE FROM stock_order WHERE business_id=$1', [b.id]);
      for (const o of b.orders) await c.query('INSERT INTO stock_order VALUES ($1,$2,$3,$4,$5,$6)', [o.id, b.id, o.product, o.qty, o.cost, o.arriveAt]);
    }
  }
  const old = before?.jobs ?? [], gone = old.filter((j) => !g.jobs.some((x) => x.id === j.id));
  if (gone.length) await c.query('DELETE FROM manual_job WHERE id = ANY($1::uuid[])', [gone.map((j) => j.id)]);
  for (const j of g.jobs) if (!old.some((x) => x.id === j.id)) await c.query('INSERT INTO manual_job VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, j.id, j.businessId, j.type, j.startAt, j.endAt, j.customers, j.revenue, JSON.stringify(j.items)]);
  for (const [a, v] of Object.entries(g.accounts))
    if (before?.accounts[a] !== v) await c.query('INSERT INTO account VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET balance=EXCLUDED.balance', [a, id, v]);
  for (const t of g.newTx) {
    await c.query('INSERT INTO ledger_tx VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [t.id, id, t.businessId, t.at, t.reason, t.source, t.configVersion, requestKey]);
    await c.query('INSERT INTO ledger_entry SELECT $1, * FROM unnest($2::text[], $3::bigint[])', [t.id, t.entries.map((e) => e.account), t.entries.map((e) => e.amount)]);
  }
  for (const d of g.dayDelta)
    await c.query(
      `INSERT INTO business_day AS x VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (business_id,day) DO UPDATE SET
       revenue=x.revenue+EXCLUDED.revenue, profit=x.profit+EXCLUDED.profit, rent=x.rent+EXCLUDED.rent, wages=x.wages+EXCLUDED.wages,
       extra=x.extra+EXCLUDED.extra, fund=x.fund+EXCLUDED.fund, customers=x.customers+EXCLUDED.customers, lost=x.lost+EXCLUDED.lost`,
      [d.businessId, d.day, d.revenue, d.profit, d.rent, d.wages, d.extra, d.fund, d.customers, d.lost],
    );
}

export class PgStore implements Store {
  private pool: pg.Pool;
  constructor(pool: pg.Pool) { this.pool = pool; }

  async tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const r = await fn(c);
      await c.query('COMMIT');
      return r;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { c.release(); }
  }
  async create(g: Aggregate) {
    const p = g.player;
    await this.tx(async (c) => {
      try {
        await c.query('INSERT INTO player(id,name,company,company_key,logo,city_id,created_at,last_seen,country_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [p.id, p.name, p.company, p.company.toLocaleLowerCase('tr'), p.logo, p.cityId, p.createdAt, p.lastSeen, p.countryId]);
      } catch (e) {
        const x = e as { code?: string; constraint?: string };
        if (x.code === '23505') throw new GameError(x.constraint === 'player_company_key_key' ? 'COMPANY_TAKEN' : 'COMPANY_EXISTS', 409);
        throw e;
      }
      await savePlayer(c, g, null, null);
    });
  }
  async withPlayer<T>(playerId: string, fn: (g: Aggregate) => T, idem?: { key: string; name: string }): Promise<T> {
    return this.tx(async (c) => {
      const g = await loadPlayer(c, playerId);
      if (idem) {
        const old = (await c.query('SELECT name, response FROM idempotency WHERE player_id=$1 AND key=$2', [playerId, idem.key])).rows[0];
        if (old) {
          if (old.name !== idem.name) throw new GameError('IDEMPOTENCY_CONFLICT', 409);
          return old.response as T;
        }
      }
      const before = structuredClone(g);
      const result = fn(g);
      // Eylemler her zaman kaydedilir; okumalar yalnız ilerleme olduysa.
      if (idem || g.player.lastSeen !== before.player.lastSeen || g.newTx.length) await savePlayer(c, g, before, idem?.key ?? null);
      if (idem) await c.query('INSERT INTO idempotency VALUES ($1,$2,$3,$4,$5)', [playerId, idem.key, idem.name, JSON.stringify(result), Date.now()]);
      return result;
    });
  }
  async days(playerId: string, businessId: string | null, fromDay: string): Promise<DayStat[]> {
    const r = await this.pool.query(
      `SELECT d.*, to_char(d.day,'YYYY-MM-DD') AS day_text FROM business_day d JOIN business b ON b.id=d.business_id
       WHERE b.player_id=$1 AND ($2::uuid IS NULL OR b.id=$2) AND d.day >= $3::date ORDER BY d.day`, [playerId, businessId, fromDay]);
    return r.rows.map((x) => ({
      businessId: x.business_id, day: x.day_text, revenue: num(x.revenue), profit: num(x.profit), rent: num(x.rent), wages: num(x.wages),
      extra: num(x.extra), fund: num(x.fund), customers: num(x.customers), lost: num(x.lost),
    }));
  }
  async ledger(playerId: string, limit: number): Promise<LedgerTx[]> {
    const r = await this.pool.query(
      `SELECT t.*, (SELECT json_agg(json_build_object('account',e.account,'amount',e.amount)) FROM ledger_entry e WHERE e.tx_id=t.id) AS entries
       FROM (SELECT * FROM ledger_tx WHERE player_id=$1 ORDER BY at DESC, id LIMIT $2) t ORDER BY at DESC, id`, [playerId, limit]);
    return r.rows.map((t) => ({ id: t.id, at: num(t.at), reason: t.reason, source: t.source, businessId: t.business_id, configVersion: t.config_version, entries: t.entries }));
  }
}
