import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { CAPACITY, DAY, SECTORS, dayOf, ticket } from '@ps/game';

export const RULES: Record<string, string> = {
  defter: 'Bakiye defterle uyuşmuyor', marj: 'Net kâr tavanın üstünde', kapasite: 'Kapasitenin üstünde ciro', istek: 'Yoğun hatalı istek', kod: 'Çok sayıda hatalı kod denemesi', baglanti: 'Aynı bağlantıdan çok hesap', odul: 'Ani ödül artışı',
};
/** Kural motoru: yalnız işaret üretir, ceza vermez. Aynı bulgu ikinci kez yazılmaz. */
export async function scanRisks(pool: pg.Pool, now: number) {
  const add = async (player: string, rule: string, key: string, score: number, detail: object) =>
    (await pool.query('INSERT INTO risk_event(id,player_id,rule,dedupe,score,detail,at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (dedupe) DO NOTHING', [randomUUID(), player, rule, `${rule}:${key}`, score, JSON.stringify(detail), now])).rowCount ?? 0;
  let n = 0;
  const since = dayOf(now - 2 * DAY);
  // Son iki günde oynayanların bakiyesi, defter kayıtlarının toplamına eşit olmalı.
  for (const r of (await pool.query(`SELECT a.id, a.player_id, a.balance, s.t FROM account a JOIN player p ON p.id=a.player_id CROSS JOIN LATERAL (SELECT COALESCE(sum(amount),0) t FROM ledger_entry e WHERE e.account=a.id) s WHERE p.last_seen>$1 AND a.id LIKE 'p:%' AND a.balance<>s.t`, [now - 2 * DAY])).rows)
    n += await add(r.player_id, 'defter', `${r.id}:${r.balance}`, 80, { hesap: r.id, onceki: Number(r.t), sonraki: Number(r.balance) });
  for (const r of (await pool.query('SELECT b.player_id, b.name, d.* , to_char(d.day,\'YYYY-MM-DD\') dt FROM business_day d JOIN business b ON b.id=d.business_id WHERE d.day>=$1 AND d.profit*10 > d.revenue*3 + 100', [since])).rows)
    n += await add(r.player_id, 'marj', `${r.business_id}:${r.dt}`, 70, { isletme: r.name, gun: r.dt, ciro: Number(r.revenue), kar: Number(r.profit) });
  // Kuramsal sınır: tüm gün tam kapasite + el işi payı.
  for (const r of (await pool.query('SELECT b.player_id, b.name, b.sector, b.level, d.business_id, d.revenue, to_char(d.day,\'YYYY-MM-DD\') dt FROM business_day d JOIN business b ON b.id=d.business_id WHERE d.day>=$1', [since])).rows) {
    const s = SECTORS.find((x) => x.id === r.sector); if (!s) continue;
    const cap = Math.round(ticket(s) * (s.k * CAPACITY[r.level - 1] * 24 * 1.2 + (86_400 / 8) * (1 + 2 * Math.floor((r.level - 1) / 5))));
    if (Number(r.revenue) > cap) n += await add(r.player_id, 'kapasite', `${r.business_id}:${r.dt}`, 60, { isletme: r.name, gun: r.dt, ciro: Number(r.revenue), sinir: cap });
  }
  for (const r of (await pool.query(`SELECT e.ip_hash, array_agg(DISTINCT e.user_id) ids FROM login_event e JOIN player p ON p.id=e.user_id WHERE e.at>$1 AND e.ip_hash IS NOT NULL GROUP BY e.ip_hash HAVING count(DISTINCT e.user_id)>=4`, [now - 7 * DAY])).rows)
    for (const id of r.ids) n += await add(id, 'baglanti', `${r.ip_hash}:${id}`, 20, { iz: r.ip_hash, hesaplar: r.ids.slice(0, 20), aciklama: 'Ortak ev, okul veya mobil ağ olabilir; tek başına kanıt değildir.' });
  for (const r of (await pool.query(`SELECT t.player_id, sum(e.amount) s, count(*) c FROM ledger_tx t JOIN ledger_entry e ON e.tx_id=t.id WHERE t.at>$1 AND t.source IN ('gorev','kod') AND e.account LIKE 'p:%:usd' GROUP BY 1 HAVING count(*)>20`, [now - DAY])).rows)
    n += await add(r.player_id, 'odul', `${r.player_id}:${dayOf(now)}`, 40, { islem: Number(r.c), toplam: Number(r.s) });
  return n;
}
/** İstek davranışı sayacı: saatlik eşik aşılırsa tek kayıt açar. */
export class Abuse {
  private m = new Map<string, { h: number; n: number; codes: Record<string, number> }>();
  private pool: pg.Pool;
  constructor(pool: pg.Pool) { this.pool = pool; }
  hit(player: string, kind: 'istek' | 'kod', code: string, now: number) {
    const h = Math.floor(now / 3_600_000), k = player + kind;
    let x = this.m.get(k);
    if (!x || x.h !== h) { if (this.m.size > 50_000) this.m.clear(); this.m.set(k, (x = { h, n: 0, codes: {} })); }
    x.n++; x.codes[code] = (x.codes[code] ?? 0) + 1;
    if (x.n === (kind === 'kod' ? 15 : 40))
      return this.pool.query('INSERT INTO risk_event(id,player_id,rule,dedupe,score,detail,at) SELECT $1,$2,$3,$4,$5,$6,$7 WHERE EXISTS (SELECT 1 FROM player WHERE id=$2) ON CONFLICT (dedupe) DO NOTHING', [randomUUID(), player, kind, `${kind}:${player}:${h}`, kind === 'kod' ? 25 : 30, JSON.stringify({ adet: x.n, turler: x.codes }), now]).catch(() => {});
  }
}
