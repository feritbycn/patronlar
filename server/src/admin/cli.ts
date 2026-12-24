/** Kullanım: node dist/admin-cli.js olustur <kullanıcı> | sifirla <kullanıcı> */
import { randomUUID } from 'node:crypto';
import { makePool, migrate } from '../db.ts';
import { ROLES, createAdmin, resetAdmin } from './core.ts';

const [cmd, name] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !['olustur', 'sifirla'].includes(cmd) || !/^[A-Za-z0-9_.]{3,20}$/.test(name ?? '')) {
  console.error('Kullanım: node dist/admin-cli.js olustur|sifirla <kullanıcı adı: 3-20 harf, rakam, nokta, alt çizgi>'); process.exit(1);
}
const pool = makePool(process.env.DATABASE_URL);
try {
  await migrate(pool);
  let pw: string;
  if (cmd === 'olustur') pw = (await createAdmin(pool, name, 'sahip', ROLES.sahip.perms, Date.now())).password;
  else {
    const a = (await pool.query('SELECT id FROM admin_user WHERE username_key=$1', [name.toLowerCase()])).rows[0];
    if (!a) throw new Error('Yönetici bulunamadı');
    pw = await resetAdmin(pool, a.id);
  }
  await pool.query('INSERT INTO admin_audit(id,at,admin_name,op,target_type,target_name,reason,ok) VALUES ($7,$1,$2,$3,$4,$5,$6,TRUE)', [Date.now(), 'sunucu komutu', cmd === 'olustur' ? 'admin.create' : 'admin.reset', 'yonetici', name, 'Komut satırı', randomUUID()]);
  console.log(`Kullanıcı: ${name}\nGeçici parola: ${pw}\nİlk girişte yeni parola ve doğrulama uygulaması kurulacak.`);
} catch (e) { console.error((e as Error).message === 'USERNAME_TAKEN' ? 'Bu kullanıcı adı zaten var.' : (e as Error).message); process.exitCode = 1; } finally { await pool.end(); }
