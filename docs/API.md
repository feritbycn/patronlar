# API
Tutarlar sent, zamanlar UTC milisaniye. Hata biçimi: `{ "error": "KOD", "data": {} }`. Kimlik: `Authorization: Bearer <jeton>`.

| Yol | İşlev |
|---|---|
| `POST /api/auth/register`, `/login` | `{username, password}` → `{token}` |
| `POST /api/auth/logout`, `/logout-all` | Oturumu / tüm oturumları kapatır |
| `POST /api/company` | `{name, company, logo, cityId}` |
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
