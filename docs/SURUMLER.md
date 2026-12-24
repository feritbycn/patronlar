# Sürüm notları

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
