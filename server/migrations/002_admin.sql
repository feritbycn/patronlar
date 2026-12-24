-- Oyuncu özetleri: her kayıtta güncellenir; liste ve sıralama bunları kullanır.
ALTER TABLE player ADD COLUMN admin_exp BIGINT NOT NULL DEFAULT 0, ADD COLUMN play_ms BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN level SMALLINT, ADD COLUMN net_worth BIGINT;
CREATE INDEX player_last_seen_idx ON player(last_seen);
CREATE INDEX player_worth_idx ON player(net_worth DESC NULLS LAST);
CREATE INDEX ledger_tx_at_idx ON ledger_tx(at);
CREATE INDEX business_day_day_idx ON business_day(day);
CREATE TABLE player_day (day DATE NOT NULL, player_id UUID NOT NULL REFERENCES player(id), PRIMARY KEY (day, player_id));
CREATE INDEX player_day_player_idx ON player_day(player_id, day DESC);
INSERT INTO player_day SELECT DISTINCT (to_timestamp(last_seen/1000.0) AT TIME ZONE 'UTC')::date, id FROM player;
CREATE TABLE login_event (id BIGSERIAL PRIMARY KEY, user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE, at BIGINT NOT NULL, kind TEXT NOT NULL, ip_hash TEXT);
CREATE INDEX login_event_user_idx ON login_event(user_id, at DESC);
CREATE INDEX login_event_ip_idx ON login_event(ip_hash, at);

CREATE TABLE admin_user (
  id UUID PRIMARY KEY, username TEXT NOT NULL, username_key TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL, perms TEXT[] NOT NULL, totp_secret TEXT, totp_step BIGINT NOT NULL DEFAULT 0,
  must_change BOOLEAN NOT NULL DEFAULT TRUE, failed INTEGER NOT NULL DEFAULT 0, locked_until BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL, last_login_at BIGINT, disabled_at BIGINT
);
CREATE TABLE admin_session (
  token_hash BYTEA PRIMARY KEY, admin_id UUID NOT NULL REFERENCES admin_user(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('totp','setup','full')), pending_secret TEXT,
  created_at BIGINT NOT NULL, seen_at BIGINT NOT NULL, expires_at BIGINT NOT NULL
);
CREATE TABLE approval (
  id UUID PRIMARY KEY, at BIGINT NOT NULL, admin_id UUID NOT NULL REFERENCES admin_user(id), admin_name TEXT NOT NULL,
  op TEXT NOT NULL, payload JSONB NOT NULL, reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'bekliyor' CHECK (status IN ('bekliyor','onaylandi','reddedildi')),
  decided_by TEXT, decided_at BIGINT, note TEXT
);
CREATE TABLE admin_audit (
  id UUID PRIMARY KEY, at BIGINT NOT NULL, admin_id UUID, admin_name TEXT NOT NULL, op TEXT NOT NULL,
  target_type TEXT, target_id TEXT, target_name TEXT, before JSONB, after JSONB, reason TEXT,
  approval_id UUID, approved_by TEXT, ok BOOLEAN NOT NULL, error TEXT
);
CREATE INDEX admin_audit_at_idx ON admin_audit(at DESC);
CREATE INDEX admin_audit_target_idx ON admin_audit(target_id, at DESC);
CREATE TRIGGER admin_audit_ro BEFORE UPDATE OR DELETE ON admin_audit FOR EACH ROW EXECUTE PROCEDURE forbid_change();
CREATE TRIGGER admin_audit_nt BEFORE TRUNCATE ON admin_audit FOR EACH STATEMENT EXECUTE PROCEDURE forbid_change();

CREATE TABLE sanction (
  id UUID PRIMARY KEY, player_id UUID NOT NULL REFERENCES player(id),
  type TEXT NOT NULL CHECK (type IN ('uyari','hesap','gelistirme','odul','siralama')),
  reason TEXT NOT NULL, evidence TEXT NOT NULL DEFAULT '', starts_at BIGINT NOT NULL, ends_at BIGINT, created_by TEXT NOT NULL, created_at BIGINT NOT NULL,
  revoked_at BIGINT, revoked_by TEXT, revoke_reason TEXT, CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX sanction_player_idx ON sanction(player_id);
CREATE TABLE appeal (
  id UUID PRIMARY KEY, sanction_id UUID NOT NULL UNIQUE REFERENCES sanction(id), player_id UUID NOT NULL REFERENCES player(id),
  text TEXT NOT NULL, at BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'bekliyor' CHECK (status IN ('bekliyor','kabul','red')),
  reply TEXT, decided_by TEXT, decided_at BIGINT
);
CREATE TABLE announcement (
  id UUID PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, category TEXT NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('herkes','oyuncu','seviye')), player_id UUID REFERENCES player(id), min_level SMALLINT, max_level SMALLINT,
  starts_at BIGINT NOT NULL, ends_at BIGINT, created_by TEXT NOT NULL, created_at BIGINT NOT NULL, cancelled_at BIGINT
);
CREATE TABLE announcement_read (announcement_id UUID NOT NULL REFERENCES announcement(id), player_id UUID NOT NULL REFERENCES player(id), delivered_at BIGINT NOT NULL, read_at BIGINT, PRIMARY KEY (announcement_id, player_id));
CREATE TABLE promo_code (
  id UUID PRIMARY KEY, code TEXT NOT NULL UNIQUE, usd BIGINT NOT NULL CHECK (usd>=0), gold BIGINT NOT NULL CHECK (gold>=0), gem BIGINT NOT NULL CHECK (gem>=0), exp BIGINT NOT NULL CHECK (exp>=0),
  starts_at BIGINT NOT NULL, ends_at BIGINT, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0, min_level SMALLINT NOT NULL DEFAULT 1, max_level SMALLINT NOT NULL DEFAULT 100,
  player_id UUID REFERENCES player(id), note TEXT NOT NULL DEFAULT '', active BOOLEAN NOT NULL DEFAULT TRUE, created_by TEXT NOT NULL, created_at BIGINT NOT NULL,
  CHECK (max_uses IS NULL OR uses <= max_uses), CHECK (usd+gold+gem+exp > 0)
);
CREATE TABLE promo_use (code_id UUID NOT NULL REFERENCES promo_code(id), player_id UUID NOT NULL REFERENCES player(id), at BIGINT NOT NULL, tx_id UUID NOT NULL, PRIMARY KEY (code_id, player_id));
CREATE TABLE tx_reversal (tx_id UUID PRIMARY KEY REFERENCES ledger_tx(id), reversal_id UUID NOT NULL, at BIGINT NOT NULL);
CREATE TABLE risk_event (
  id UUID PRIMARY KEY, player_id UUID NOT NULL REFERENCES player(id), rule TEXT NOT NULL, dedupe TEXT NOT NULL UNIQUE, score SMALLINT NOT NULL, detail JSONB NOT NULL, at BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'acik' CHECK (status IN ('acik','inceleniyor','dogrulandi','temiz')), reviewed_by TEXT, reviewed_at BIGINT, note TEXT
);
CREATE INDEX risk_event_player_idx ON risk_event(player_id, at DESC);
CREATE TABLE config_release (id SERIAL PRIMARY KEY, data JSONB NOT NULL, effective_at BIGINT NOT NULL, created_at BIGINT NOT NULL, created_by TEXT NOT NULL, reason TEXT NOT NULL, cancelled_at BIGINT);
CREATE TABLE app_setting (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE server_error (id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, method TEXT NOT NULL, route TEXT NOT NULL, message TEXT NOT NULL);
CREATE INDEX server_error_at_idx ON server_error(at DESC);
