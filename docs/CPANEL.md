# cPanel kurulumu

Gerekenler: **Setup Node.js App** (20 veya üstü), **PostgreSQL Veritabanları** (10 veya üstü), alan adında geçerli SSL. Örnekte alan adı `patron.ornek.com`, klasör `patron-sunucu`.

## 1. Veritabanı
cPanel > PostgreSQL Veritabanları: bir veritabanı, bir kullanıcı oluştur; kullanıcıyı veritabanına ekle. Adların başına hesap adı eklenir (`hesap_patron`).

## 2. Dosyalar
1. Dosya Yöneticisi'nde ana dizinde (alan adının klasöründe **değil**) `patron-sunucu` klasörü aç.
2. Releases sayfasındaki `PatronlarSavasi-cpanel.zip` dosyasını buraya yükleyip çıkar.
3. `ayar.ornek.env` dosyasının adını `ayar.env` yap, üç alanı doldur, iznini `600` yap.
4. Alan adının klasöründe deneme sürümü varsa `index.html` ve `assets` öğelerini sil. `.htaccess` ve `.well-known` kalsın.

## 3. Uygulama
Setup Node.js App > Create Application: sürüm 20+, mod Production, root `patron-sunucu`, URL alan adı (yol boş), startup file `app.js`. Create'e bas. NPM Install gerekmez.

## 4. İlk giriş
Alan adını bir kez aç. `patron-sunucu/ilk-giris.txt` içinde `yonetici` hesabının geçici parolası oluşur; ilk girişten sonra dosya silinir. Panel: `/admin/`.

Sorun olursa `patron-sunucu/hata.log` dosyasına bak.

## Güncelleme
cPanel'den veritabanı yedeği al, yeni zip'i aynı klasöre üzerine yazarak çıkar, uygulamayı Restart et. `ayar.env` ve `anahtar.txt` pakette bulunmaz, değişmez.

## Sınırlar
- Uygulama boştayken hosting onu uyutabilir; oyuncuların kazancı girişte hesaplandığı için kaybolmaz, yalnız risk taraması gecikir.
- Paneldeki yedek düğmesi hostingde `pg_dump` yoksa çalışmaz; cPanel yedeğini kullan.
