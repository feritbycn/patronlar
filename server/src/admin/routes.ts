import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, readdir, rename, rm, stat, statfs } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import * as G from '@ps/game';
import { DEFAULT_SETTINGS, SWITCHES, type Live } from '../live.ts';
import { loadPlayer } from '../pg-store.ts';
import { AdminAuth, PERMS, ROLES, isTestEnv, type Admin } from './core.ts';
import { OPS as BASE_OPS, diff, levelWarnings, type Ctx, type P } from './ops.ts';
import { WORLD, geoInfo, langInfo, langTexts } from './world.ts';
import { RULES, scanRisks } from './risk.ts';
import { toCsv, toXlsx, type Cell, type Col } from './xlsx.ts';

const { GameError, DAY, dayOf } = G;
const OPS = { ...BASE_OPS, ...WORLD };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/* ---------- Liste tanımları: arayüz, sıralama ve dışa aktarma aynı kaynağı kullanır ---------- */
interface List { perm: string; name: string; from: string; id: string; cols: (Col & { sql: string })[]; search: string[]; filters?: Record<string, [string, string]>; /** Ülke süzgeci eklenir. */ byCountry?: boolean; date?: string; sort: string }
/** Sorguda sunucu saatiyle değiştirilir; tüm sistem tek saat kullanır. */
const SEEN = '__NOW__::bigint', TODAY = "(to_timestamp(__NOW__/1000.0) AT TIME ZONE 'UTC')";
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
/** Şehir ve ülke adları panelden değişebildiği için sorgu anında yazılır. */
const nameSql = (col: string, l: { id: string; name: string }[]) => `CASE ${col} ${l.map((c) => `WHEN ${quote(c.id)} THEN ${quote(c.name)}`).join(' ')} ELSE ${col} END`;
const at = (sql: string, t: number) => sql.replaceAll('__NOW__', String(Math.floor(t))).replaceAll('__CITY__', () => nameSql('p.city_id', G.CITIES)).replaceAll('__BCITY__', () => nameSql('b.city_id', G.CITIES)).replaceAll('__COUNTRY__', () => nameSql('p.country_id', G.COUNTRIES));
const countryFilters = (): Record<string, [string, string]> => Object.fromEntries(G.COUNTRIES.map((c) => ['k_' + c.id, [c.name, `p.country_id=${quote(c.id)}`]]));
const ACTIVE = `(x.revoked_at IS NULL AND x.starts_at<=${SEEN} AND (x.ends_at IS NULL OR x.ends_at>${SEEN}))`;
const bal = (k: string) => `COALESCE((SELECT balance FROM account WHERE id='p:'||p.id||':${k}'),0)`;
const RISK = `LEAST(100,COALESCE((SELECT sum(score) FROM risk_event r WHERE r.player_id=p.id AND r.status<>'temiz' AND r.at>${SEEN}-2592000000),0))`;
const cityName = '__CITY__';
const col = (key: string, label: string, sql: string, type?: Col['type']) => ({ key, label, sql, type });
export const LISTS: Record<string, List> = {
  players: {
    perm: 'player.view', name: 'Oyuncular', from: 'player p JOIN app_user u ON u.id=p.id', id: 'p.id', byCountry: true, search: ['p.id::text', 'u.username', 'p.company', 'p.name'], date: 'p.created_at', sort: 'last_seen',
    filters: { online: ['Çevrimiçi', `p.last_seen>${SEEN}-120000`], bugun: ['Bugün aktif', `EXISTS (SELECT 1 FROM player_day d WHERE d.player_id=p.id AND d.day=${TODAY}::date)`], hafta: ['Son 7 gün aktif', `p.last_seen>${SEEN}-604800000`], pasif: ['30 gündür pasif', `p.last_seen<${SEEN}-2592000000`], yasakli: ['Yasaklı', `EXISTS (SELECT 1 FROM sanction x WHERE x.player_id=p.id AND x.type='hesap' AND ${ACTIVE})`], cezali: ['Etkin cezası olan', `EXISTS (SELECT 1 FROM sanction x WHERE x.player_id=p.id AND x.type<>'uyari' AND ${ACTIVE})`], supheli: ['Risk 30 ve üstü', `${RISK}>=30`] },
    cols: [col('company', 'Şirket', 'p.company'), col('logo', 'Logo', 'p.logo'), col('username', 'Kullanıcı adı', 'u.username'), col('level', 'Seviye', 'p.level', 'int'), col('exp', 'Deneyim', 'GREATEST(0,p.bonus_exp+p.admin_exp+p.sales_total/500)', 'int'), col('usd', 'Kasa', bal('usd'), 'usd'), col('net_worth', 'Net servet', 'p.net_worth', 'usd'), col('gold', 'Altın', bal('gold'), 'int'), col('gem', 'Elmas', bal('gem'), 'int'), col('businesses', 'İşletme', '(SELECT count(*) FROM business b WHERE b.player_id=p.id)', 'int'), col('staff', 'Personel', '(SELECT COALESCE(sum(s.count),0) FROM staff_group s JOIN business b ON b.id=s.business_id WHERE b.player_id=p.id)', 'int'), col('city', 'Şehir', cityName), col('country', 'Ülke', '__COUNTRY__'), col('lang', 'Dil', 'u.lang'), col('play_ms', 'Oyun süresi', 'p.play_ms', 'dur'), col('last_seen', 'Son aktif', 'p.last_seen', 'date'), col('created_at', 'Kayıt', 'p.created_at', 'date'), col('status', 'Durum', `CASE WHEN EXISTS (SELECT 1 FROM sanction x WHERE x.player_id=p.id AND x.type='hesap' AND ${ACTIVE}) THEN 'Yasaklı' WHEN EXISTS (SELECT 1 FROM sanction x WHERE x.player_id=p.id AND x.type<>'uyari' AND ${ACTIVE}) THEN 'Kısıtlı' WHEN p.last_seen>${SEEN}-120000 THEN 'Çevrimiçi' ELSE 'Çevrimdışı' END`), col('risk', 'Risk', RISK, 'int')],
  },
  businesses: {
    perm: 'business.view', name: 'İşletmeler', from: 'business b JOIN player p ON p.id=b.player_id', id: 'b.id', search: ['b.name', 'p.company', 'b.id::text'], date: 'b.created_at', sort: 'cum_revenue',
    filters: { insaat: ['Geliştirme sürüyor', 'b.upgrade_end_at IS NOT NULL'], takili: ['Süresi geçmiş geliştirme', `b.upgrade_end_at<${SEEN}`], acilis: ['Açılış bekliyor', `b.opens_at>${SEEN}`], ...Object.fromEntries(G.SECTORS.map((s) => ['s_' + s.id, [s.name, `b.sector='${s.id}'`]])) },
    cols: [col('name', 'İşletme', 'b.name'), col('company', 'Sahibi', 'p.company'), col('sector', 'Sektör', 'b.sector'), col('city', 'Şehir', '__BCITY__'), col('district', 'Semt', 'b.district_id'), col('level', 'Adım', 'b.level', 'int'), col('staff', 'Personel', '(SELECT COALESCE(sum(count),0) FROM staff_group s WHERE s.business_id=b.id)', 'int'), col('satisfaction', 'Memnuniyet', 'round(b.satisfaction::numeric,1)::float', 'int'), col('cum_revenue', 'Toplam ciro', 'b.cum_revenue', 'usd'), col('rev7', '7 günlük ciro', `COALESCE((SELECT sum(revenue) FROM business_day d WHERE d.business_id=b.id AND d.day>${TODAY}::date-7),0)`, 'usd'), col('upgrade_end_at', 'Geliştirme bitişi', 'b.upgrade_end_at', 'date'), col('created_at', 'Kuruluş', 'b.created_at', 'date'), col('player_id', 'Oyuncu ID', 'b.player_id')],
  },
  ledger: {
    perm: 'player.view', name: 'Ekonomi hareketleri', from: "ledger_tx t JOIN player p ON p.id=t.player_id JOIN ledger_entry e ON e.tx_id=t.id AND e.account LIKE 'p:%'", id: 't.id', search: ['t.id::text', 't.reason', 'p.company'], date: 't.at', sort: 'at',
    filters: { yonetici: ['Yönetici', "t.source='yonetici'"], gorev: ['Görev', "t.source='gorev'"], kod: ['Ödül kodu', "t.source='kod'"], yatirim: ['Yatırım', "t.source='yatirim'"], satis: ['Satış', "t.reason='satis'"] },
    cols: [col('at', 'Tarih', 't.at', 'date'), col('company', 'Oyuncu', 'p.company'), col('reason', 'İşlem', 't.reason'), col('source', 'Kaynak', 't.source'), col('currency', 'Birim', "split_part(e.account,':',3)"), col('amount', 'Miktar', 'e.amount', 'int'), col('config_version', 'Ayar sürümü', 't.config_version'), col('reversed', 'Geri alındı', 'EXISTS (SELECT 1 FROM tx_reversal r WHERE r.tx_id=t.id)', 'bool'), col('player_id', 'Oyuncu ID', 't.player_id')],
  },
  sanctions: {
    perm: 'sanction.edit', name: 'Cezalar', from: 'sanction x JOIN player p ON p.id=x.player_id', id: 'x.id', search: ['p.company', 'x.reason', 'x.created_by'], date: 'x.created_at', sort: 'created_at',
    filters: { etkin: ['Etkin', ACTIVE], hesap: ['Hesap yasağı', "x.type='hesap'"], uyari: ['Uyarı', "x.type='uyari'"], kalkti: ['Kaldırılan', 'x.revoked_at IS NOT NULL'] },
    cols: [col('company', 'Oyuncu', 'p.company'), col('type', 'Tür', 'x.type'), col('reason', 'Neden', 'x.reason'), col('starts_at', 'Başlangıç', 'x.starts_at', 'date'), col('ends_at', 'Bitiş', 'x.ends_at', 'date'), col('active', 'Etkin', ACTIVE, 'bool'), col('created_by', 'Uygulayan', 'x.created_by'), col('evidence', 'Kanıt', 'x.evidence'), col('revoked_by', 'Kaldıran', 'x.revoked_by'), col('revoke_reason', 'Kaldırma nedeni', 'x.revoke_reason'), col('created_at', 'Kayıt', 'x.created_at', 'date'), col('player_id', 'Oyuncu ID', 'x.player_id')],
  },
  appeals: {
    perm: 'sanction.edit', name: 'İtirazlar', from: 'appeal a JOIN player p ON p.id=a.player_id JOIN sanction s ON s.id=a.sanction_id', id: 'a.id', search: ['p.company', 'a.text'], date: 'a.at', sort: 'at', filters: { bekliyor: ['Bekleyen', "a.status='bekliyor'"] },
    cols: [col('at', 'Tarih', 'a.at', 'date'), col('company', 'Oyuncu', 'p.company'), col('text', 'İtiraz', 'a.text'), col('type', 'Ceza', 's.type'), col('reason', 'Ceza nedeni', 's.reason'), col('status', 'Durum', 'a.status'), col('reply', 'Yanıt', 'a.reply'), col('decided_by', 'Karar veren', 'a.decided_by'), col('player_id', 'Oyuncu ID', 'a.player_id')],
  },
  risks: {
    perm: 'risk.view', name: 'Risk kayıtları', from: 'risk_event r JOIN player p ON p.id=r.player_id', id: 'r.id', search: ['p.company', 'r.rule'], date: 'r.at', sort: 'at', filters: { acik: ['Açık', "r.status='acik'"], inceleniyor: ['İncelenen', "r.status='inceleniyor'"], dogrulandi: ['Doğrulanan', "r.status='dogrulandi'"], temiz: ['Hile yok', "r.status='temiz'"] },
    cols: [col('at', 'Tarih', 'r.at', 'date'), col('company', 'Oyuncu', 'p.company'), col('rule', 'Bulgu', 'r.rule'), col('score', 'Puan', 'r.score', 'int'), col('total', 'Oyuncu riski', RISK, 'int'), col('status', 'Durum', 'r.status'), col('detail', 'Ayrıntı', 'r.detail'), col('reviewed_by', 'İnceleyen', 'r.reviewed_by'), col('note', 'Not', 'r.note'), col('player_id', 'Oyuncu ID', 'r.player_id')],
  },
  promos: {
    perm: 'promo.view', name: 'Ödül kodları', from: 'promo_code c LEFT JOIN player p ON p.id=c.player_id', id: 'c.id', search: ['c.code', 'c.note'], date: 'c.created_at', sort: 'created_at', filters: { acik: ['Kullanılabilir', `c.active AND c.starts_at<=${SEEN} AND (c.ends_at IS NULL OR c.ends_at>${SEEN}) AND (c.max_uses IS NULL OR c.uses<c.max_uses)`], kapali: ['Kapalı', 'NOT c.active'] },
    cols: [col('code', 'Kod', 'c.code'), col('usd', 'Dolar', 'c.usd', 'usd'), col('gold', 'Altın', 'c.gold', 'int'), col('gem', 'Elmas', 'c.gem', 'int'), col('exp', 'Deneyim', 'c.exp', 'int'), col('uses', 'Kullanım', 'c.uses', 'int'), col('max_uses', 'Sınır', 'c.max_uses', 'int'), col('min_level', 'En düşük seviye', 'c.min_level', 'int'), col('max_level', 'En yüksek seviye', 'c.max_level', 'int'), col('company', 'Kişiye özel', 'p.company'), col('starts_at', 'Başlangıç', 'c.starts_at', 'date'), col('ends_at', 'Bitiş', 'c.ends_at', 'date'), col('active', 'Açık', 'c.active', 'bool'), col('note', 'Açıklama', 'c.note'), col('created_by', 'Oluşturan', 'c.created_by'), col('created_at', 'Oluşturma', 'c.created_at', 'date')],
  },
  promouses: {
    perm: 'promo.view', name: 'Kod kullanımları', from: 'promo_use v JOIN promo_code c ON c.id=v.code_id JOIN player p ON p.id=v.player_id', id: 'v.tx_id', search: ['c.code', 'p.company'], date: 'v.at', sort: 'at',
    cols: [col('at', 'Tarih', 'v.at', 'date'), col('code', 'Kod', 'c.code'), col('company', 'Oyuncu', 'p.company'), col('usd', 'Dolar', 'c.usd', 'usd'), col('gold', 'Altın', 'c.gold', 'int'), col('gem', 'Elmas', 'c.gem', 'int'), col('player_id', 'Oyuncu ID', 'v.player_id')],
  },
  notices: {
    perm: 'notice.view', name: 'Duyurular', from: 'announcement n LEFT JOIN player p ON p.id=n.player_id', id: 'n.id', search: ['n.title', 'n.body'], date: 'n.created_at', sort: 'created_at', filters: { yayinda: ['Yayında', `n.cancelled_at IS NULL AND n.starts_at<=${SEEN} AND (n.ends_at IS NULL OR n.ends_at>${SEEN})`], planli: ['Planlanan', `n.cancelled_at IS NULL AND n.starts_at>${SEEN}`] },
    cols: [col('title', 'Başlık', 'n.title'), col('body', 'Metin', 'n.body'), col('category', 'Kategori', 'n.category'), col('target', 'Hedef', "CASE n.audience WHEN 'herkes' THEN 'Herkes' WHEN 'oyuncu' THEN p.company ELSE 'Seviye '||n.min_level||'–'||n.max_level END"), col('delivered', 'Ulaşan', '(SELECT count(*) FROM announcement_read r WHERE r.announcement_id=n.id)', 'int'), col('opened', 'Okuyan', '(SELECT count(*) FROM announcement_read r WHERE r.announcement_id=n.id AND r.read_at IS NOT NULL)', 'int'), col('starts_at', 'Başlangıç', 'n.starts_at', 'date'), col('ends_at', 'Bitiş', 'n.ends_at', 'date'), col('cancelled', 'Kaldırıldı', 'n.cancelled_at IS NOT NULL', 'bool'), col('created_by', 'Gönderen', 'n.created_by'), col('created_at', 'Oluşturma', 'n.created_at', 'date')],
  },
  sponsors: {
    perm: 'sponsor.view', name: 'Sponsorlar', from: 'sponsor z', id: 'z.id', search: ['z.name', 'z.body'], date: 'z.created_at', sort: 'created_at',
    filters: { yayinda: ['Yayında', `z.active AND z.starts_at<=${SEEN} AND (z.ends_at IS NULL OR z.ends_at>${SEEN})`], planli: ['Planlanan', `z.active AND z.starts_at>${SEEN}`], bitti: ['Süresi biten', `z.ends_at<=${SEEN}`], kapali: ['Kapalı', 'NOT z.active'] },
    cols: [col('name', 'Sponsor', 'z.name'), col('body', 'Metin', 'z.body'), col('state', 'Durum', `CASE WHEN NOT z.active THEN 'Kapalı' WHEN z.ends_at<=${SEEN} THEN 'Süresi bitti' WHEN z.starts_at>${SEEN} THEN 'Planlandı' ELSE 'Yayında' END`), col('countries', 'Ülkeler', "array_to_string(z.countries,', ')"), col('cities', 'Şehirler', "array_to_string(z.cities,', ')"), col('priority', 'Öncelik', 'z.priority', 'int'), col('starts_at', 'Başlangıç', 'z.starts_at', 'date'), col('ends_at', 'Bitiş', 'z.ends_at', 'date'), col('url', 'Bağlantı', 'z.url'), col('created_by', 'Ekleyen', 'z.created_by'), col('created_at', 'Oluşturma', 'z.created_at', 'date')],
  },
  audit: {
    perm: 'audit.view', name: 'Yönetici işlemleri', from: 'admin_audit a', id: 'a.id', search: ['a.admin_name', 'a.op', 'a.target_name', 'a.reason', 'a.id::text'], date: 'a.at', sort: 'at', filters: { basarisiz: ['Başarısız', 'NOT a.ok'], bakiye: ['Bakiye', "a.op IN ('player.adjust','player.reverseTx')"], ceza: ['Ceza', "a.op LIKE 'sanction.%'"], ayar: ['Ayar', "a.op LIKE 'config.%' OR a.op='settings.save'"], yonetici: ['Yönetici hesapları', "a.op LIKE 'admin.%'"], dunya: ['Ülke, dil, sponsor', "a.op LIKE 'geo.%' OR a.op LIKE 'lang.%' OR a.op LIKE 'sponsor.%'"] },
    cols: [col('at', 'Tarih', 'a.at', 'date'), col('admin_name', 'Yönetici', 'a.admin_name'), col('op', 'İşlem', 'a.op'), col('target_name', 'Hedef', 'a.target_name'), col('before', 'Önceki', 'a.before'), col('after', 'Yeni', 'a.after'), col('reason', 'Gerekçe', 'a.reason'), col('approved_by', 'Onaylayan', 'a.approved_by'), col('ok', 'Başarılı', 'a.ok', 'bool'), col('error', 'Hata', 'a.error'), col('target_id', 'Hedef ID', 'a.target_id')],
  },
  worth: {
    perm: 'ranking.view', name: 'Net servet sıralaması', from: `player p`, id: 'p.id', search: ['p.company', cityName], sort: 'net_worth',
    byCountry: true,
    cols: [col('company', 'Şirket', 'p.company'), col('level', 'Seviye', 'p.level', 'int'), col('city', 'Şehir', cityName), col('country', 'Ülke', '__COUNTRY__'), col('net_worth', 'Net servet', 'p.net_worth', 'usd'), col('player_id', 'Oyuncu ID', 'p.id')],
  },
  weekly: {
    perm: 'ranking.view', name: 'Haftalık net kâr sıralaması', from: `player p JOIN LATERAL (SELECT sum(d.profit-d.extra) v, sum(d.revenue) r FROM business_day d JOIN business b ON b.id=d.business_id WHERE b.player_id=p.id AND d.day>=date_trunc('week',${TODAY})::date) w ON w.v IS NOT NULL`, id: 'p.id', search: ['p.company', cityName], sort: 'net',
    byCountry: true,
    cols: [col('company', 'Şirket', 'p.company'), col('level', 'Seviye', 'p.level', 'int'), col('city', 'Şehir', cityName), col('country', 'Ülke', '__COUNTRY__'), col('net', 'Bu hafta net kâr', 'w.v', 'usd'), col('revenue', 'Bu hafta ciro', 'w.r', 'usd'), col('player_id', 'Oyuncu ID', 'p.id')],
  },
  finance: {
    perm: 'dashboard.view', name: 'Günlük ekonomi', from: '(SELECT day, sum(revenue) r, sum(profit) p, sum(extra) x, sum(rent) k, sum(wages) w, sum(customers) c, sum(lost) l FROM business_day GROUP BY day) d', id: 'd.day', search: [], date: "(extract(epoch from d.day::timestamp)*1000)::bigint", sort: 'day',
    cols: [col('day', 'Gün', "to_char(d.day,'YYYY-MM-DD')"), col('revenue', 'Ciro', 'd.r', 'usd'), col('profit', 'Normal net kâr', 'd.p', 'usd'), col('extra', 'Ek gider', 'd.x', 'usd'), col('rent', 'Kira', 'd.k', 'usd'), col('wages', 'Maaş', 'd.w', 'usd'), col('customers', 'Müşteri', 'd.c', 'int'), col('lost', 'Kayıp müşteri', 'd.l', 'int')],
  },
};
const RANKOK = `NOT EXISTS (SELECT 1 FROM sanction x WHERE x.player_id=p.id AND x.type IN ('siralama','hesap') AND ${ACTIVE})`;

