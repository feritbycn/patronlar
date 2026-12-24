import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import type pg from 'pg';
import { GameError } from '@ps/game';

const TTL = 30 * 86_400_000;
const N = 32768;
const derive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, 32, { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
const hashToken = (t: string) => createHash('sha256').update(t).digest();
const DUMMY = `${randomBytes(16).toString('base64')}:${randomBytes(32).toString('base64')}`;

async function verify(pw: string, stored: string) {
  const [salt, key] = stored.split(':').map((x) => Buffer.from(x, 'base64'));
  return timingSafeEqual(await derive(pw, salt), key);
}
export class Auth {
  private pool: pg.Pool;
  constructor(pool: pg.Pool) { this.pool = pool; }

  private async issue(userId: string) {
    const token = randomBytes(32).toString('base64url'); // ham jeton saklanmaz, yalnız özeti
    const now = Date.now();
    await this.pool.query('INSERT INTO session VALUES ($1,$2,$3,$4)', [hashToken(token), userId, now, now + TTL]);
    return { token };
  }
  async register(username: string, password: string) {
    const salt = randomBytes(16);
    const hash = `${salt.toString('base64')}:${(await derive(password, salt)).toString('base64')}`;
    const id = randomUUID();
    const r = await this.pool.query('INSERT INTO app_user VALUES ($1,$2,$3,$4,$5) ON CONFLICT (username_key) DO NOTHING', [id, username, username.toLowerCase(), hash, Date.now()]);
    if (!r.rowCount) throw new GameError('USERNAME_TAKEN', 409);
    return this.issue(id);
  }
  async login(username: string, password: string) {
    const u = (await this.pool.query('SELECT id, password_hash, disabled_at FROM app_user WHERE username_key=$1', [username.toLowerCase()])).rows[0];
    const ok = await verify(password, u?.password_hash ?? DUMMY); // kullanıcı yoksa da aynı süre
    if (!u || !ok || u.disabled_at) throw new GameError('BAD_LOGIN', 401);
    return this.issue(u.id);
  }
  async userOf(token: string | undefined): Promise<string> {
    if (!token || token.length > 100) throw new GameError('UNAUTHORIZED', 401);
    const now = Date.now(), h = hashToken(token);
    const r = (await this.pool.query('SELECT s.user_id, s.expires_at FROM session s JOIN app_user u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>$2 AND u.disabled_at IS NULL', [h, now])).rows[0];
    if (!r) throw new GameError('UNAUTHORIZED', 401);
    if (Number(r.expires_at) - now < TTL / 2) await this.pool.query('UPDATE session SET expires_at=$2 WHERE token_hash=$1', [h, now + TTL]);
    return r.user_id;
  }
  logout = (token: string) => this.pool.query('DELETE FROM session WHERE token_hash=$1', [hashToken(token)]);
  logoutAll = (userId: string) => this.pool.query('DELETE FROM session WHERE user_id=$1', [userId]);
  async cleanup() {
    const now = Date.now();
    await this.pool.query('DELETE FROM session WHERE expires_at < $1', [now]);
    await this.pool.query('DELETE FROM idempotency WHERE at < $1', [now - 3 * 86_400_000]);
  }
}
