import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { rmSync } from 'node:fs';
import type pg from 'pg';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { GameError } from '@ps/game';
import { DUMMY, hashPassword, hashToken, verify } from '../auth.ts';

export const PERMS: Record<string, string> = {
  'dashboard.view': 'Kontrol paneli', 'player.view': 'Oyuncuları görme', 'player.edit': 'Ad, şirket, görev düzeltme', 'player.access': 'Parola sıfırlama ve oturum kapatma',
  'balance.edit': 'Bakiye ve deneyim değiştirme', 'level.edit': 'Seviye değiştirme', 'sanction.edit': 'Ceza ve itiraz yönetimi', 'risk.view': 'Risk kayıtlarını görme', 'risk.review': 'Risk inceleme',
  'business.view': 'İşletmeleri görme', 'business.edit': 'İşletme düzeltme', 'economy.view': 'Ekonomi ayarlarını görme', 'economy.publish': 'Ekonomi ayarı yayımlama',
  'promo.view': 'Ödül kodlarını görme', 'promo.edit': 'Ödül kodu yönetimi', 'notice.view': 'Duyuruları görme', 'notice.edit': 'Duyuru gönderme', 'ranking.view': 'Sıralamalar', 'geo.view': 'Ülke ve şehirleri görme', 'geo.edit': 'Ülke, şehir ve harita yönetimi', 'lang.view': 'Dilleri görme', 'lang.edit': 'Dil ve çeviri yönetimi', 'sponsor.view': 'Sponsorları görme', 'sponsor.edit': 'Sponsor yönetimi',
  'report.export': 'Dışa aktarma', 'audit.view': 'İşlem geçmişi', 'approval.decide': 'İkinci onay verme', 'system.view': 'Sunucu durumu', 'system.manage': 'Bakım, sürüm, yedek', 'admin.manage': 'Yönetici hesapları',
};
const ALL = Object.keys(PERMS), VIEW = ALL.filter((p) => p.endsWith('.view') && p !== 'audit.view');
export const ROLES: Record<string, { name: string; perms: string[] }> = {
  sahip: { name: 'Sistem Sahibi', perms: ALL },
  genel: { name: 'Genel Yönetici', perms: ALL.filter((p) => p !== 'admin.manage') },
  ekonomi: { name: 'Ekonomi Yöneticisi', perms: ['dashboard.view', 'player.view', 'balance.edit', 'level.edit', 'business.view', 'business.edit', 'economy.view', 'economy.publish', 'geo.view', 'geo.edit', 'promo.view', 'ranking.view', 'report.export', 'approval.decide'] },
  moderator: { name: 'Moderatör', perms: ['dashboard.view', 'player.view', 'sanction.edit', 'risk.view', 'risk.review', 'notice.view', 'ranking.view'] },
  destek: { name: 'Destek Personeli', perms: ['dashboard.view', 'player.view', 'player.edit', 'player.access', 'business.view', 'notice.view', 'promo.view'] },
  pazarlama: { name: 'Kampanya Yöneticisi', perms: ['dashboard.view', 'promo.view', 'promo.edit', 'notice.view', 'notice.edit', 'lang.view', 'lang.edit', 'sponsor.view', 'sponsor.edit', 'geo.view', 'ranking.view', 'report.export'] },
  izleyici: { name: 'İstatistik Görüntüleyici', perms: VIEW },
  test: { name: 'Test Yetkilisi', perms: ALL.filter((p) => !['admin.manage', 'player.access', 'audit.view'].includes(p)) },
};
export const isTestEnv = () => process.env.APP_ENV === 'test';

/* ---- TOTP (RFC 6238, SHA-1, 30 sn, 6 hane) ---- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32 = (b: Buffer) => { let bits = '', s = ''; for (const x of b) bits += x.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) s += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return s; };
const unb32 = (s: string) => { let bits = ''; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g)!.map((x) => parseInt(x, 2))); };
export function totp(secret: string, step: number) {
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', unb32(secret)).update(m).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Kabul edilen adımı döner; aynı kod ikinci kez kullanılamaz. */
function checkTotp(secret: string, code: string, lastStep: number, now: number) {
  const cur = Math.floor(now / 30_000);
  for (const s of [cur, cur - 1, cur + 1]) if (s > lastStep && code.length === 6 && timingSafeEqual(Buffer.from(totp(secret, s)), Buffer.from(code))) return s;
  return null;
}