type Q = Record<string, string | undefined>;
async function runList(pool: pg.Pool, key: string, q: Q, limit: number, offset: number, t: number) {
  const L = LISTS[key], v: unknown[] = [], w: string[] = [], filters: Record<string, [string, string]> = { ...L.filters, ...(L.byCountry ? countryFilters() : {}) };
  const p = (x: unknown) => '$' + v.push(x);
  if (q.q && L.search.length) { const a = p('%' + q.q.trim().slice(0, 80).replace(/[\\%_]/g, '\\$&') + '%'); w.push('(' + L.search.map((s) => `${s} ILIKE ${a}`).join(' OR ') + ')'); }
  if (q.filter && Object.hasOwn(filters, q.filter)) w.push('(' + filters[q.filter][1] + ')');
  if (q.player && UUID.test(q.player)) { const c = L.cols.find((c) => c.key === 'player_id' || c.key === 'target_id'); if (c) w.push(`${c.sql}::text=${p(q.player)}`); }
  if (L.date) { if (q.from && /^\d+$/.test(q.from)) w.push(`${L.date}>=${p(q.from)}::bigint`); if (q.to && /^\d+$/.test(q.to)) w.push(`${L.date}<${p(q.to)}::bigint`); }
  if (key === 'worth' || key === 'weekly') w.push(RANKOK);
  const sort = L.cols.find((c) => c.key === q.sort) ?? L.cols.find((c) => c.key === L.sort)!;
  const where = w.length ? ' WHERE ' + w.join(' AND ') : '';
  const total = Number((await pool.query(at(`SELECT count(*) n FROM ${L.from}${where}`, t), v)).rows[0].n);
  const rows = (await pool.query(at(`SELECT ${L.id}::text AS id, ${L.cols.map((c) => `${c.sql} AS "${c.key}"`).join(', ')} FROM ${L.from}${where} ORDER BY ${sort.sql} ${q.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, ${L.id} LIMIT ${limit} OFFSET ${offset}`, t), v)).rows;
  for (const r of rows) for (const c of L.cols) if (['usd', 'int', 'date', 'dur'].includes(c.type ?? '') && r[c.key] !== null) r[c.key] = Number(r[c.key]);
  return { name: L.name, total, rows, cols: L.cols.map(({ key, label, type }) => ({ key, label, type })), filters: Object.entries(filters).map(([k, x]) => ({ key: k, label: x[0] })), hasDate: !!L.date, sort: sort.key, dir: q.dir === 'asc' ? 'asc' : 'desc' };
}

