import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import * as G from '@ps/game';
import { hashPassword } from '../auth.ts';
import { DEFAULT_SETTINGS, SWITCHES, type Live, type Settings } from '../live.ts';
import { loadPlayer, savePlayer } from '../pg-store.ts';
import { say } from '../i18n.ts';
import { PERMS, ROLES, createAdmin, isTestEnv, resetAdmin, type Admin } from './core.ts';

const { GameError } = G;
export type P = Record<string, unknown>;
export interface Ctx { c: pg.PoolClient; admin: Admin; now: number; id: string; reason: string; live: Live; after: (() => Promise<unknown>)[] }
export interface Done { target?: { type: string; id?: string; name?: string }; before?: unknown; after?: unknown; result?: unknown }
export interface Op { perm: string; /** Gerekçe istenmeyen, geri alınabilir işlemler. */ free?: boolean; approval?: (p: P, s: Settings) => boolean; run: (x: Ctx, p: P) => Promise<Done> }

export const bad = (msg: string): never => { throw new GameError('INVALID', 400, { message: msg }); };
export const str = (v: unknown, n: string, min: number, max: number) => { const s = typeof v === 'string' ? v.normalize('NFC').trim() : ''; if (s.length < min || s.length > max || /[\u0000-\u0008]/.test(s)) bad(`${n} ${min}–${max} karakter olmalı.`); return s; };
export const int = (v: unknown, n: string, min: number, max: number) => { if (!Number.isSafeInteger(v) || (v as number) < min || (v as number) > max) bad(`${n} ${min.toLocaleString('tr')}–${max.toLocaleString('tr')} arasında olmalı.`); return v as number; };
export const optInt = (v: unknown, n: string, min: number, max: number) => (v === null || v === undefined ? null : int(v, n, min, max));
export const uuid = (v: unknown) => { if (typeof v !== 'string' || !/^[0-9a-f-]{36}$/i.test(v)) bad('Kimlik geçersiz.'); return v as string; };
export const one = async (x: Ctx, sql: string, v: unknown[], lock = true) => { const r = (await x.c.query(sql + (lock ? ' FOR UPDATE' : ''), v)).rows[0]; if (!r) throw new GameError('NOT_FOUND', 404); return r; };

/** Oyuncuyu kilitler, şimdiye getirir, değiştirir, kaydeder. Oyuncu çevrimiçi sayılmaz. */
async function withAgg<T>(x: Ctx, id: string, fn: (g: G.Aggregate, at: number) => T | Promise<T>) {
  const g = await loadPlayer(x.c, uuid(id));
  const before = structuredClone(g);
  const at = Math.max(x.now, ...g.businesses.map((b) => b.simAt));
  G.settle(g, at, randomUUID, false);
  G.useConfigAt(at);
  const r = await fn(g, at);
  G.useConfigAt(at);
  await savePlayer(x.c, g, before, x.id);
  return { r, g };
}
const who = (g: G.Aggregate) => ({ type: 'oyuncu', id: g.player.id, name: g.player.company });
const findBiz = (g: G.Aggregate, id: unknown) => g.businesses.find((b) => b.id === id) ?? (bad('İşletme bulunamadı.') as never);
const CUR = { usd: G.acc.usd, gold: G.acc.gold, gem: G.acc.gem } as const;
const sysOf = (cur: string, why: string) => (cur === 'usd' ? `sys:${why}` : `sys:${cur === 'gold' ? 'altin' : 'elmas'}:${why}`);
const expToLevel = (lv: number) => { let e = 0; for (let l = 1; l < lv; l++) e += G.expForNext(l); return e; };
const SANCTIONS = ['uyari', 'hesap', 'gelistirme', 'odul', 'siralama'];

export function levelWarnings(g: G.Aggregate, level: number) {
  const w: string[] = [];
  if (g.businesses.length > G.maxBusinesses(level)) w.push(`Seviye ${level} en çok ${G.maxBusinesses(level)} işletmeye izin verir; oyuncunun ${g.businesses.length} işletmesi var. Mevcutlar silinmez, yenisi açılamaz.`);
  for (const b of g.businesses) {
    const need = b.level > 1 ? G.upgradeInfo(G.sectorOf(b.sector), b.level - 1)!.playerLevel : 1;
    if (need > level) w.push(`${b.name}, seviye ${need} isteyen "${G.TIERS[G.tierOf(b.level)]}" kademesinde. Çalışmaya devam eder.`);
    if (b.staff.length && level < 2) w.push(`${b.name} personeli çalışmaya devam eder, yeni alım kapanır.`);
  }
  return w;
}

