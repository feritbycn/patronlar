// cPanel "Setup Node.js App" başlangıç dosyası. Ayarlar ayar.env içindedir.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const at = (...p) => path.join(__dirname, ...p), log = at('hata.log');
const fail = (m) => {
  fs.appendFileSync(log, `${new Date().toISOString()} ${m}\n`);
  // Oyun açılamasa da ne yapılacağını söyleyen sayfa; ayrıntı yalnız sunucudaki dosyada.
  require('http').createServer((_q, r) => { r.writeHead(503, { 'content-type': 'text/html; charset=utf-8' }); r.end('<meta name="viewport" content="width=device-width"><h1>Kurulum tamamlanmadı</h1><p>Sunucudaki uygulama klasöründe <b>hata.log</b> dosyasına bak.</p>'); }).listen(process.env.PORT || 3000);
};
try {
  const env = {};
  for (const l of fs.readFileSync(at('ayar.env'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) { const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m) env[m[1]] = m[2]; }
  const need = ['DB_ADI', 'DB_KULLANICI', 'DB_PAROLA'].filter((k) => !env[k]);
  if (need.length && !env.DATABASE_URL) throw new Error('ayar.env içinde boş alan var: ' + need.join(', '));
  const key = at('anahtar.txt');
  // Panel anahtarı ilk açılışta üretilir. Silinirse yöneticilerin doğrulama uygulaması yeniden kurulmalıdır.
  try { fs.writeFileSync(key, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const e = encodeURIComponent;
  Object.assign(process.env, {
    NODE_ENV: 'production',
    DATABASE_URL: env.DATABASE_URL || `postgres://${e(env.DB_KULLANICI)}:${e(env.DB_PAROLA)}@${env.DB_SUNUCU || '127.0.0.1'}:${env.DB_PORT || 5432}/${e(env.DB_ADI)}`,
    ADMIN_SECRET: fs.readFileSync(key, 'utf8').trim(), FIRST_ADMIN_FILE: at('ilk-giris.txt'),
    WEB_DIR: at('client', 'dist'), ADMIN_WEB_DIR: at('admin', 'dist'), BACKUP_DIR: at('yedekler'),
    TRUST_PROXY: '1', APP_ORIGINS: 'https://localhost', DB_POOL: env.DB_POOL || '5',
  });
  import('./server/dist/main.mjs').catch((x) => fail(x && x.stack || String(x)));
} catch (x) { fail(x.message); }