export interface AdminOpts { pool: pg.Pool; live: Live; secret: string; secure: boolean; now: () => number; version: string; times: number[]; backupDir?: string; databaseUrl?: string; loginMax?: number; origins?: string[] }

export async function adminRoutes(app: FastifyInstance, o: AdminOpts) {
  const { pool, live, now } = o;
  const auth = new AdminAuth(pool, o.secret, o.secure, now);
  const started = Date.now();
  let backing = false;

  // Oyuncu API'sinden ayrı: çerezli oturum, yalnız aynı site ve özel başlık.
  app.addHook('onRequest', async (r, rep) => {
    rep.header('cache-control', 'no-store');
    if (r.method !== 'GET' && r.headers['x-panel'] !== '1') throw new GameError('FORBIDDEN', 403);
    const org = r.headers.origin;
    // Vekil Host başlığını değiştiriyorsa izinli adres ADMIN_ORIGINS ile açıkça verilir.
    if (org && !(o.origins ?? []).includes(org) && (!URL.canParse(org) || new URL(org).host !== r.headers.host)) throw new GameError('FORBIDDEN', 403);
  });
  const slow = { rateLimit: { max: o.loginMax ?? 10, timeWindow: 60_000 } };
  const S = (n: number) => ({ type: 'string', maxLength: n });
  app.post<{ Body: { username: string; password: string } }>('/login', { config: slow, schema: { body: { type: 'object', required: ['username', 'password'], additionalProperties: false, properties: { username: S(20), password: S(128) } } } }, (r, rep) => auth.login(rep, r.body.username, r.body.password));
  app.post<{ Body: { code: string; newPassword?: string } }>('/second', { config: slow, schema: { body: { type: 'object', required: ['code'], additionalProperties: false, properties: { code: S(6), newPassword: S(128) } } } }, (r, rep) => auth.second(r, rep, r.body.code, r.body.newPassword));
  app.post('/logout', (r, rep) => auth.logout(r, rep));
  app.get('/me', async (r) => {
    const a = await auth.require(r);
    const pend = async (perm: string, sql: string) => (a.perms.includes(perm) ? Number((await pool.query(sql)).rows[0].n) : 0);
    return { ...a, roleName: ROLES[a.role]?.name ?? a.role, env: isTestEnv() ? 'test' : 'live', version: o.version, permNames: PERMS, roles: Object.entries(ROLES).map(([id, x]) => ({ id, ...x })), rules: RULES, langs: live.langs.filter((l) => l.active).map((l) => ({ code: l.code, name: l.name })), switches: Object.entries(SWITCHES).map(([id, x]) => ({ id, name: x.name })),
      badges: { approvals: await pend('approval.decide', "SELECT count(*) n FROM approval WHERE status='bekliyor'"), appeals: await pend('sanction.edit', "SELECT count(*) n FROM appeal WHERE status='bekliyor'"), risks: await pend('risk.view', "SELECT count(*) n FROM risk_event WHERE status='acik'") } };
  });

  /* ---- Yazma: tek kapı. Yetki, gerekçe, tekrar koruması, onay ve denetim kaydı burada. ---- */
  const audit = (c: pg.Pool | pg.PoolClient, id: string, a: Admin, op: string, reason: string, d: { target?: { type: string; id?: string; name?: string }; before?: unknown; after?: unknown }, ok: boolean, error: string | null, apId: string | null = null, by: string | null = null) =>
    c.query('INSERT INTO admin_audit VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)', [id, now(), a.id, a.name, op, d.target?.type ?? null, d.target?.id ?? null, d.target?.name ?? null, d.before === undefined ? null : JSON.stringify(d.before), d.after === undefined ? null : JSON.stringify(d.after), reason, apId, by, ok, error]);
  async function execute(op: string, payload: P, a: Admin, reason: string, id: string, ap?: { id: string; by: string }) {
    const c = await pool.connect(), after: (() => Promise<unknown>)[] = [];
    try {
      await c.query('BEGIN');
      const x: Ctx = { c, admin: a, now: now(), id, reason, live, after };
      const d = await OPS[op].run(x, payload);
      if (d.target?.type === 'oyuncu' && d.target.id && !d.target.name) d.target.name = (await c.query('SELECT company FROM player WHERE id=$1', [d.target.id])).rows[0]?.company;
      await audit(c, id, a, op, reason, d, true, null, ap?.id, ap?.by);
      if (ap) await c.query("UPDATE approval SET status='onaylandi', decided_by=$2, decided_at=$3 WHERE id=$1", [ap.id, ap.by, now()]);
      await c.query('COMMIT');
      for (const f of after) await f();
      return { ok: true, id, result: d.result ?? null, before: d.before, after: d.after };
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      if ((e as { code?: string; constraint?: string }).constraint === 'admin_audit_pkey') throw new GameError('ALREADY_DONE', 409);
      if (e instanceof GameError) await audit(pool, randomUUID(), a, op, reason, { target: { type: 'istek', id: String(payload.playerId ?? payload.id ?? '') || undefined } }, false, (e.data?.message as string) ?? e.code, ap?.id, ap?.by);
      throw e;
    } finally { c.release(); G.useConfigAt(now()); }
  }
  app.post<{ Params: { op: string }; Body: P }>('/ops/:op', { bodyLimit: 2 * 1024 * 1024 }, async (r) => {
    const op = Object.hasOwn(OPS, r.params.op) ? OPS[r.params.op] : undefined;
    const a = await auth.require(r);
    if (!op) throw new GameError('NOT_FOUND', 404);
    const { reason: raw, ...payload } = r.body ?? {}, reason = typeof raw === 'string' ? raw.trim().slice(0, 500) : '';
    if (!a.perms.includes(op.perm)) { await audit(pool, randomUUID(), a, r.params.op, reason, {}, false, 'Yetki yok'); throw new GameError('FORBIDDEN', 403, { perm: PERMS[op.perm] }); }
    if (!op.free && reason.length < 5) throw new GameError('INVALID', 400, { message: 'Gerekçe en az 5 karakter olmalı.' });
    const id = r.headers['idempotency-key'];
    if (typeof id !== 'string' || !UUID.test(id)) throw new GameError('IDEMPOTENCY_KEY_REQUIRED', 400);
    if ((await pool.query('SELECT 1 FROM admin_audit WHERE id=$1 UNION ALL SELECT 1 FROM approval WHERE id=$1', [id])).rowCount) throw new GameError('ALREADY_DONE', 409);
    if (op.approval?.(payload, live.settings)) {
      await pool.query('INSERT INTO approval(id,at,admin_id,admin_name,op,payload,reason) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, now(), a.id, a.name, r.params.op, JSON.stringify(payload), reason]);
      return { ok: true, pending: true, id };
    }
    return execute(r.params.op, payload, a, reason, id);
  });
  app.get('/approvals', async (r) => { await auth.require(r, 'approval.decide'); return { rows: (await pool.query("SELECT v.id, v.at, v.admin_name, v.op, CASE WHEN v.op='config.publish' THEN '{}'::jsonb ELSE v.payload END payload, v.reason, v.status, v.decided_by, v.decided_at, v.note, p.company FROM approval v LEFT JOIN player p ON p.id::text=v.payload->>'playerId' ORDER BY (v.status='bekliyor') DESC, v.at DESC LIMIT 100")).rows }; });
  app.post<{ Params: { id: string }; Body: { accept: boolean; note?: string } }>('/approvals/:id', async (r) => {
    const a = await auth.require(r, 'approval.decide');
    if (!UUID.test(r.params.id)) throw new GameError('NOT_FOUND', 404);
    const v = (await pool.query('SELECT * FROM approval WHERE id=$1', [r.params.id])).rows[0];
    if (!v || v.status !== 'bekliyor') throw new GameError('ALREADY_DONE', 409);
    if (v.admin_id === a.id) throw new GameError('INVALID', 403, { message: 'Kendi isteğini onaylayamazsın. Başka bir yönetici karar vermeli.' });
    if (!a.perms.includes(OPS[v.op].perm)) throw new GameError('FORBIDDEN', 403, { perm: PERMS[OPS[v.op].perm] });
    if (r.body?.accept !== true) { await pool.query("UPDATE approval SET status='reddedildi', decided_by=$2, decided_at=$3, note=$4 WHERE id=$1 AND status='bekliyor'", [v.id, a.name, now(), String(r.body?.note ?? '').slice(0, 500)]); return { ok: true }; }
    const q = (await pool.query('SELECT id, username, role, perms, disabled_at FROM admin_user WHERE id=$1', [v.admin_id])).rows[0];
    if (q.disabled_at || !q.perms.includes(OPS[v.op].perm)) throw new GameError('INVALID', 409, { message: 'İsteği açan yöneticinin yetkisi kaldırılmış. İsteği reddet.' });
    // Denetim kaydının kimliği onay kimliğidir; iki eşzamanlı onay ikinci kez çalışmaz.
    return execute(v.op, v.payload, { id: q.id, name: q.username, role: q.role, perms: q.perms }, v.reason, v.id, { id: v.id, by: a.name });
  });

  /* ---- Okuma ---- */
  const canList = async (r: FastifyRequest, key: string) => { if (!Object.hasOwn(LISTS, key)) throw new GameError('NOT_FOUND', 404); return auth.require(r, LISTS[key].perm); };
  app.get<{ Params: { key: string }; Querystring: Q }>('/list/:key', async (r) => {
    await canList(r, r.params.key);
    const size = Math.min(100, Math.max(5, Number(r.query.size) || 25)), page = Math.min(10_000, Math.max(1, Math.floor(Number(r.query.page)) || 1));
    return { ...(await runList(pool, r.params.key, r.query, Math.floor(size), (page - 1) * Math.floor(size), now())), page, size };
  });
  app.get<{ Params: { key: string }; Querystring: Q }>('/export/:key', { config: { rateLimit: { max: 20, timeWindow: 60_000 } } }, async (r, rep) => {
    const a = await canList(r, r.params.key);
    if (!a.perms.includes('report.export')) throw new GameError('FORBIDDEN', 403, { perm: PERMS['report.export'] });
    const x = await runList(pool, r.params.key, r.query, 50_000, 0, now()), fmt = r.query.format === 'xlsx' ? 'xlsx' : 'csv';
    await audit(pool, randomUUID(), a, 'report.export', '', { target: { type: 'rapor', name: x.name }, after: { bicim: fmt, satir: x.rows.length } }, true, null);
    rep.header('content-disposition', `attachment; filename="${r.params.key}-${dayOf(now())}.${fmt}"`).type(fmt === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv; charset=utf-8');
    const cols: Col[] = [{ key: 'id', label: 'ID' }, ...x.cols];
    return fmt === 'xlsx' ? toXlsx(cols, x.rows as Record<string, Cell>[]) : toCsv(cols, x.rows as Record<string, Cell>[]);
  });

  let cache: { at: number; v: unknown } | null = null;
  app.get('/dashboard', async (r) => {
    await auth.require(r, 'dashboard.view');
    const t = now();
    if (cache && t - cache.at < 15_000 && t >= cache.at) return cache.v;
    const day0 = Math.floor(t / DAY) * DAY, d30 = dayOf(t - 29 * DAY), rows = async (sql: string, v: unknown[] = []) => (await pool.query(sql, v)).rows;
    const [p] = await rows(`SELECT count(*) total, count(*) FILTER (WHERE last_seen>$1::bigint-120000) online, count(*) FILTER (WHERE last_seen>=$2) today, count(*) FILTER (WHERE last_seen>$1::bigint-604800000) d7, count(*) FILTER (WHERE last_seen>$1::bigint-2592000000) d30, count(*) FILTER (WHERE created_at>=$2) reg, COALESCE(avg(play_ms),0) play FROM player`, [t, day0]);
    const [ret] = await rows(`SELECT count(*) n FROM player p WHERE last_seen>$1::bigint-86400000 AND (SELECT max(day) FROM player_day d WHERE d.player_id=p.id AND d.day<(to_timestamp($1/1000.0) AT TIME ZONE 'UTC')::date-1) <= (to_timestamp($1/1000.0) AT TIME ZONE 'UTC')::date-7 AND NOT EXISTS (SELECT 1 FROM player_day d WHERE d.player_id=p.id AND d.day=(to_timestamp($1/1000.0) AT TIME ZONE 'UTC')::date-2)`, [t]);
    const [ban] = await rows("SELECT count(DISTINCT player_id) n FROM sanction WHERE type='hesap' AND revoked_at IS NULL AND (ends_at IS NULL OR ends_at>$1)", [t]);
    const [b] = await rows('SELECT count(*) total, count(*) FILTER (WHERE opens_at>$1) opening, count(*) FILTER (WHERE upgrade_end_at IS NOT NULL) upgrading, count(*) FILTER (WHERE sim_at>$1::bigint-120000) open FROM business', [t]);
    const bals = Object.fromEntries((await rows("SELECT split_part(id,':',3) k, sum(balance) s FROM account WHERE id LIKE 'p:%' GROUP BY 1")).map((x) => [x.k, Number(x.s)]));
    const flow = await rows("SELECT to_char(to_timestamp(t.at/1000.0) AT TIME ZONE 'UTC','YYYY-MM-DD') d, sum(-e.amount) FILTER (WHERE e.amount<0) made, sum(e.amount) FILTER (WHERE e.amount>0) sunk FROM ledger_tx t JOIN ledger_entry e ON e.tx_id=t.id WHERE t.at>=$1 AND e.account LIKE 'sys:%' AND e.account NOT LIKE 'sys:altin:%' AND e.account NOT LIKE 'sys:elmas:%' GROUP BY 1", [day0 - 13 * DAY]);
    const act = await rows("SELECT to_char(day,'YYYY-MM-DD') d, count(*) n FROM player_day WHERE day>=$1 GROUP BY 1", [d30]), reg = await rows("SELECT to_char(to_timestamp(created_at/1000.0) AT TIME ZONE 'UTC','YYYY-MM-DD') d, count(*) n FROM player WHERE created_at>=$1 GROUP BY 1", [day0 - 29 * DAY]);
    const fin = await rows("SELECT to_char(day,'YYYY-MM-DD') d, sum(revenue) r, sum(profit-extra) p FROM business_day WHERE day>=$1 GROUP BY 1", [d30]);
    const [sus] = await rows("SELECT count(*) n FROM (SELECT player_id FROM risk_event WHERE status<>'temiz' AND at>$1 GROUP BY 1 HAVING sum(score)>=30) z", [t - 30 * DAY]);
    const levels = await rows('SELECT width_bucket(level::int,ARRAY[1,5,10,15,20,30,40]) b, count(*) n FROM player WHERE level IS NOT NULL GROUP BY 1'), sectors = await rows('SELECT sector, count(*) n FROM business GROUP BY 1 ORDER BY 2 DESC');
    const rich = await rows('SELECT id, company, logo, level, net_worth v FROM player ORDER BY net_worth DESC NULLS LAST LIMIT 5'), active = await rows('SELECT id, company, logo, level, play_ms v FROM player ORDER BY play_ms DESC LIMIT 5');
    const [err] = await rows('SELECT count(*) n FROM server_error WHERE at>$1', [t - DAY]);
    const days = (n: number) => Array.from({ length: n }, (_, i) => dayOf(t - (n - 1 - i) * DAY)), pick = (rs: Record<string, unknown>[], k: string, n: number) => days(n).map((d) => Number(rs.find((x) => x.d === d)?.[k] ?? 0));
    const today = flow.find((x) => x.d === dayOf(t));
    const v = {
      at: t, players: Object.fromEntries(Object.entries({ ...p, returned: ret.n, banned: ban.n, suspicious: sus.n }).map(([k, x]) => [k, Number(x)])), business: Object.fromEntries(Object.entries(b).map(([k, x]) => [k, Number(x)])),
      balances: { usd: bals.usd ?? 0, gold: bals.gold ?? 0, gem: bals.gem ?? 0 }, made: Number(today?.made ?? 0), sunk: Number(today?.sunk ?? 0),
      charts: { days30: days(30), active: pick(act, 'n', 30), registered: pick(reg, 'n', 30), revenue: pick(fin, 'r', 30), profit: pick(fin, 'p', 30), days14: days(14), made: pick(flow, 'made', 14), sunk: pick(flow, 'sunk', 14) },
      levels: ['1–4', '5–9', '10–14', '15–19', '20–29', '30–39', '40+'].map((k, i) => ({ k, n: Number(levels.find((x) => x.b === i + 1)?.n ?? 0) })), sectors: sectors.map((s) => ({ k: G.SECTORS.find((x) => x.id === s.sector)?.name ?? s.sector, n: Number(s.n) })),
      rich: rich.map((x) => ({ ...x, v: Number(x.v ?? 0) })), active: active.map((x) => ({ ...x, v: Number(x.v) })), errors24: Number(err.n), maintenance: live.settings.maintenance.on,
    };
    cache = { at: t, v };
    return v;
  });

  app.get<{ Params: { id: string } }>('/players/:id', async (r) => {
    const a = await auth.require(r, 'player.view'), id = r.params.id;
    if (!UUID.test(id)) throw new GameError('NOT_FOUND', 404);
    const c = await pool.connect();
    let state, exp, counters;
    try {
      // Anlık durum bellekte ilerletilir, kaydedilmez: bakmak oyuncunun oyununu etkilemez.
      await c.query('BEGIN');
      const g = await loadPlayer(c, id), at = Math.max(now(), ...g.businesses.map((b) => b.simAt));
      G.settle(g, at, randomUUID, false);
      state = G.view(g, at); exp = G.expOf(g.player); counters = g.player;
    } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); G.useConfigAt(now()); }
    const q = async (sql: string) => (await pool.query(sql.replaceAll('__NOW__', String(now())), [id])).rows;
    const [u] = await q('SELECT u.username, u.created_at, (SELECT count(*) FROM session s WHERE s.user_id=u.id AND s.expires_at>__NOW__::bigint) sessions FROM app_user u WHERE u.id=$1');
    return {
      user: { username: u.username, sessions: Number(u.sessions) }, state, exp, counters: { served: counters.served, shelved: counters.shelved, ordered: counters.ordered, hired: counters.hired, upgraded: counters.upgraded, playMs: counters.playMs, lastSeen: counters.lastSeen, adminExp: counters.adminExp },
      quests: G.QUESTS.map((x) => ({ id: x.id, title: x.title, claimed: counters.claimed.includes(x.id) })),
      days: await q("SELECT to_char(day,'YYYY-MM-DD') d FROM player_day WHERE player_id=$1 ORDER BY day DESC LIMIT 60").then((x) => x.map((y) => y.d)),
      logins: await q('SELECT at, kind, ip_hash FROM login_event WHERE user_id=$1 ORDER BY at DESC LIMIT 30'),
      risk: Number((await q(`SELECT ${RISK} v FROM player p WHERE p.id=$1`))[0].v),
      can: Object.fromEntries(Object.keys(PERMS).map((k) => [k, a.perms.includes(k)])),
    };
  });
  app.get<{ Params: { id: string }; Querystring: { level: string } }>('/players/:id/level-check', async (r) => {
    await auth.require(r, 'level.edit');
    const c = await pool.connect();
    try { await c.query('BEGIN'); const g = await loadPlayer(c, UUID.test(r.params.id) ? r.params.id : randomUUID()); return { warnings: levelWarnings(g, Math.min(100, Math.max(1, Number(r.query.level) || 1))) }; } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
  });

  app.get('/config', async (r) => {
    await auth.require(r, 'economy.view');
    const list = (await pool.query('SELECT id, effective_at, created_at, created_by, reason, cancelled_at FROM config_release ORDER BY id DESC LIMIT 100')).rows.map((x) => ({ ...x, effective_at: Number(x.effective_at), created_at: Number(x.created_at), cancelled_at: x.cancelled_at && Number(x.cancelled_at) }));
    return { base: live.releases.at(-1)?.version ?? 0, active: G.releaseAt(now()).version, data: live.latest(), defaults: G.DEFAULT_TUNING, releases: list, approval: live.settings.approval.config };
  });
  app.get<{ Params: { id: string } }>('/config/:id', async (r) => {
    await auth.require(r, 'economy.view');
    const x = (await pool.query('SELECT data FROM config_release WHERE id=$1', [Number(r.params.id) || 0])).rows[0];
    if (!x) throw new GameError('NOT_FOUND', 404);
    return x;
  });
  app.post<{ Body: { data: G.Tuning; days?: number; sector?: string } }>('/config/preview', { bodyLimit: 512 * 1024, config: { rateLimit: { max: 12, timeWindow: 60_000 } } }, async (r) => {
    await auth.require(r, 'economy.view');
    const cur = live.latest(), errors = G.validateTuning(r.body?.data, cur);
    if (errors.length) return { errors, diff: [], sim: null };
    const days = Math.min(21, Math.max(3, Math.floor(Number(r.body.days) || 14))), first = (t: G.Tuning) => (t.sectors.find((s) => s.id === r.body.sector && s.active && s.minLevel <= 1) ?? t.sectors.find((s) => s.active && s.minLevel <= 1))!.id;
    try {
      G.applyTuning(cur, 0); const old = G.previewRun(days, first(cur));
      await new Promise((ok) => setImmediate(ok)); // iki koşu arasında oyuncu isteklerine yer ver
      G.applyTuning(r.body.data, 0); const next = G.previewRun(days, first(r.body.data));
      return { errors: [], diff: diff(cur, r.body.data), sim: { days, old, next } };
    } finally { G.useConfigAt(now()); }
  });

  app.get('/geo', async (r) => { await auth.require(r, 'geo.view'); return geoInfo(pool); });
  app.get('/langs', async (r) => { await auth.require(r, 'lang.view'); return langInfo(pool, live); });
  app.get<{ Params: { code: string } }>('/langs/:code', async (r) => { await auth.require(r, 'lang.view'); return langTexts(live, r.params.code); });
  app.get<{ Params: { id: string } }>('/sponsors/:id', async (r) => { await auth.require(r, 'sponsor.view'); const x = UUID.test(r.params.id) && (await pool.query('SELECT * FROM sponsor WHERE id=$1', [r.params.id])).rows[0]; if (!x) throw new GameError('NOT_FOUND', 404); return { ...x, starts_at: Number(x.starts_at), ends_at: x.ends_at && Number(x.ends_at) }; });

  app.get('/settings', async (r) => { await auth.require(r, 'system.view'); return { settings: live.settings, defaults: DEFAULT_SETTINGS }; });
  app.get('/admins', async (r) => { await auth.require(r, 'admin.manage'); return { rows: (await pool.query('SELECT id, username, role, perms, totp_secret IS NOT NULL twofa, last_login_at, disabled_at, created_at FROM admin_user ORDER BY created_at')).rows }; });

  const backups = async () => { if (!o.backupDir) return []; const fs = await readdir(o.backupDir).catch(() => [] as string[]); return (await Promise.all(fs.filter((f) => f.endsWith('.dump')).map(async (f) => { const s = await stat(join(o.backupDir!, f)); return { name: f, size: s.size, at: Math.round(s.mtimeMs) }; }))).sort((x, y) => y.at - x.at); };
  let cpu = os.cpus(), cpuPct = 0;
  const load = () => { const c = os.cpus(); let idle = 0, tot = 0; c.forEach((x, i) => { const y = cpu[i]?.times ?? x.times; for (const k of Object.keys(x.times) as (keyof typeof x.times)[]) tot += x.times[k] - y[k]; idle += x.times.idle - y.idle; }); if (tot > 0) cpuPct = 1 - idle / tot; cpu = c; };
  const timer = setInterval(load, 5000); timer.unref(); app.addHook('onClose', async () => clearInterval(timer));
  app.get('/system', async (r) => {
    await auth.require(r, 'system.view');
    const t0 = performance.now(); await pool.query('SELECT 1'); const db = performance.now() - t0;
    const [d] = (await pool.query("SELECT pg_database_size(current_database()) size, (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()) conns, (SELECT setting::int FROM pg_settings WHERE name='max_connections') max, version() v, (SELECT count(*) FROM schema_migration) mig")).rows;
    const fs = await statfs(o.backupDir ?? '/').catch(() => null), s = [...o.times].sort((a, b) => a - b), q = (x: number) => s[Math.min(s.length - 1, Math.floor(s.length * x))] ?? 0;
    return {
      cpu: cpuPct, load: os.loadavg()[0], cores: os.cpus().length, mem: { total: os.totalmem(), free: os.freemem(), app: process.memoryUsage().rss }, disk: fs && { total: fs.blocks * fs.bsize, free: fs.bavail * fs.bsize },
      api: { count: s.length, p50: q(0.5), p95: q(0.95), max: s.at(-1) ?? 0 }, db: { ms: db, size: Number(d.size), conns: Number(d.conns), max: d.max, version: String(d.v).split(' ').slice(0, 2).join(' '), migrations: Number(d.mig), waiting: pool.waitingCount },
      uptime: Date.now() - started, version: o.version, config: G.configVersion(), env: isTestEnv() ? 'test' : 'live', backups: (await backups()).slice(0, 30), backupReady: !!(o.backupDir && o.databaseUrl), backing,
      jobs: [{ name: 'Süresi dolan oturum ve tekrar anahtarı temizliği', every: 'Saatte bir' }, { name: 'Risk taraması', every: '5 dakikada bir' }, { name: 'Ayar yenileme', every: '15 saniyede bir' }],
      errors: (await pool.query('SELECT at, method, route, message FROM server_error ORDER BY at DESC LIMIT 50')).rows,
    };
  });
  app.post('/backup', async (r) => {
    const a = await auth.require(r, 'system.manage');
    if (!o.backupDir || !o.databaseUrl) throw new GameError('INVALID', 400, { message: 'BACKUP_DIR tanımlı değil. Sunucu ayarına ekle.' });
    if (backing) throw new GameError('INVALID', 409, { message: 'Süren bir yedekleme var.' });
    backing = true;
    try {
      await mkdir(o.backupDir, { recursive: true });
      const f = `${new Date(now()).toISOString().replace(/[-:]/g, '').slice(0, 15).replace('T', '-')}.dump`, tmp = join(o.backupDir, f + '.part'), u = new URL(o.databaseUrl);
      try { await new Promise<void>((ok, no) => execFile('pg_dump', ['-Fc', '--no-owner', '-f', tmp], { timeout: 15 * 60_000, env: { ...process.env, PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1) } }, (e, _o, err) => (e ? no(new GameError('INVALID', 500, { message: 'Yedek alınamadı: ' + (err || e.message).slice(0, 300) })) : ok()))); } catch (e) { await rm(tmp, { force: true }); throw e; }
      await rename(tmp, join(o.backupDir, f));
      await audit(pool, randomUUID(), a, 'backup.create', '', { target: { type: 'sistem', name: f } }, true, null);
      return { ok: true, name: f };
    } finally { backing = false; }
  });
  app.post('/risk-scan', { config: { rateLimit: { max: 4, timeWindow: 60_000 } } }, async (r) => { await auth.require(r, 'risk.review'); return { found: await scanRisks(pool, now()) }; });
  return { cleanup: () => auth.cleanup() };
}
