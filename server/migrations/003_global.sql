-- Ülke, şehir, dil ve sponsor. Mevcut oyuncuların tamamı Türkiye'dedir; hiçbir kayıt silinmez.
ALTER TABLE player ADD COLUMN country_id TEXT NOT NULL DEFAULT 'tr';
ALTER TABLE player ALTER COLUMN country_id DROP DEFAULT;
CREATE INDEX player_country_idx ON player(country_id);
CREATE INDEX player_city_idx ON player(city_id);
ALTER TABLE business ADD COLUMN city_id TEXT, ADD COLUMN lead_coef DOUBLE PRECISION NOT NULL DEFAULT 1;
UPDATE business SET city_id=split_part(district_id,'-',1);
ALTER TABLE business ALTER COLUMN city_id SET NOT NULL;
CREATE INDEX business_city_idx ON business(city_id);
ALTER TABLE app_user ADD COLUMN lang TEXT;
ALTER TABLE announcement ADD COLUMN i18n JSONB NOT NULL DEFAULT '{}';

-- Varsayılan coğrafya kodla gelir; buradaki satırlar onun üstüne yazılan alanlar veya yeni kayıtlardır.
CREATE TABLE geo_country (id TEXT PRIMARY KEY, data JSONB NOT NULL, map JSONB, updated_at BIGINT NOT NULL);
CREATE TABLE geo_city (id TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE language (code TEXT PRIMARY KEY, name TEXT NOT NULL, rtl BOOLEAN NOT NULL, active BOOLEAN NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE translation (lang TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated_at BIGINT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY (lang, key));
CREATE TABLE media (id UUID PRIMARY KEY, mime TEXT NOT NULL, data BYTEA NOT NULL, created_at BIGINT NOT NULL);
CREATE TABLE sponsor (
  id UUID PRIMARY KEY, name TEXT NOT NULL, body TEXT NOT NULL, i18n JSONB NOT NULL DEFAULT '{}', url TEXT, media_id UUID REFERENCES media(id),
  countries TEXT[] NOT NULL DEFAULT '{}', cities TEXT[] NOT NULL DEFAULT '{}', priority SMALLINT NOT NULL DEFAULT 0,
  starts_at BIGINT NOT NULL, ends_at BIGINT, active BOOLEAN NOT NULL DEFAULT TRUE, created_by TEXT NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
-- Yeni bölümlerin yetkileri, rolü değişmemiş yöneticilere eklenir.
UPDATE admin_user SET perms = perms || ARRAY['geo.view','geo.edit','lang.view','lang.edit','sponsor.view','sponsor.edit'] WHERE role IN ('sahip','genel');
UPDATE admin_user SET perms = perms || ARRAY['geo.view','geo.edit'] WHERE role='ekonomi';
UPDATE admin_user SET perms = perms || ARRAY['lang.view','lang.edit','sponsor.view','sponsor.edit','geo.view'] WHERE role='pazarlama';
UPDATE admin_user SET perms = perms || ARRAY['geo.view','lang.view','sponsor.view'] WHERE role='izleyici';
