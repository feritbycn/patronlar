/** Ülke, şehir, harita, dil ve sponsor işlemleri. Yetki, gerekçe, denetim kaydı ve tekrar koruması routes.ts'teki ortak kapıdadır. */
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import * as G from '@ps/game';
import type { Live } from '../live.ts';
import { isBuiltin, missing, sourceTexts, textIn } from '../i18n.ts';
import { bad, diff, int, one, optInt, str, uuid, type Ctx, type Op, type P } from './ops.ts';

const { GameError } = G;
const real = (v: unknown, n: string, lo: number, hi: number) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) bad(`${n} ${String(lo).replace('.', ',')}–${String(hi).replace('.', ',')} arasında olmalı.`); return Math.round((v as number) * 1000) / 1000; };
const name = (v: unknown, n: string, max = 60) => { const s = str(v, n, 1, max); if (/[<>]/.test(s)) bad(`${n}: < ve > kullanılamaz.`); return s; };
const strs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []);
/** Diğer dillerdeki adlar; boş bırakılan silinir. */
const names = (v: unknown, live: Live, base: string) => Object.fromEntries(Object.entries((v ?? {}) as P).filter(([l, x]) => live.langs.some((y) => y.code === l) && typeof x === 'string' && x.trim() && x.trim() !== base).map(([l, x]) => [l, name(x, `${l} adı`)]));
/** Panelden eklenen yerlerde boş bırakılan dil İngilizce adı gösterir. Hazır verideki boşluk ise "yerel ad" demektir, doldurulmaz. */
const filled = (n: G.Names, live: Live, hazir: boolean) => (hazir || !n.en ? n : { ...Object.fromEntries(live.langs.filter((l) => l.code !== 'tr').map((l) => [l.code, n.en])), ...n });
export async function saveImage(c: pg.PoolClient, v: unknown, now: number): Promise<string | null | undefined> {
  if (v === undefined || v === '') return undefined; if (v === null) return null;
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(v)); if (!m) return bad('Görsel PNG, JPEG veya WebP olmalı.');
  const b = Buffer.from(m[2], 'base64'); if (b.length > 300 * 1024) bad('Görsel en çok 300 KB olabilir.');
  const kind = b.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpeg' : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : null;
  if (kind !== m[1]) bad('Dosyanın içeriği görsel türüyle uyuşmuyor.');
  const id = randomUUID(); await c.query('INSERT INTO media VALUES ($1,$2,$3,$4)', [id, 'image/' + kind, b, now]); return id;
}
/** Değişikliği yayımlamadan önce, işlem içindeki güncel satırlarla bütün coğrafyayı kurup denetler. */
async function merged(x: Ctx, cc?: { id: string; data: object }, ct?: { id: string; data: object }) {
  await x.c.query('LOCK TABLE geo_country, geo_city IN EXCLUSIVE MODE');
  const pack = async (t: string, o?: { id: string; data: object }) => { const r = (await x.c.query(`SELECT id, data FROM ${t}`)).rows.filter((y) => y.id !== o?.id).map((y) => ({ ...y.data, id: y.id })); if (o) r.push({ ...o.data, id: o.id }); return r; };
  return { countries: await pack('geo_country', cc), cities: await pack('geo_city', ct) } as G.GeoPatch;
}
/** setGeo eşzamanlı çalışır; denetimden sonra canlı veriye dönülür, istek arasında başka kod çalışmaz. */
function check<T>(x: Ctx, p: G.GeoPatch, f: () => T): T { try { G.setGeo(p); if (!G.startCountries().length) bad('Başlangıç için en az bir ülke ve şehir açık kalmalı.'); return f(); } finally { G.setGeo(x.live.geo); } }
const put = (x: Ctx, t: 'geo_country' | 'geo_city', id: string, data: object) => x.c.query(`INSERT INTO ${t}(id,data,updated_at) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, updated_at=GREATEST(${t}.updated_at+1,EXCLUDED.updated_at)`, [id, JSON.stringify(data), x.now]);
const rowOf = async (x: Ctx, t: 'geo_country' | 'geo_city', id: string) => ((await x.c.query(`SELECT data FROM ${t} WHERE id=$1`, [id])).rows[0]?.data ?? {}) as P;
const changes = (a: unknown, b: unknown) => { const d = diff(a, b).slice(0, 40); return { before: Object.fromEntries(d.map((r) => [r.path, r.from])), after: Object.fromEntries(d.map((r) => [r.path, r.to])) }; };