export const OPS: Record<string, Op> = {
  'player.adjust': {
    perm: 'balance.edit',
    approval: (p, s) => { const lim = s.approval[p.currency as 'usd']; return typeof lim === 'number' && lim > 0 && Math.abs(Number(p.amount)) > lim; },
    run: async (x, p) => {
      const cur = String(p.currency), amount = int(p.amount, 'Miktar', -9e14, 9e14);
      if (!amount || !['usd', 'gold', 'gem', 'exp'].includes(cur)) bad('Miktar sıfır olamaz.');
      const { r, g } = await withAgg(x, p.playerId as string, (g, at) => {
        if (cur === 'exp') {
          const b = G.expOf(g.player);
          if (b + amount < 0) bad(`Oyuncunun ${b} deneyimi var, daha fazlası çıkarılamaz.`);
          g.player.adminExp = (g.player.adminExp ?? 0) + amount;
          return { b, a: G.expOf(g.player) };
        }
        const a = CUR[cur as 'usd'](g.player.id), b = G.bal(g, a);
        if (b + amount < 0) bad('Oyuncunun bakiyesi bu çıkarma için yetersiz.');
        G.post(g, at, randomUUID(), amount > 0 ? 'yonetici_ekleme' : 'yonetici_cikarma', 'yonetici', null, [[sysOf(cur, 'yonetici'), -amount], [a, amount]]);
        return { b, a: G.bal(g, a) };
      });
      return { target: who(g), before: { [cur]: r.b }, after: { [cur]: r.a }, result: { before: r.b, after: r.a } };
    },
  },
  'player.setLevel': {
    perm: 'level.edit',
    run: async (x, p) => {
      const level = int(p.level, 'Seviye', 1, 100);
      const { r, g } = await withAgg(x, p.playerId as string, (g) => {
        const b = G.playerLevel(g.player);
        g.player.adminExp = (g.player.adminExp ?? 0) + expToLevel(level) - G.expOf(g.player);
        return { b, w: levelWarnings(g, level) };
      });
      return { target: who(g), before: { seviye: r.b }, after: { seviye: level }, result: { warnings: r.w } };
    },
  },
  'player.rename': {
    perm: 'player.edit',
    run: async (x, p) => {
      const o = await one(x, 'SELECT * FROM player WHERE id=$1', [uuid(p.playerId)]);
      let name: string, company: string;
      try { name = G.validName(p.name, 2, 20); company = G.validName(p.company, 2, 24); } catch { return bad('Ad 2–20, şirket adı 2–24 karakter olmalı; emoji ve < > kullanılamaz.'); }
      const logo = int(p.logo, 'Logo', 0, G.LOGOS.length - 1);
      if (!G.CITIES.some((c) => c.id === p.cityId && (c.active || c.id === o.city_id))) bad('Şehir açık değil.');
      if ((await x.c.query('SELECT 1 FROM player WHERE company_key=$1 AND id<>$2', [company.toLocaleLowerCase('tr'), o.id])).rowCount) throw new GameError('COMPANY_TAKEN', 409);
      await x.c.query('UPDATE player SET name=$2, company=$3, company_key=$4, logo=$5, city_id=$6, country_id=$7 WHERE id=$1', [o.id, name, company, company.toLocaleLowerCase('tr'), logo, p.cityId, G.cityOf(p.cityId as string)!.country]);
      return { target: { type: 'oyuncu', id: o.id, name: company }, before: { ad: o.name, sirket: o.company, logo: o.logo, sehir: o.city_id }, after: { ad: name, sirket: company, logo, sehir: p.cityId } };
    },
  },
  'player.setQuest': {
    perm: 'player.edit',
    run: async (x, p) => {
      const q = G.QUESTS.find((q) => q.id === p.questId) ?? (bad('Görev bulunamadı.') as never), on = p.claimed === true;
      const { g } = await withAgg(x, p.playerId as string, (g) => {
        if (g.player.claimed.includes(q.id) === on) bad('Görev zaten bu durumda.');
        g.player.claimed = on ? [...g.player.claimed, q.id] : g.player.claimed.filter((c) => c !== q.id);
      });
      return { target: who(g), before: { gorev: q.title, tamamlandi: !on }, after: { tamamlandi: on } };
    },
  },
  'player.resetPassword': {
    perm: 'player.access',
    run: async (x, p) => {
      const u = await one(x, 'SELECT u.id, u.username, p.company FROM app_user u JOIN player p ON p.id=u.id WHERE u.id=$1', [uuid(p.playerId)], false);
      const pw = randomBytes(9).toString('base64url');
      await x.c.query('UPDATE app_user SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(pw)]);
      await x.c.query('DELETE FROM session WHERE user_id=$1', [u.id]);
      return { target: { type: 'oyuncu', id: u.id, name: u.company }, after: { parola: 'sıfırlandı', oturumlar: 'kapatıldı' }, result: { secret: pw, username: u.username } };
    },
  },
  'player.endSessions': {
    perm: 'player.access',
    run: async (x, p) => {
      const u = await one(x, 'SELECT id, company FROM player WHERE id=$1', [uuid(p.playerId)]);
      const n = (await x.c.query('DELETE FROM session WHERE user_id=$1', [u.id])).rowCount;
      return { target: { type: 'oyuncu', id: u.id, name: u.company }, before: { oturum: n }, after: { oturum: 0 } };
    },
  },
  'player.reverseTx': {
    perm: 'balance.edit',
    run: async (x, p) => {
      const t = await one(x, "SELECT id, player_id, reason, source, business_id FROM ledger_tx WHERE id=$1", [uuid(p.txId)], false);
      if (!['gorev', 'kod', 'yonetici'].includes(t.source) || t.reason === 'geri_alma') bad('Yalnız görev, kod ve yönetici ödülleri geri alınabilir.');
      const rev = randomUUID();
      if (!(await x.c.query('INSERT INTO tx_reversal VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [t.id, rev, x.now])).rowCount) bad('Bu işlem daha önce geri alınmış.');
      const es = (await x.c.query('SELECT account, amount FROM ledger_entry WHERE tx_id=$1', [t.id])).rows;
      const { r, g } = await withAgg(x, t.player_id, (g, at) => {
        const own = es.filter((e) => !G.isSystem(e.account)), b = Object.fromEntries(own.map((e) => [e.account.split(':').pop(), G.bal(g, e.account)]));
        for (const e of own) if (G.bal(g, e.account) - Number(e.amount) < 0) bad('Oyuncu ödülü harcamış, bakiye geri alma için yetersiz. Kısmi çıkarma için bakiye değiştirmeyi kullan.');
        G.post(g, at, rev, 'geri_alma', 'yonetici', null, es.map((e) => [e.account, -Number(e.amount)] as [string, number]));
        return { b, a: Object.fromEntries(own.map((e) => [e.account.split(':').pop(), G.bal(g, e.account)])) };
      });
      return { target: who(g), before: { ...r.b, islem: t.id }, after: r.a };
    },
  },

  'sanction.add': {
    perm: 'sanction.edit',
    run: async (x, p) => {
      const pl = await one(x, 'SELECT id, company FROM player WHERE id=$1', [uuid(p.playerId)]);
      if (!SANCTIONS.includes(p.type as string)) bad('Ceza türü geçersiz.');
      const ends = optInt(p.endsAt, 'Bitiş', x.now + 60_000, x.now + 20 * 365 * G.DAY), ev = str(p.evidence ?? '', 'Kanıt', 0, 2000), id = randomUUID();
      if (p.type !== 'uyari' && (await x.c.query('SELECT 1 FROM sanction WHERE player_id=$1 AND type=$2 AND revoked_at IS NULL AND (ends_at IS NULL OR ends_at>$3)', [pl.id, p.type, x.now])).rowCount) bad('Oyuncunun bu türde etkin bir cezası var. Onu değiştir veya kaldır.');
      await x.c.query('INSERT INTO sanction(id,player_id,type,reason,evidence,starts_at,ends_at,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$6)', [id, pl.id, p.type, x.reason, ev, x.now, ends, x.admin.name]);
      return { target: { type: 'oyuncu', id: pl.id, name: pl.company }, after: { ceza: p.type, bitis: ends, cezaId: id } };
    },
  },
  'sanction.update': {
    perm: 'sanction.edit',
    run: async (x, p) => {
      const s = await one(x, 'SELECT * FROM sanction WHERE id=$1', [uuid(p.id)]);
      if (s.revoked_at || (s.ends_at && Number(s.ends_at) <= x.now)) bad('Bu ceza artık etkin değil.');
      const ends = optInt(p.endsAt, 'Bitiş', x.now + 60_000, x.now + 20 * 365 * G.DAY);
      await x.c.query('UPDATE sanction SET ends_at=$2 WHERE id=$1', [s.id, ends]);
      return { target: { type: 'oyuncu', id: s.player_id }, before: { ceza: s.type, bitis: s.ends_at && Number(s.ends_at) }, after: { bitis: ends } };
    },
  },
  'sanction.revoke': {
    perm: 'sanction.edit',
    run: async (x, p) => {
      const s = await one(x, 'SELECT * FROM sanction WHERE id=$1', [uuid(p.id)]);
      if (s.revoked_at) bad('Ceza zaten kaldırılmış.');
      await x.c.query('UPDATE sanction SET revoked_at=$2, revoked_by=$3, revoke_reason=$4 WHERE id=$1', [s.id, x.now, x.admin.name, x.reason]);
      return { target: { type: 'oyuncu', id: s.player_id }, before: { ceza: s.type, neden: s.reason }, after: { durum: 'kaldırıldı' } };
    },
  },
  'appeal.decide': {
    perm: 'sanction.edit',
    run: async (x, p) => {
      const a = await one(x, 'SELECT * FROM appeal WHERE id=$1', [uuid(p.id)]);
      if (a.status !== 'bekliyor') bad('İtiraz zaten sonuçlanmış.');
      const ok = p.accept === true;
      await x.c.query('UPDATE appeal SET status=$2, reply=$3, decided_by=$4, decided_at=$5 WHERE id=$1', [a.id, ok ? 'kabul' : 'red', x.reason, x.admin.name, x.now]);
      if (ok) await x.c.query('UPDATE sanction SET revoked_at=$2, revoked_by=$3, revoke_reason=$4 WHERE id=$1 AND revoked_at IS NULL', [a.sanction_id, x.now, x.admin.name, 'İtiraz kabul edildi: ' + x.reason]);
      return { target: { type: 'oyuncu', id: a.player_id }, before: { itiraz: a.text }, after: { karar: ok ? 'kabul' : 'red' } };
    },
  },
  'risk.review': {
    perm: 'risk.review',
    run: async (x, p) => {
      const r = await one(x, 'SELECT * FROM risk_event WHERE id=$1', [uuid(p.id)]);
      if (!['acik', 'inceleniyor', 'dogrulandi', 'temiz'].includes(p.status as string)) bad('Durum geçersiz.');
      await x.c.query('UPDATE risk_event SET status=$2, reviewed_by=$3, reviewed_at=$4, note=$5 WHERE id=$1', [r.id, p.status, x.admin.name, x.now, x.reason]);
      return { target: { type: 'oyuncu', id: r.player_id }, before: { risk: r.rule, durum: r.status }, after: { durum: p.status } };
    },
  },

  'business.finishUpgrade': {
    perm: 'business.edit',
    run: async (x, p) => {
      const { r, g } = await withAgg(x, p.playerId as string, (g, at) => {
        const b = findBiz(g, p.businessId); if (b.upgradeEndAt === null) bad('Süren geliştirme yok.');
        const from = b.level; b.upgradeEndAt = at; const res = G.emptyResult(); G.applyEvents(b, at, res); g.player.upgraded += res.upgraded;
        return { from, to: b.level, n: b.name };
      });
      return { target: { ...who(g), name: `${g.player.company} / ${r.n}` }, before: { adim: r.from }, after: { adim: r.to } };
    },
  },
  'business.cancelUpgrade': {
    perm: 'business.edit',
    run: async (x, p) => {
      const { r, g } = await withAgg(x, p.playerId as string, (g, at) => {
        const b = findBiz(g, p.businessId); if (b.upgradeEndAt === null) bad('Süren geliştirme yok.');
        const cost = b.upgradeCost;
        G.post(g, at, randomUUID(), 'gelistirme_iptal', 'yonetici', b.id, [['sys:insaat', -cost], [G.acc.usd(g.player.id), cost]]);
        b.upgradeTo = b.upgradeStartAt = b.upgradeEndAt = null; b.upgradeCost = 0;
        return { cost, n: b.name };
      });
      return { target: { ...who(g), name: `${g.player.company} / ${r.n}` }, before: { gelistirme: 'sürüyor' }, after: { iade_usd: r.cost } };
    },
  },
  'business.setLevel': {
    perm: 'business.edit',
    run: async (x, p) => {
      const lv = int(p.level, 'Adım', 1, G.MAX_BIZ_LEVEL);
      const { r, g } = await withAgg(x, p.playerId as string, (g) => {
        const b = findBiz(g, p.businessId); if (b.upgradeEndAt !== null) bad('Önce süren geliştirmeyi bitir veya iptal et.');
        const from = b.level; b.demandLevel *= Math.min(3, G.CAPACITY[from - 1] / G.CAPACITY[lv - 1]); b.level = lv;
        return { from, n: b.name, heads: G.totalHeads(b), slots: G.SLOTS[lv - 1] };
      });
      return { target: { ...who(g), name: `${g.player.company} / ${r.n}` }, before: { adim: r.from }, after: { adim: lv }, result: { warnings: r.heads > r.slots ? [`Kadro ${r.heads}, yer ${r.slots}. Fazla personel çalışmaya devam eder, yeni alım kapanır.`] : [] } };
    },
  },
  'business.rename': {
    perm: 'business.edit',
    run: async (x, p) => {
      const b = await one(x, 'SELECT id, name, player_id FROM business WHERE id=$1', [uuid(p.businessId)]);
      let name: string; try { name = G.validName(p.name, 2, 24); } catch { return bad('Ad 2–24 karakter olmalı.'); }
      await x.c.query('UPDATE business SET name=$2 WHERE id=$1', [b.id, name]);
      return { target: { type: 'oyuncu', id: b.player_id, name }, before: { ad: b.name }, after: { ad: name } };
    },
  },

  'config.publish': {
    perm: 'economy.publish', approval: (_, s) => s.approval.config,
    run: async (x, p) => {
      await x.c.query('LOCK TABLE config_release IN EXCLUSIVE MODE');
      const last = (await x.c.query('SELECT id, data, effective_at FROM config_release WHERE cancelled_at IS NULL ORDER BY effective_at DESC, id DESC LIMIT 1')).rows[0];
      if ((last?.id ?? 0) !== p.base) throw new GameError('INVALID', 409, { message: 'Bu arada başka bir sürüm yayımlandı. Sayfayı yenileyip değişikliğini yeniden yap.' });
      if (last && Number(last.effective_at) > x.now) bad('Yürürlüğe girmeyi bekleyen bir sürüm var. Önce onu iptal et veya bekle.');
      const prev: G.Tuning = last ? G.normalizeTuning(last.data) : G.DEFAULT_TUNING, data = p.data as G.Tuning, err = G.validateTuning(data, prev);
      if (err.length) throw new GameError('INVALID', 400, { message: err.slice(0, 8).join('\n') });
      const d = diff(prev, data); if (!d.length) bad('Değişiklik yok.');
      const at = Math.max(x.now + 1000, optInt(p.effectiveAt, 'Yürürlük', 0, x.now + 90 * G.DAY) ?? 0);
      const id = (await x.c.query('INSERT INTO config_release(data,effective_at,created_at,created_by,reason) VALUES ($1,$2,$3,$4,$5) RETURNING id', [JSON.stringify(data), at, x.now, x.admin.name, x.reason])).rows[0].id;
      if (p.announce === true) {
        const day = (l: string) => new Date(at).toLocaleString(l === 'tr' ? 'tr-TR' : l, { timeZone: l === 'tr' ? 'Europe/Istanbul' : 'UTC', dateStyle: 'long', timeStyle: 'short' }) + (l === 'tr' ? '' : ' UTC'), text = (l: string) => ({ title: say(l, 'notice.eco.title', x.live.texts[l]), body: G.fill(say(l, 'notice.eco.body', x.live.texts[l]), { date: day(l) }) }), tr = text('tr');
        await x.c.query("INSERT INTO announcement(id,title,body,i18n,category,audience,starts_at,ends_at,created_by,created_at) VALUES ($1,$2,$3,$4,'guncelleme','herkes',$5,$6,$7,$5)", [randomUUID(), tr.title, `${x.reason}\n\n${tr.body}`, JSON.stringify(Object.fromEntries(x.live.langs.filter((l) => l.active && l.code !== 'tr').map((l) => [l.code, text(l.code)]))), x.now, at + 7 * G.DAY, x.admin.name]);
      }
      x.after.push(() => x.live.reload());
      return { target: { type: 'ayar', id: String(id), name: `Sürüm ${id}` }, before: Object.fromEntries(d.map((r) => [r.path, r.from])), after: { ...Object.fromEntries(d.map((r) => [r.path, r.to])), yururluk: at }, result: { version: id } };
    },
  },
  'config.cancel': {
    perm: 'economy.publish',
    run: async (x, p) => {
      const r = await one(x, 'SELECT * FROM config_release WHERE id=$1', [int(p.id, 'Sürüm', 1, 1e9)]);
      if (r.cancelled_at || Number(r.effective_at) <= x.now) bad('Yalnız henüz yürürlüğe girmemiş sürüm iptal edilir. Yürürlüktekini geri almak için eski sürümü yeniden yayımla.');
      await x.c.query('UPDATE config_release SET cancelled_at=$2 WHERE id=$1', [r.id, x.now]);
      x.after.push(() => x.live.reload());
      return { target: { type: 'ayar', id: String(r.id), name: `Sürüm ${r.id}` }, after: { durum: 'iptal' } };
    },
  },

  'promo.save': {
    perm: 'promo.edit',
    run: async (x, p) => {
      const code = p.code ? str(p.code, 'Kod', 4, 24).toLocaleUpperCase('en') : Array.from(randomBytes(10), (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
      if (!/^[A-Z0-9-]+$/.test(code)) bad('Kod yalnız A–Z, 0–9 ve - içerebilir.');
      const usd = int(p.usd ?? 0, 'Dolar', 0, 1_000_000_00), gold = int(p.gold ?? 0, 'Altın', 0, 1e6), gem = int(p.gem ?? 0, 'Elmas', 0, 1e5), exp = int(p.exp ?? 0, 'Deneyim', 0, 1e5);
      if (!(usd + gold + gem + exp)) bad('En az bir ödül gir.');
      const st = optInt(p.startsAt, 'Başlangıç', 0, x.now + 365 * G.DAY) ?? x.now, en = optInt(p.endsAt, 'Bitiş', st + 60_000, x.now + 730 * G.DAY), max = optInt(p.maxUses, 'Kullanım sınırı', 1, 1e7);
      const lo = int(p.minLevel ?? 1, 'En düşük seviye', 1, 100), hi = int(p.maxLevel ?? 100, 'En yüksek seviye', lo, 100);
      const pid = p.playerId ? (await one(x, 'SELECT id FROM player WHERE id=$1', [uuid(p.playerId)], false)).id : null, id = randomUUID();
      const r = await x.c.query('INSERT INTO promo_code(id,code,usd,gold,gem,exp,starts_at,ends_at,max_uses,min_level,max_level,player_id,note,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (code) DO NOTHING', [id, code, usd, gold, gem, exp, st, en, max, lo, hi, pid, x.reason, x.admin.name, x.now]);
      if (!r.rowCount) bad('Bu kod zaten var.');
      return { target: { type: 'kod', id, name: code }, after: { usd, gold, gem, exp, max, bitis: en }, result: { code } };
    },
  },
  'promo.toggle': {
    perm: 'promo.edit', free: true,
    run: async (x, p) => {
      const r = await one(x, 'SELECT * FROM promo_code WHERE id=$1', [uuid(p.id)]);
      await x.c.query('UPDATE promo_code SET active=$2 WHERE id=$1', [r.id, !r.active]);
      return { target: { type: 'kod', id: r.id, name: r.code }, before: { aktif: r.active }, after: { aktif: !r.active } };
    },
  },
  'notice.send': {
    perm: 'notice.edit', free: true,
    run: async (x, p) => {
      const title = str(p.title, 'Başlık', 3, 80), body = str(p.body, 'Metin', 3, 1000), aud = String(p.audience);
      if (!['herkes', 'oyuncu', 'seviye'].includes(aud) || !['duyuru', 'bakim', 'guncelleme', 'kampanya', 'etkinlik'].includes(p.category as string)) bad('Hedef veya kategori geçersiz.');
      // Çevrilmeyen diller İngilizceyi, o da yoksa Türkçeyi görür.
      const tx = Object.fromEntries(Object.entries((p.i18n ?? {}) as Record<string, P>).filter(([l, v]) => l !== 'tr' && x.live.langs.some((y) => y.code === l) && v && (v.title || v.body)).map(([l, v]) => [l, { title: str(v.title, `${l} başlığı`, 3, 80), body: str(v.body, `${l} metni`, 3, 1000) }]));
      const st = Math.max(x.now, optInt(p.startsAt, 'Başlangıç', 0, x.now + 365 * G.DAY) ?? 0), en = optInt(p.endsAt, 'Bitiş', st + 60_000, x.now + 730 * G.DAY);
      const pid = aud === 'oyuncu' ? (await one(x, 'SELECT id FROM player WHERE id=$1', [uuid(p.playerId)], false)).id : null;
      const lo = aud === 'seviye' ? int(p.minLevel, 'En düşük seviye', 1, 100) : null, hi = aud === 'seviye' ? int(p.maxLevel, 'En yüksek seviye', lo!, 100) : null, id = randomUUID();
      await x.c.query('INSERT INTO announcement VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NULL,$13)', [id, title, body, p.category, aud, pid, lo, hi, st, en, x.admin.name, x.now, JSON.stringify(tx)]);
      return { target: { type: 'duyuru', id, name: title }, after: { hedef: aud, baslangic: st } };
    },
  },
  'notice.cancel': {
    perm: 'notice.edit', free: true,
    run: async (x, p) => {
      const r = await one(x, 'SELECT * FROM announcement WHERE id=$1', [uuid(p.id)]);
      await x.c.query('UPDATE announcement SET cancelled_at=$2 WHERE id=$1 AND cancelled_at IS NULL', [r.id, x.now]);
      return { target: { type: 'duyuru', id: r.id, name: r.title }, after: { durum: 'yayından kaldırıldı' } };
    },
  },

  'settings.save': {
    perm: 'system.manage',
    run: async (x, p) => {
      const o = x.live.settings, m = (p.maintenance ?? {}) as P, ap = (p.approval ?? {}) as P;
      const ver = (v: unknown, n: string) => { const s = str(v ?? '', n, 0, 20); if (s && !/^\d+\.\d+\.\d+$/.test(s)) bad(`${n} 1.2.3 biçiminde olmalı.`); return s; };
      const n: Settings = {
        maintenance: { on: m.on === true, message: str(m.message ?? '', 'Bakım açıklaması', m.on === true ? 5 : 0, 500), until: optInt(m.until, 'Bakım bitişi', 0, x.now + 30 * G.DAY), i18n: Object.fromEntries(Object.entries((m.i18n ?? {}) as P).filter(([l, v]) => x.live.langs.some((y) => y.code === l) && typeof v === 'string' && v.trim()).map(([l, v]) => [l, str(v, `${l} bakım açıklaması`, 1, 500)])) },
        registration: p.registration !== false, minVersion: ver(p.minVersion, 'En düşük sürüm'), latestVersion: ver(p.latestVersion, 'Güncel sürüm'),
        disabled: (Array.isArray(p.disabled) ? p.disabled : []).filter((k): k is string => typeof k === 'string' && k in SWITCHES),
        approval: { usd: int(ap.usd, 'Dolar onay sınırı', 0, 9e14), gold: int(ap.gold, 'Altın onay sınırı', 0, 9e14), gem: int(ap.gem, 'Elmas onay sınırı', 0, 9e14), exp: int(ap.exp, 'Deneyim onay sınırı', 0, 9e14), config: ap.config === true },
      };
      // Onay sınırlarını yalnız sistem sahibi değiştirir; aksi hâlde sınır, sınırı aşmak isteyen kişi tarafından kaldırılabilir.
      if (JSON.stringify(n.approval) !== JSON.stringify(o.approval) && x.admin.role !== 'sahip') throw new GameError('FORBIDDEN', 403, { perm: 'Onay sınırları (Sistem Sahibi)' });
      await x.c.query("INSERT INTO app_setting VALUES ('main',$1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at", [JSON.stringify(n), x.now]);
      x.after.push(() => x.live.reload());
      const d = diff({ ...DEFAULT_SETTINGS, ...o }, n);
      return { target: { type: 'sistem', name: 'Uygulama kontrolü' }, before: Object.fromEntries(d.map((r) => [r.path, r.from])), after: Object.fromEntries(d.map((r) => [r.path, r.to])) };
    },
  },

  'admin.create': {
    perm: 'admin.manage',
    run: async (x, p) => {
      const role = String(p.role); if (!ROLES[role]) bad('Rol geçersiz.');
      if (role === 'test' && !isTestEnv()) bad('Test yetkilisi yalnız test sunucusunda oluşturulur (APP_ENV=test).');
      const name = str(p.username, 'Kullanıcı adı', 3, 20); if (!/^[A-Za-z0-9_.]+$/.test(name)) bad('Kullanıcı adı harf, rakam, nokta ve alt çizgi içerebilir.');
      const r = await createAdmin(x.c, name, role, ROLES[role].perms, x.now);
      return { target: { type: 'yonetici', id: r.id, name }, after: { rol: role }, result: { secret: r.password, username: name } };
    },
  },
  'admin.update': {
    perm: 'admin.manage',
    run: async (x, p) => {
      const a = await one(x, 'SELECT * FROM admin_user WHERE id=$1', [uuid(p.id)]), role = String(p.role);
      if (a.id === x.admin.id) bad('Kendi yetkini değiştiremezsin.');
      if (!ROLES[role] || (role === 'test' && !isTestEnv())) bad('Rol geçersiz.');
      const perms = role === 'sahip' ? ROLES.sahip.perms : (Array.isArray(p.perms) ? p.perms : ROLES[role].perms).filter((k): k is string => typeof k === 'string' && k in PERMS && k !== 'admin.manage');
      await x.c.query('SELECT id FROM admin_user WHERE role=\'sahip\' FOR UPDATE');
      await x.c.query('UPDATE admin_user SET role=$2, perms=$3, disabled_at=$4 WHERE id=$1', [a.id, role, perms, p.disabled === true ? a.disabled_at ?? x.now : null]);
      if (!(await x.c.query("SELECT 1 FROM admin_user WHERE role='sahip' AND disabled_at IS NULL")).rowCount) bad('En az bir etkin Sistem Sahibi kalmalı.');
      await x.c.query('DELETE FROM admin_session WHERE admin_id=$1', [a.id]);
      return { target: { type: 'yonetici', id: a.id, name: a.username }, before: { rol: a.role, yetki: a.perms, kapali: !!a.disabled_at }, after: { rol: role, yetki: perms, kapali: p.disabled === true } };
    },
  },
  'admin.reset': {
    perm: 'admin.manage',
    run: async (x, p) => {
      const a = await one(x, 'SELECT id, username FROM admin_user WHERE id=$1', [uuid(p.id)]);
      if (a.id === x.admin.id) bad('Kendi girişini buradan sıfırlayamazsın.');
      const pw = await resetAdmin(x.c, a.id);
      return { target: { type: 'yonetici', id: a.id, name: a.username }, after: { giris: 'sıfırlandı' }, result: { secret: pw, username: a.username } };
    },
  },
};

export function diff(a: unknown, b: unknown, path = ''): { path: string; from: unknown; to: unknown }[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  const leaf = (x: unknown) => Array.isArray(x) && x.every((y) => typeof y === 'string');
  if (a && b && typeof a === 'object' && typeof b === 'object' && !(leaf(a) && leaf(b))) {
    const ids = Array.isArray(a) && Array.isArray(b) && [...a, ...b].every((x) => x && typeof x === 'object' && 'id' in x);
    if (ids) {
      const A = a as { id: string }[], B = b as { id: string }[];
      return [...new Set([...A, ...B].map((x) => x.id))].flatMap((id) => diff(A.find((x) => x.id === id), B.find((x) => x.id === id), path ? `${path}.${id}` : id));
    }
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => diff((a as P)[k], (b as P)[k], path ? `${path}.${k}` : k));
  }
  return [{ path, from: a ?? null, to: b ?? null }];
}
