# Harita verisi

- **Sınırlar ve şehir konumları:** Natural Earth 10m (https://www.naturalearthdata.com), kamu malı.
- **Bayraklar:** flag-icons, MIT lisansı (Copyright (c) 2013 Panayiotis Lipiridis). Lisans metni: `client/public/flags/LICENSE.txt`.
- **Şehir katsayıları:** nüfus büyüklüğü ve elle verilen şehir karakterinden türetilen oyun içi değerlerdir.

Yeniden üretmek: ayrı bir klasöre iki Natural Earth GeoJSON dosyasını (`ne_10m_admin_1_states_provinces.json`, `ne_10m_populated_places.json`) koy, `npm i d3-geo topojson-server topojson-client topojson-simplify flag-icons sharp`, sonra `node tools/geo/build.mjs KLASÖR bayrak`.

Kimlikler (`34`, `de-berlin`, `tr-34`) oyuncu kayıtlarında durur; yayımlandıktan sonra değiştirilmez.
Şehirler arası denge: `npx tsx tools/geo/balance.ts` ve `npm run simulate -- 30 de-berlin-merkez`.
