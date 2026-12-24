# Sürüm notları

## 0.5.2
- Oyun açıkken kasiyer sıradaki müşterileri beklemeden art arda geçirir; her ödeme, sunucunun onayladığı satıştır. Oyun kapalıyken eski hızıyla çalışır
- Oyun açıkken müşteri 3 kat sık gelir (panel: Ekonomi > Canlı işletme > Oyun açıkken çarpan). Ek müşteri sırayı en çok %60'a kadar doldurur. 30 günlük simülasyonda ilerleme hızı belirgin değişmedi

## 0.5.1
- Düzeltme: kasa, müşteri başına gelmeden çalışmıyor. Elle satışta istek müşteri kasaya varınca gider; kasiyerin kazancı da müşteri öderken yazılır, üstteki bakiye o anda artar
- Android durum çubuğundaki saat ve simgeler koyu zeminde okunur

## 0.5.0
- **Canlı işletme sahnesi:** dükkânın içi izometrik ve hareketli. Müşteriler girer, reyona bakar, ürün alır, kasada sıraya geçer, öder ve torbasıyla çıkar; kafe ve hızlı yemekte masaya oturur. Market, fırın, kafe ve hızlı yemeğin kendi mekânı, ekipmanı ve ürünleri vardır
- Kasaya, rafa, depoya, personele, yerdeki kire ve teslimatçıya dokunulabilir; aynı işlerin düğmeleri de durur
- Elle hizmet 8 saniyeden **1 saniyeye**, raf dizme 10 saniyeden 1,5 saniyeye indi. Satış, raf ve temizlik birbirini kilitlemez; kasa sayısı kademeyle 1'den 5'e çıkar
- Kazanç yazısı ve uçan para yalnız sunucunun onayladığı satıştan sonra görünür; satış, net kâr ve deneyim ayrı yazılır
- Raflar ve depo gerçek stoka göre boşalır. Her geliştirme adımı dükkâna yeni bir parça ekler, her kademe salonu büyütür
- Yeni: temizlik ve temizlik görevlisi. Yeni dönüş özeti: müşteri, ciro, zorunlu gider, net kâr, gelen sipariş, tükenen ürün
- Yakınlaştırma, kaydırma, içeri / dışarı görünümü, düşük / orta / yüksek grafik
- Panel: Ekonomi > Canlı işletme (süreler, müşteri çarpanı, kasa sayısı, sahne, sponsor panosu), yıldız verimi ve görev seviyeleri
- **Değişen kurallar:** yıldız verimi %60/70/80/90/100 (önce %55/70/85/95/100). Yeni işe alımda görev seviyeleri: kasiyer 2, reyon 3, temizlik 4, satın almacı 5, müdür 8 (önce hepsi 2). Alınmış personel korunur
- Veritabanı geçişi `004_live.sql`: para, işletme, personel ve süren işler korunur. Güncellemeden önce yedek al

## 0.4.0
- 6 dil: Türkçe, İngilizce, Almanca, Fransızca, İspanyolca, Arapça (sağdan sola). Telefon dili algılanır, seçim hesaba kaydedilir
- Başlangıç ülkesi: Türkiye, Almanya, ABD, Fransa, İtalya, Birleşik Krallık. 313 şehir, etkileşimli vektör harita, yüklenemezse liste
- Şehir ekonomisi: müşteri, ticaret, üretim, kira, rekabet ve nakliye; %20 kâr / %80 gider dengesi her yerde aynı
- Harita ve şehir ekranı, şehir / ülke / dünya sıralaması, sponsor alanı
- Başka şehirde işletme seviye 15, yurt dışında seviye 50. **Değişen kural:** önceden ikinci işletme (seviye 6) açık olan her şehirde kurulabiliyordu; açılmış işletmeler etkilenmez
- Panel: dil yönetimi, ülkeler ve şehirler, harita yükleme, sponsorlar, çok dilli duyuru ve bakım metni
- İstek sınırı artık oturuma göre; aynı mobil operatör adresindeki oyuncular birbirini kilitlemez
- Veritabanı geçişi `003_global.sql`: mevcut oyuncular Türkiye'ye kaydedilir; para, işletme ve şehirleri değişmez. Güncellemeden önce yedek al

## 0.3.0
- cPanel (Setup Node.js App + PostgreSQL) kurulum paketi; Node 20 ve PostgreSQL 10+ desteği
- İstek sınırı uydurma adres başlığıyla aşılamaz

## 0.2.1
- Yönetim paneli GitHub Codespaces'te tek komutla denenebilir (`./panel.sh`)

## 0.2.0
- Web yönetim paneli: iki aşamalı giriş, rol ve yetki, silinemeyen işlem geçmişi
- Oyuncu, bakiye, seviye, ceza, itiraz, işletme, ekonomi, kod, duyuru, risk, sıralama, sunucu ve yedek yönetimi
- Ekonomi ayarları sürümlü; değişiklik geriye dönük işlemez
- Oyunda gelen kutusu, ödül kodu, bakım, zorunlu güncelleme ve hesap kısıtı ekranları
- Veritabanı geçişi `002_admin.sql`: mevcut oyuncu verisi korunur

## 0.1.2
- 20 yeni şirket logosu

## 0.1.1
- Tarayıcı sürümü, hosting zip'i, GitHub Pages

## 0.1.0
- Oynanabilir çekirdek, APK ve AAB derlemesi
