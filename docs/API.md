# API
Tutarlar sent, zamanlar UTC milisaniye. Hata biçimi: `{ "error": "KOD", "data": {} }`. Kimlik: `Authorization: Bearer <jeton>`.

| Yol | İşlev |
|---|---|
| `POST /api/auth/register`, `/login` | `{username, password}` → `{token}` |
| `POST /api/auth/logout`, `/logout-all` | Oturumu / tüm oturumları kapatır |
| `POST /api/company` | `{name, company, logo, countryId, cityId}`; ülke ve şehir eşleşmesi denetlenir |
| `GET /api/state` | Tüm oyuncu durumu |
| `GET /api/report?days=7&businessId=` | Günlük finans |
| `GET /api/ledger?limit=50` | Defter kayıtları |
| `GET /api/features/:id` | Kilit denetimi: 403 seviye, 501 henüz yok |
| `GET /health`, `/ready` | Sağlık |

`POST /api/actions/:ad` için `Idempotency-Key` başlığı zorunludur (8–64 harf, rakam, `-`, `_`). Aynı anahtar ilk sonucu döner.

| Eylem | Gövde |
|---|---|
| `openBusiness` | `sector, districtId, name` |
| `serve`, `shelve`, `upgrade`, `cancelUpgrade` | `businessId` |
| `order` | `businessId, items: [{product, qty}]` |
| `setAutoOrder` | `businessId, on` |
| `hire`, `fire`, `train` | `businessId, role, stars, count` |
| `claimQuest` | `questId` |
| `sync` | yok |

Ek oyuncu uçları: `GET /api/meta` (herkese açık), `GET /api/inbox`, `POST /api/inbox/read`, `POST /api/promo {code}`, `POST /api/appeal {id, text}`. `x-app-version` başlığı sürüm denetimi içindir. Ek hata kodları: `MAINTENANCE` 503, `UPDATE_REQUIRED` 426, `BANNED` ve `RESTRICTED` 403, `SWITCHED_OFF` 503.

Yönetim API'si `/admin/api` altında ayrı çerezli oturumla çalışır; ayrıntı [ADMIN.md](ADMIN.md).

## Dil ve coğrafya (0.4.0)
| Uç | Açıklama |
|---|---|
| `GET /api/i18n`, `GET /api/i18n/:dil?v=` | Etkin diller ve panelden yapılan metin düzeltmeleri. Bakımda da açık |
| `POST /api/lang` `{lang}` | Dil seçimini hesaba kaydeder; giriş yanıtı `lang` döner |
| `GET /api/geo/data`, `GET /api/geo/map/:ülke?v=` | Panelden yapılan ülke, şehir ve harita değişiklikleri |
| `GET /api/geo/city/:id`, `GET /api/geo/country/:id` | Sayılar ve sıralama (20 sn önbellek); `dunya` = bütün ülkeler |
| `GET /api/sponsors?city=` | O şehirde yayındaki sponsorlar |

İstemci `x-lang` başlığı gönderir. `openBusiness` başka şehirde seviye 15, başka ülkede seviye 50 ister.

## 0.5.0 değişiklikleri
- Durum yanıtında `job` yerine `jobs` (süren işler). `serve` işletme başına kasa sayısı kadar, `shelve` ve `clean` birer tane aynı anda sürer.
- `gains`: bu yanıtta kesinleşen kazançlar (`by`, `type`, `customers`, `revenue`, `profit`, `exp`). Her kazanç bir kez bildirilir; para animasyonu yalnız bundan üretilir.
- `away`: 15 dakikadan uzun aradan sonraki ilk yanıtta özet, diğerlerinde `null`.
- Yeni eylem: `POST /api/actions/clean`. İşletmede yeni alanlar: `clean` (0,3–1), `registers`.
