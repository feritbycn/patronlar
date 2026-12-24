# Durum: 0.4.0

## Çalışan bölümler
- Hesap, oturum iptali, şirket kimliği, başlangıç akışı, seviye/deneyim, API düzeyinde seviye kilitleri
- Web yönetim paneli: [ADMIN.md](ADMIN.md)
- 6 dil, 6 ülke, 313 şehir (Türkiye'de 81 il), etkileşimli harita, şehir / ülke / dünya sıralaması, sponsor alanı
- 4 sektör: market, fırın, kafe, hızlı yemek
- El işi: hizmet, raf dizme, sipariş. Personel: kasiyer, reyon, satın almacı, müdür; 5 yıldız, eğitim, işten çıkarma
- 6 kademe x 5 adım geliştirme, iptal/iade, şube açma
- Çift taraflı defter, %20/%80 dağılımı, rezervler, 30 günlük kira/maaş, işletme fonu, finans raporu
- Çevrimdışı satış: kasiyerle 4, tam kadroyla 8, müdürle 12, üst kademede kıdemli müdürle 24 saat

## Şartnameden bilinçli sapmalar
1. **Fiyatlar yeniden dengelendi.** Verilen kira ile ilk büyük geliştirme gerçek zamanda yıllar sürüyordu.
2. **Kademe 5 adıma bölündü.** Personel yeri 2'den 5'e çıkarken cironun en çok %30 artması tek adımda bağdaşmıyordu. Her adım %15–30 aralığında.
3. **Kira ve maaş açık saatlerde işler,** 30 günde bir ayrılmış rezervden ödenir. Kapalı dükkân borç biriktirmez.
4. **Artan rezerv işletme fonuna geçer:** açıkları kapatır, eğitim öder, kasaya aktarılmaz. Böylece %20 tavanı aşılmaz.
5. **Capacitor + React** (onaylandı) ve NestJS yerine daha hafif **Fastify**.

## Bu sürümde yok
- Aşama 5–12: üretim, kurye/sipariş, pazar, bayilik, banka, klan, sıralama, arkadaşlar, günlük ödül, bildirim, reklam, satın alma, sponsor. Arayüzde kilitli görünür, API 501 döner.
- Aşama 1–4 içinden: personel deneyim seviyesi, vardiya ve moral, işletme kapatma/devretme, oyuncunun satış fiyatı belirlemesi, parola sıfırlama, hesap silme (Play Store için zorunlu).

## Denenmedi
- Gerçek Android cihaz. APK ve AAB GitHub Actions üzerinde derlenir.
- Docker Compose kurulumu: ortamda Docker çalışmıyordu. Sunucu paketi Docker'sız çalıştırıldı.
- Yük testi.

## Denge simülasyonu (180 gün, `npm run simulate -- 180`)
Tek bir bot stratejisinin sonucudur; gerçek oyuncu verisiyle yeniden ayarlanmalı.

| Oyuncu | Seviye 10 | 2. işletme | Mega işletme | Plaza |
|---|---|---|---|---|
| Hafif, günde 2x10 dk | 5. gün | 7. gün | 28. gün | 62. gün |
| Orta, günde 4x15 dk | 3. gün | 5. gün | 24. gün | 58. gün |
| Yoğun, günde 7x25 dk | 3. gün | 4. gün | 23. gün | 57. gün |

Yoğun ve hafif oyuncu geç oyunda birbirine yakın; aktif oynamanın karşılığı görevler ve siparişler gelince artırılmalı.

## Çok dil ve harita güncellemesinin sınırları (0.4.0)
- Çeviriler yapay zekâ ile yazıldı; eksiksizlik ve alanlar otomatik denetleniyor, **anadili konuşan biri okumadı.** İtalyanca, Portekizce, Rusça, Hollandaca, Japonca, Korece ve Çince bu yüzden yayımlanmadı; panelden eklenebilir.
- Yönetim paneli Türkçedir.
- Şehir katsayıları oyun içi değerlerdir, gerçek istatistik değildir. Şehir görselleri şehrin karakterine göre çizilir, fotoğraf değildir.
- Fabrika, sipariş/nakliye, ihracat/ithalat, ihale, global holding ve klan sistemleri henüz yok. Haritada ve şehir ekranında kilitli ve "bu sürümde yok" diye görünür.
- Fransa haritası anakara ve Korsika'dır; denizaşırı bölgeler yoktur.