export interface Admin { id: string; name: string; role: string; perms: string[] }
const COOKIE = 'ps_admin', ABS = 12 * 3_600_000, IDLE = 30 * 60_000, PRE = 10 * 60_000;

export class AdminAuth {
  private pool: pg.Pool; private key: Buffer; private secure: boolean; private now: () => number;
  constructor(pool: pg.Pool, secret: string, secure: boolean, now: () => number) { this.pool = pool; this.key = createHash('sha256').update('totp:' + secret).digest(); this.secure = secure; this.now = now; }
  private enc(s: string) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.key, iv); return Buffer.concat([iv, c.update(s, 'utf8'), c.final(), c.getAuthTag()]).toString('base64'); }
  private dec(s: string) { const b = Buffer.from(s, 'base64'), d = createDecipheriv('aes-256-gcm', this.key, b.subarray(0, 12)); d.setAuthTag(b.subarray(-16)); return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8'); }
  private cookie(rep: FastifyReply, v: string, ms: number) { rep.header('set-cookie', `${COOKIE}=${v}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(ms / 1000)}${this.secure ? '; Secure' : ''}`); }
  private token = (r: FastifyRequest) => new RegExp(`(?:^|; )${COOKIE}=([\\w-]+)`).exec(r.headers.cookie ?? '')?.[1];
  private async open(rep: FastifyReply, id: string, stage: string, pending: string | null = null) {
    const t = randomBytes(32).toString('base64url'), n = this.now(), ttl = stage === 'full' ? ABS : PRE;
    await this.pool.query('INSERT INTO admin_session VALUES ($1,$2,$3,$4,$5,$5,$6)', [hashToken(t), id, stage, pending, n, n + ttl]);
    this.cookie(rep, t, ttl);
  }
  private async row(r: FastifyRequest) {
    const t = this.token(r), n = this.now();
    if (!t) return null;
    const x = (await this.pool.query('SELECT a.*, s.stage, s.pending_secret, s.seen_at, s.token_hash FROM admin_session s JOIN admin_user a ON a.id=s.admin_id WHERE s.token_hash=$1 AND s.expires_at>$2 AND s.seen_at>$3 AND a.disabled_at IS NULL', [hashToken(t), n, n - IDLE])).rows[0];
    if (x && n - Number(x.seen_at) > 30_000) await this.pool.query('UPDATE admin_session SET seen_at=$2 WHERE token_hash=$1', [x.token_hash, n]);
    return x ?? null;
  }
  async login(rep: FastifyReply, username: string, password: string) {
    const n = this.now();
    const a = (await this.pool.query('SELECT * FROM admin_user WHERE username_key=$1', [username.toLowerCase()])).rows[0];
    const locked = a && Number(a.locked_until) > n;
    const ok = await verify(password, a?.password_hash ?? DUMMY);
    if (!a || !ok || locked || a.disabled_at) {
      if (a && !ok && !locked) await this.fail(a.id);
      throw new GameError(locked ? 'ADMIN_LOCKED' : 'BAD_LOGIN', 401);
    }
    const secret = a.totp_secret && !a.must_change ? null : b32(randomBytes(20));
    await this.open(rep, a.id, secret ? 'setup' : 'totp', secret && this.enc(secret));
    return secret ? { stage: 'setup', secret, uri: `otpauth://totp/Patronlar%20Savasi:${encodeURIComponent(a.username)}?secret=${secret}&issuer=Patronlar%20Savasi` } : { stage: 'totp' };
  }
  private fail = (id: string) => this.pool.query('UPDATE admin_user SET failed=CASE WHEN failed>=4 THEN 0 ELSE failed+1 END, locked_until=CASE WHEN failed>=4 THEN $2 ELSE locked_until END WHERE id=$1', [id, this.now() + 15 * 60_000]);
  async second(r: FastifyRequest, rep: FastifyReply, code: string, newPassword?: string) {
    const a = await this.row(r);
    if (!a || a.stage === 'full') throw new GameError('UNAUTHORIZED', 401);
    if (Number(a.locked_until) > this.now()) throw new GameError('ADMIN_LOCKED', 401);
    const setup = a.stage === 'setup';
    const step = checkTotp(this.dec(setup ? a.pending_secret : a.totp_secret), code, setup ? 0 : Number(a.totp_step), this.now());
    if (step === null) { await this.fail(a.id); throw new GameError('BAD_CODE', 401); }
    if (setup) {
      if (!newPassword || newPassword.length < 12 || newPassword.length > 128) throw new GameError('WEAK_PASSWORD', 400);
      if (await verify(newPassword, a.password_hash)) throw new GameError('SAME_PASSWORD', 400);
      await this.pool.query('UPDATE admin_user SET totp_secret=$2, password_hash=$3, must_change=FALSE WHERE id=$1', [a.id, a.pending_secret, await hashPassword(newPassword)]);
    }
    // Koşullu güncelleme: aynı kodla iki eşzamanlı giriş olmaz.
    const u = await this.pool.query('UPDATE admin_user SET totp_step=$2, failed=0, last_login_at=$3 WHERE id=$1 AND totp_step<$2', [a.id, step, this.now()]);
    if (!u.rowCount) throw new GameError('BAD_CODE', 401);
    await this.pool.query('DELETE FROM admin_session WHERE token_hash=$1', [a.token_hash]);
    await this.open(rep, a.id, 'full');
    if (process.env.FIRST_ADMIN_FILE) rmSync(process.env.FIRST_ADMIN_FILE, { force: true });
    return { ok: true };
  }
  async logout(r: FastifyRequest, rep: FastifyReply) { const t = this.token(r); if (t) await this.pool.query('DELETE FROM admin_session WHERE token_hash=$1', [hashToken(t)]); this.cookie(rep, '', 0); return { ok: true }; }
  async require(r: FastifyRequest, perm?: string): Promise<Admin> {
    const a = await this.row(r);
    if (!a || a.stage !== 'full') throw new GameError('UNAUTHORIZED', 401);
    if (a.role === 'test' && !isTestEnv()) throw new GameError('TEST_ONLY', 403);
    if (perm && !a.perms.includes(perm)) throw new GameError('FORBIDDEN', 403, { perm: PERMS[perm] });
    return { id: a.id, name: a.username, role: a.role, perms: a.perms };
  }
  cleanup = () => this.pool.query('DELETE FROM admin_session WHERE expires_at<$1 OR seen_at<$2', [this.now(), this.now() - IDLE]);
}
export async function createAdmin(c: pg.Pool | pg.PoolClient, username: string, role: string, perms: string[], now: number) {
  const pw = randomBytes(12).toString('base64url'), id = randomUUID();
  const r = await c.query('INSERT INTO admin_user(id,username,username_key,password_hash,role,perms,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (username_key) DO NOTHING', [id, username, username.toLowerCase(), await hashPassword(pw), role, perms, now]);
  if (!r.rowCount) throw new GameError('USERNAME_TAKEN', 409);
  return { id, password: pw };
}
/** Parola ve doğrulama uygulamasını sıfırlar; hesap ilk girişte yeniden kurulur. */
export async function resetAdmin(c: pg.Pool | pg.PoolClient, id: string) {
  const pw = randomBytes(12).toString('base64url');
  await c.query('UPDATE admin_user SET password_hash=$2, totp_secret=NULL, must_change=TRUE, failed=0, locked_until=0 WHERE id=$1', [id, await hashPassword(pw)]);
  await c.query('DELETE FROM admin_session WHERE admin_id=$1', [id]);
  return pw;
}
