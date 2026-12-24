# Yönetim paneli

Adres: `https://ALAN_ADIN/admin/`. Oyun sunucusuyla aynı süreçte, ayrı oturum ve ayrı API ile çalışır. Panel gerçek sunucu ve veritabanı ister; GitHub Pages'te ve sunucusuz APK'da yoktur, oradaki oyuncular panelde görünmez.

## Kurulum
1. `deploy/.env` içine `ADMIN_SECRET` yaz (`openssl rand -hex 32`). Boşsa panel kapalıdır.
2. `docker compose up -d --build`
3. `docker compose exec app node dist/admin-cli.js olustur KULLANICI` geçici parola verir.
4. Panele gir, doğrulama uygulamasını (Google Authenticator vb.) kur, kendi parolanı belirle.

Girişini kaybeden sistem sahibi: `docker compose exec app node dist/admin-cli.js sifirla KULLANICI`

## Sunucusuz deneme: GitHub Codespaces
Depoda Code > Codespaces > Create codespace on main. Açılan terminale `./panel.sh` yaz. Panel ve oyun adresi ile geçici parola ekrana gelir. Port varsayılan olarak yalnız senin GitHub hesabına açıktır; herkese açık yapma. Uzun süre kullanılmayan codespace GitHub tarafından silinir, verisi kaybolur; gerçek oyuncular için kullanma.

## Roller
| Rol | Özet |
|---|---|
| Sistem Sahibi | Her şey; yönetici hesapları ve onay sınırları yalnız onda |
| Genel Yönetici | Yönetici hesapları dışında her şey |
| Ekonomi Yöneticisi | Bakiye, seviye, işletme, ekonomi; ceza veremez |
| Moderatör | Ceza, itiraz, risk; para veremez |
| Destek Personeli | Kimlik düzeltme, parola sıfırlama |
| Kampanya Yöneticisi | Kod ve duyuru |
| İstatistik Görüntüleyici | Yalnız okuma |
| Test Yetkilisi | Yalnız `APP_ENV=test` sunucusunda |

Yetkiler kişi başına açılıp kapatılabilir. Denetim sunucuda yapılır.

## İşlem kuralları
- Yazma isteklerinin hepsi tek kapıdan geçer: yetki, gerekçe, tekrar koruması, denetim kaydı, aynı veritabanı işlemi.
- Bakiye üzerine yazılmaz; deftere karşı kayıt eklenir. Yönetici ve kod ödülleri ciroya ve satış deneyimine sayılmaz, net servete dahildir.
- Onay sınırını (varsayılan $100.000) aşan değişikliği başka bir yönetici onaylar.
- Ekonomi: taslak, önizleme, yayım. Yeni ayar yürürlük anından sonraki süreye uygulanır; arada oyuna girmeyen oyuncunun önceki süresi eski ayarla hesaplanır. Mevcut kira katsayıları değişmez. Net kâr en çok %30.
- Ceza süresi dolunca kendiliğinden kalkar, kayıt silinmez. Oyuncu tam yasakta itiraz edebilir.
- Risk puanı yalnız işarettir; otomatik ceza yoktur.
- `admin_audit` ve defter tablolarında değiştirme ve silme veritabanında engellidir.

## Dil, ülke ve sponsor
- **Dil yönetimi:** Metinler sunucudan değişir, uygulama güncellemesi gerekmez. Yeni dil kapalı eklenir; bütün metinler ve `{n}` gibi alanlar tamamlanmadan açılamaz. Toplu çeviri için "Dosya indir / Dosya yükle" (JSON). Sektör, ürün, unvan gibi adların Türkçesi Ekonomi sayfasındadır.
- **Yeni ülke:** 1) Ülkeyi kapalı ekle. 2) Eyalet/bölge sınırlarını GeoJSON olarak yükle (kullanım iznin olan kaynak). 3) Şehirleri ekle, yerini haritada göster. 4) Ülkeyi aç. Bayrak ülke kodundan gelir.
- Şehir katsayıları yeni açılan işletmelere uygulanır; mevcut işletmenin sözleşmesi değişmez. Kapatılan ülke veya şehirdeki oyuncular oynamaya devam eder, yeni kayıt almaz.
- **Sponsor:** Ülke ve şehir seçilmezse global. Tarihi gelince kendiliğinden açılır ve kapanır. Oyunda "Sponsor" etiketiyle görünür.
- **Duyuru ve bakım metni** dil dil yazılabilir. Boş bırakılan dil duyuruda İngilizceyi, o da yoksa Türkçeyi; bakımda Türkçeyi görür.

## Yedek
Sunucu sayfasındaki düğme `backups` birimine yedek alır. Dışarı almak: `docker compose cp app:/backups ./panel-yedek`. Geri yükleme bilerek yalnız sunucudan yapılır: `./backup.sh restore DOSYA.dump`.

## Test sunucusu
Ayrı klasörde, ayrı `.env` ile (`APP_ENV=test`, farklı alan adı ve parolalar) ikinci bir kurulum yap; `docker-compose.yml` içindeki `name` değerini değiştir. Aynı sunucuda 80/443 çakışacağından ayrı VPS önerilir.

## İstenen ama henüz olmayanlar
Oyunda karşılığı bulunmadığı için menüye konmadı; ilgili oyun sistemi eklendiğinde aynı yapıya bağlanır:
- Klan ve klan savaşı, banka ve kredi, kurye ve araç, gayrimenkul
- Reklam, Google Play satın alma, gelir raporu, VIP, market paketleri, hızlandırıcı, kozmetik
- Global sohbet, özel mesaj, arkadaşlık ve moderasyonu; bunlara bağlı ceza türleri
- Günlük ödül takvimi, sezon ve oynanabilir etkinlik (kampanya ve etkinlik şimdilik duyuru olarak gönderilir)
- Telefon bildirimi (duyuru oyun içi kutuya düşer), üretim ve ticaret sıralamaları, sezon arşivi

Oyunda karşılığı olduğu hâlde bu sürüme girmeyenler:
- Hesap yedeği/geri yükleme ve hesap devri; test sunucusuna temizlenmiş hesap kopyası
- Panelden görsel dosyası yükleme (sektör ve rozetler hazır görsellerden seçilir)
- Panel içinden geri yükleme, İngilizce arayüz (sözlük altyapısı `admin/src/lib.tsx`)

## Canlı işletme ayarları
Ekonomi > Canlı işletme: müşteri geliş çarpanı, elle hizmet / raf / temizlik süresi (en az 0,5 sn), kademeye göre kasa sayısı, sahneyi kapatma, duvardaki sponsor panosu ve ekrandaki en çok müşteri. Personel sekmesinde yıldız verimi ve görevlerin açıldığı seviye vardır. Bunlar da diğer ekonomi ayarları gibi önizlenir, gerekçeyle yayımlanır, sürümlenir ve geriye dönük işlemez.
