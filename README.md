# Patronlar Savaşı 0.5.2

Sürüm notları: [docs/SURUMLER.md](docs/SURUMLER.md). Şartnamenin 1–4. aşamalarının oynanabilir çekirdeği. Kapsam, sapmalar ve eksikler: [docs/DURUM.md](docs/DURUM.md).

| Klasör | İçerik |
|---|---|
| `game/` | Oyun kuralları, ekonomi ayarları (`config.ts`), simülasyon, defter |
| `server/` | Fastify API, PostgreSQL geçişleri, kabul testleri |
| `client/` | React arayüzü ve Capacitor Android projesi |
| `admin/` | Web yönetim paneli ([docs/ADMIN.md](docs/ADMIN.md)) |
| `deploy/` | Docker Compose, Caddy (HTTPS), yedekleme |
| `game/i18n/` | Çeviri dosyaları (tr, en, de, fr, es, ar) |
| `client/public/geo/`, `flags/` | Ülke haritaları ve bayraklar ([docs/HARITA.md](docs/HARITA.md)) |
| `client/src/scene/` | Canlı dükkân: yerleşim, yol bulma, canlandırma |
| `tools/` | Denge simülasyonu, harita ve görsel hazırlama. `tools/sprites/` sahne görsellerini Blender ile üretir; bütün modeller bu projede özgün olarak kuruldu |

## Bilgisayarda çalıştırma
Node 22+ ve PostgreSQL 16 gerekir.
```
npm ci
createdb patronlar
DATABASE_URL=postgres://localhost/patronlar npm run dev:server   # 1. pencere
npm run dev:client                                               # 2. pencere, http://localhost:5173
```
Tablolar ilk açılışta kurulur. Windows PowerShell'de değişkeni önce `$env:DATABASE_URL="..."` ile tanımla.

Testler: `TEST_DATABASE_URL=postgres://localhost/postgres npm test` (geçici bir veritabanı açıp siler).
Denge: `npm run simulate -- 60`

## APK ve AAB
`main` dalına her gönderimde GitHub testleri çalıştırır, APK ile AAB'yi derler ve deponun **Releases** sayfasına ekler.

- **APK:** Telefondan Releases sayfasını aç, `.apk` dosyasını indir ve kur. Sonraki sürümler üzerine kurulur, ilerleme silinmez.
- **Sunucu:** Settings > Secrets and variables > Actions > Variables altında `VITE_API_URL` yoksa APK sunucusuz deneme modunda derlenir. VPS hazır olunca `https://alan-adin` yaz; sonraki sürüm sunucuya bağlanır. Deneme ilerlemesi hesaba taşınmaz.
- **AAB:** İmza anahtarı eklenmediyse adı `imzasiz` ile biter ve Play Console kabul etmez. İmzalı olması için bir kez anahtar üret:
```
keytool -genkeypair -keystore patronlar.jks -alias patronlar -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 patronlar.jks
```
Çıktıyı ve parolaları Settings > Secrets and variables > Actions > **Secrets** altına ekle: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`patronlar`), `ANDROID_KEY_PASSWORD`. Anahtarı ve parolayı yedekle, depoya koyma. Mağazaya göndermeden önce `VITE_API_URL` tanımlı olsun.

`client/android/app/deneme.keystore` yalnız deneme APK'sı içindir ve bilerek herkese açıktır.

## Web
Sunucusuz deneme sürümü tarayıcıda oynanır; ilerleme o tarayıcıda saklanır.

- **GitHub Pages:** Settings > Pages > Source: "Deploy from a branch", Branch: `gh-pages`, klasör `/ (root)`, Save. Adres: https://feritbycn.github.io/patronlar/
- **Hosting:** Releases sayfasındaki `PatronlarSavasi-web.zip` dosyasını `public_html` içine (veya bir alt klasöre) çıkar. PHP ya da veritabanı gerekmez.

## cPanel
Oyun ve yönetim paneli, Node.js ve PostgreSQL olan paylaşımlı hostingde de çalışır: [docs/CPANEL.md](docs/CPANEL.md).

## VPS
Docker kurulu sunucuda alan adını VPS'e yönlendir, 80 ve 443 portlarını aç:
```
cd deploy && cp .env.example .env    # DOMAIN, DB_PASSWORD, ADMIN_SECRET doldur
docker compose up -d --build
curl https://ALAN_ADIN/ready
docker compose exec app node dist/admin-cli.js olustur KULLANICI   # ilk yönetici
```
Panel: `https://ALAN_ADIN/admin/`. Güncelleme: önce `./backup.sh`, sonra `git pull && docker compose up -d --build`.
Günlük yedek için cron: `0 3 * * * /yol/deploy/backup.sh`. Yedekleri sunucu dışına da kopyala.