const PATH = /^M[-0-9. MLZ]+Z$/;
export const WORLD: Record<string, Op> = {
  'geo.country': {
    perm: 'geo.edit',
    run: async (x, p) => {
      const id = String(p.id ?? ''), old = G.countryOf(id); if (!/^[a-z]{2}$/.test(id)) bad('Ülke kodu iki küçük harf olmalı (ISO 3166, ör. es).');
      if (p.create === true && old) bad('Bu ülke zaten var.'); if (p.create !== true && !old) throw new GameError('NOT_FOUND', 404);
      const nm = name(p.name, 'Ülke adı'), data = { ...(await rowOf(x, 'geo_country', id)), name: nm, n: filled(names(p.n, x.live, nm), x.live, G.DEFAULT_GEO.countries.some((y) => y.id === id)), active: p.active === true, startable: p.startable === true, level: int(p.level, 'Açılma seviyesi', 1, 100), rent: real(p.rent, 'Kira katsayısı', 0.9, 1.1), demand: real(p.demand, 'Talep katsayısı', 0.9, 1.1), ship: real(p.ship, 'Nakliye katsayısı', 0.9, 1.1), ads: int(p.ads, 'Reklam alanı', 0, 5), ...(old ? {} : { map: 0, regions: [] }) };
      const next = check(x, await merged(x, { id, data }), () => { const c = G.countryOf(id)!; if (c.active && !G.citiesIn(id).some((y) => y.active)) bad('Ülkeyi açmak için önce en az bir açık şehir ekle.'); return c; });
      await put(x, 'geo_country', id, data); x.after.push(() => x.live.reload());
      return { target: { type: 'ulke', id, name: nm }, ...changes(old ? { ...old, regions: undefined } : {}, { ...next, regions: undefined }) };
    },
  },
  'geo.map': {
    perm: 'geo.edit',
    run: async (x, p) => {
      const c = G.countryOf(String(p.country)); if (!c) throw new GameError('NOT_FOUND', 404);
      const rs = Array.isArray(p.regions) ? (p.regions as P[]) : [], h = real(p.h, 'Harita yüksekliği', 100, 4000); if (!rs.length || rs.length > 400) bad('Harita 1–400 bölge içermeli.');
      const regions = rs.map((r) => {
        const id = String(r.id), d = String(r.d); if (!new RegExp(`^${c.id}-[a-z0-9-]{1,24}$`).test(id)) bad(`Bölge kimliği geçersiz: ${id.slice(0, 40)}`);
        if (!PATH.test(d) || d.length > 60_000) bad(`${id}: sınır çizgisi geçersiz.`);
        const q = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]); if (q.length < 3 || q.some(([a, b]) => !(a >= -5 && a <= 1005 && b >= -5 && b <= h + 5))) bad(`${id}: sınır harita alanının dışında.`);
        const nm = name(r.name, 'Bölge adı'), n = names(r.n, x.live, nm);
        return { meta: { id, name: nm, ...(Object.keys(n).length ? { n } : {}) }, shape: { id, d, x: real(r.x, 'x', -5, 1005), y: real(r.y, 'y', -5, h + 5), b: [Math.min(...q.map((a) => a[0])), Math.min(...q.map((a) => a[1])), Math.max(...q.map((a) => a[0])), Math.max(...q.map((a) => a[1]))] } };
      });
      const ids = new Set(regions.map((r) => r.meta.id)); if (ids.size !== regions.length) bad('Aynı bölge kimliği iki kez kullanılmış.');
      const lost = G.citiesIn(c.id).filter((y) => !ids.has(y.region)); if (lost.length) bad(`Yeni haritada şu şehirlerin bölgesi yok: ${lost.slice(0, 6).map((y) => `${y.name} (${y.region})`).join(', ')}`);
      const v = Math.max(x.now, 2), data = { ...(await rowOf(x, 'geo_country', c.id)), map: v, regions: regions.map((r) => r.meta) };
      await put(x, 'geo_country', c.id, data); await x.c.query('UPDATE geo_country SET map=$2 WHERE id=$1', [c.id, JSON.stringify({ country: c.id, w: 1000, h, regions: regions.map((r) => r.shape) })]);
      x.after.push(() => x.live.reload());
      return { target: { type: 'ulke', id: c.id, name: c.name }, before: { bolge: c.regions.length, harita: c.map }, after: { bolge: regions.length, harita: v } };
    },
  },
  'geo.city': {
    perm: 'geo.edit',
    run: async (x, p) => {
      const k = G.countryOf(String(p.country)); if (!k) throw new GameError('NOT_FOUND', 404);
      const nm = name(p.name, 'Şehir adı', 40), id = p.create === true ? `${k.id}-${str(p.slug, 'Kısa kimlik', 2, 20)}` : String(p.id), old = G.cityOf(id);
      if (p.create === true && (old || !/^[a-z]{2}-[a-z0-9-]+$/.test(id))) bad(old ? 'Bu kimlikte bir şehir var.' : 'Kısa kimlik yalnız a–z, 0–9 ve - içerebilir.');
      if (p.create !== true && (!old || old.country !== k.id)) throw new GameError('NOT_FOUND', 404);
      if (!k.regions.some((r) => r.id === p.region)) bad('Bölge bu ülkeye ait değil.');
      const prof = strs(p.profile).filter((q): q is G.Profile => (G.PROFILES as readonly string[]).includes(q)); if (!prof.length || prof.length > 3) bad('1–3 şehir karakteri seç.');
      const sec = strs(p.sectors).filter((s) => G.SECTORS.some((y) => y.id === s)); if (Array.isArray(p.sectors) && p.sectors.length && !sec.length) bad('En az bir sektör seç.');
      const prev = await rowOf(x, 'geo_city', id), was = (old?.districts ?? []), districts = (Array.isArray(p.districts) ? (p.districts as P[]) : []).map((d) => { const did = String(d.id); if (!new RegExp(`^${id}-[a-z0-9-]{1,28}$`).test(did) || G.zoneOf(did)) bad(`Semt kimliği geçersiz: ${did.slice(0, 40)}`); return { id: did, name: name(d.name, 'Semt adı', 40), rent: real(d.rent, 'Semt kirası', 0.7, 1.3), demand: real(d.demand, 'Semt talebi', 0.7, 1.3) }; });
      const kept = was.filter((d) => !districts.some((y) => y.id === d.id)); if (kept.length) bad(`Eklenmiş semt silinemez: ${kept.map((d) => d.name).join(', ')}`);
      const img = await saveImage(x.c, p.img, x.now), co = Object.fromEntries(G.COEF.map((q) => [q, real((p.coef as P)?.[q], { customer: 'Müşteri talebi', trade: 'Ticaret', rival: 'Rekabet', rent: 'Kira', prod: 'Üretim', ship: 'Nakliye' }[q], G.COEF_MIN, G.COEF_MAX)]));
      const data = { ...prev, country: k.id, region: p.region, name: nm, n: filled(names(p.n, x.live, nm), x.live, G.DEFAULT_GEO.cities.some((y) => y.id === id)), x: real(p.x, 'Harita x', 0, 1000), y: real(p.y, 'Harita y', 0, 4000), active: p.active === true, big: p.big === true ? 1 : 0, profile: prof, ...co, sectors: sec.length === G.SECTORS.length ? [] : sec, districts, ads: optInt(p.ads, 'Reklam alanı', 0, 5) ?? undefined, ...(img === undefined ? {} : { img: img ?? undefined }) };
      const next = check(x, await merged(x, undefined, { id, data }), () => { if (k.active && !G.citiesIn(k.id).some((y) => y.active)) bad('Açık bir ülkede en az bir şehir açık kalmalı.'); return G.cityOf(id)!; });
      await put(x, 'geo_city', id, data); x.after.push(() => x.live.reload());
      return { target: { type: 'sehir', id, name: nm }, ...changes(old ?? {}, next), result: { id } };
    },
  },

  'lang.save': {
    perm: 'lang.edit', free: true,
    run: async (x, p) => {
      const code = String(p.code ?? '').toLowerCase(), old = x.live.langs.find((l) => l.code === code), active = p.active === true;
      if (!G.LANG_RE.test(code)) bad('Dil kodu geçersiz (ör. it, pt, ja, zh).'); if (p.create === true ? old : !old) bad(old ? 'Bu dil zaten var.' : 'Dil bulunamadı.');
      const nm = old?.builtin ? old.name : name(p.name, 'Dil adı', 30), rtl = old?.builtin ? old.rtl : p.rtl === true;
      if (old && !active && old.active && x.live.defaultLang === code) bad('Varsayılan dil kapatılamaz. Önce başka bir dili varsayılan yap.');
      if (active && !old?.active) { const m = missing(code, sourceTexts(x.live.texts.tr), x.live.texts[code] ?? {}); if (m.length) bad(`Eksik veya hatalı ${m.length} metin var. Tamamlanmamış dil yayımlanamaz.`); }
      await x.c.query('INSERT INTO language VALUES ($1,$2,$3,$4,$5) ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, rtl=EXCLUDED.rtl, active=EXCLUDED.active, updated_at=EXCLUDED.updated_at', [code, nm, rtl, active, x.now]);
      x.after.push(() => x.live.reload());
      return { target: { type: 'dil', id: code, name: nm }, before: old && { aktif: old.active }, after: { aktif: active, ad: nm, rtl } };
    },
  },
  'lang.default': {
    perm: 'lang.edit',
    run: async (x, p) => {
      const l = x.live.langs.find((y) => y.code === p.code); if (!l?.active) bad('Yalnız etkin bir dil varsayılan olabilir.');
      await x.c.query("INSERT INTO app_setting VALUES ('lang',$1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at", [JSON.stringify({ default: l!.code }), x.now]);
      x.after.push(() => x.live.reload());
      return { target: { type: 'dil', id: l!.code, name: l!.name }, before: { varsayilan: x.live.defaultLang }, after: { varsayilan: l!.code } };
    },
  },
  /** texts: { anahtar: metin | null }; null paketteki metne döner. */
  'lang.texts': {
    perm: 'lang.edit', free: true,
    run: async (x, p) => {
      const l = x.live.langs.find((y) => y.code === p.lang); if (!l) throw new GameError('NOT_FOUND', 404);
      const src = sourceTexts(), over = x.live.texts[l.code] ?? {}, list = Object.entries((p.texts ?? {}) as P); if (!list.length || list.length > 3000) bad('Kaydedilecek metin yok.');
      const cfg = G.configTexts(), b: P = {}, a: P = {}, at = Math.max(x.now, l.v! + 1);
      for (const [k, v] of list) {
        if (!Object.hasOwn(src, k)) bad(`Bilinmeyen metin: ${k.slice(0, 60)}`);
        if (l.code === 'tr' && k in cfg) bad(`"${cfg[k]}" adı Ekonomi sayfasından değiştirilir.`);
        const t = v === null ? null : str(v, k, 1, 600); if (t !== null && G.holes(t) !== G.holes(src[k])) bad(`${k}: süslü parantezli alanlar aynen kalmalı (${G.holes(src[k]) || 'yok'}).`);
        if (Object.keys(a).length < 30) { b[k] = textIn(l.code, k, src, over) ?? null; a[k] = t ?? 'paket metni'; }
        if (t === null) await x.c.query('DELETE FROM translation WHERE lang=$1 AND key=$2', [l.code, k]);
        else await x.c.query('INSERT INTO translation VALUES ($1,$2,$3,$4,$5) ON CONFLICT (lang,key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at, updated_by=EXCLUDED.updated_by', [l.code, k, t, at, x.admin.name]);
      }
      // Silme de sürümü ilerletsin: kalan bir satır yoksa oyuncular zaten paket metnini görür.
      await x.c.query('UPDATE translation SET updated_at=$2 WHERE lang=$1 AND key=(SELECT min(key) FROM translation WHERE lang=$1)', [l.code, at]);
      x.after.push(() => x.live.reload());
      return { target: { type: 'dil', id: l.code, name: l.name }, before: b, after: { ...a, adet: list.length } };
    },
  },

  'sponsor.save': {
    perm: 'sponsor.edit',
    run: async (x, p) => {
      const old = p.id ? await one(x, 'SELECT * FROM sponsor WHERE id=$1', [uuid(p.id)]) : null, id = old?.id ?? randomUUID(), nm = name(p.name, 'Sponsor adı', 40), body = name(p.body, 'Metin', 140);
      const url = p.url ? str(p.url, 'Bağlantı', 1, 300) : null; if (url && (!URL.canParse(url) || new URL(url).protocol !== 'https:')) bad('Bağlantı https:// ile başlamalı.');
      const cs = strs(p.countries), ct = strs(p.cities); for (const c of cs) if (!G.countryOf(c)) bad(`Ülke bulunamadı: ${c}`); for (const c of ct) if (!G.cityOf(c)) bad(`Şehir bulunamadı: ${c}`);
      const st = optInt(p.startsAt, 'Başlangıç', 0, x.now + 730 * G.DAY) ?? (old ? Number(old.starts_at) : x.now), en = optInt(p.endsAt, 'Bitiş', st + 60_000, x.now + 1500 * G.DAY), tx = Object.fromEntries(Object.entries((p.i18n ?? {}) as P).filter(([l, v]) => l !== 'tr' && x.live.langs.some((y) => y.code === l) && typeof v === 'string' && v.trim()).map(([l, v]) => [l, name(v, `${l} metni`, 140)]));
      const img = await saveImage(x.c, p.img, x.now), media = img === undefined ? old?.media_id ?? null : img, pr = int(p.priority ?? 0, 'Öncelik', 0, 100);
      await x.c.query('INSERT INTO sponsor(id,name,body,i18n,url,media_id,countries,cities,priority,starts_at,ends_at,active,created_by,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14) ON CONFLICT (id) DO UPDATE SET name=$2,body=$3,i18n=$4,url=$5,media_id=$6,countries=$7,cities=$8,priority=$9,starts_at=$10,ends_at=$11,active=$12,updated_at=$14', [id, nm, body, JSON.stringify(tx), url, media, cs, ct, pr, st, en, p.active !== false, x.admin.name, x.now]);
      return { target: { type: 'sponsor', id, name: nm }, before: old && { ad: old.name, ulkeler: old.countries, sehirler: old.cities, bitis: old.ends_at && Number(old.ends_at), aktif: old.active }, after: { ad: nm, ulkeler: cs, sehirler: ct, baslangic: st, bitis: en, aktif: p.active !== false }, result: { id } };
    },
  },
};

/* ---------- Okuma ---------- */
export async function geoInfo(pool: pg.Pool) {
  const q = async (s: string) => Object.fromEntries((await pool.query(s)).rows.map((r) => [r.id, Number(r.n)]));
  return { countries: G.COUNTRIES, cities: G.CITIES, players: await q('SELECT country_id AS id, count(*) AS n FROM player GROUP BY 1'), cityPlayers: await q('SELECT city_id AS id, count(*) AS n FROM player GROUP BY 1'), businesses: await q('SELECT city_id AS id, count(*) AS n FROM business GROUP BY 1') };
}
export async function langInfo(pool: pg.Pool, live: Live) {
  const n = Object.fromEntries((await pool.query('SELECT COALESCE(u.lang,\'\') id, count(*) n FROM app_user u GROUP BY 1')).rows.map((r) => [r.id, Number(r.n)])), src = sourceTexts(live.texts.tr);
  return { default: live.defaultLang, total: Object.keys(src).length, unknown: n[''] ?? 0, rows: live.langs.map((l) => ({ ...l, builtin: isBuiltin(l.code), players: n[l.code] ?? 0, missing: missing(l.code, src, live.texts[l.code] ?? {}).length, changed: Object.keys(live.texts[l.code] ?? {}).length })) };
}
export function langTexts(live: Live, code: string) {
  const l = live.langs.find((x) => x.code === code); if (!l) throw new GameError('NOT_FOUND', 404);
  const src = sourceTexts(), over = live.texts[code] ?? {}, bad = new Set(missing(code, src, over)), en = live.texts.en ?? {};
  return { lang: l, rows: Object.entries(src).map(([key, tr]) => ({ key, tr, en: textIn('en', key, src, en) ?? '', value: textIn(code, key, src, over) ?? '', changed: over[key] !== undefined, missing: bad.has(key), fixed: code === 'tr' && key in G.configTexts() })) };
}
