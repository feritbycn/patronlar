-- Para: sent cinsinden BIGINT. Zaman: UTC epoch milisaniye BIGINT.
CREATE TABLE app_user (
  id UUID PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  disabled_at BIGINT
);
CREATE TABLE session (
  token_hash BYTEA PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE INDEX session_user_idx ON session(user_id);
CREATE INDEX session_expiry_idx ON session(expires_at);

CREATE TABLE player (
  id UUID PRIMARY KEY REFERENCES app_user(id),
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  company_key TEXT NOT NULL UNIQUE,
  logo SMALLINT NOT NULL,
  city_id TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  last_seen BIGINT NOT NULL,
  sales_total BIGINT NOT NULL DEFAULT 0 CHECK (sales_total >= 0),
  bonus_exp BIGINT NOT NULL DEFAULT 0 CHECK (bonus_exp >= 0),
  served BIGINT NOT NULL DEFAULT 0,
  shelved BIGINT NOT NULL DEFAULT 0,
  ordered BIGINT NOT NULL DEFAULT 0,
  hired BIGINT NOT NULL DEFAULT 0,
  upgraded BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE quest_claim (
  player_id UUID NOT NULL REFERENCES player(id),
  quest_id TEXT NOT NULL,
  claimed_at BIGINT NOT NULL,
  PRIMARY KEY (player_id, quest_id)
);

CREATE TABLE business (
  id UUID PRIMARY KEY,
  player_id UUID NOT NULL REFERENCES player(id),
  name TEXT NOT NULL,
  sector TEXT NOT NULL,
  district_id TEXT NOT NULL,
  level SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 30),
  created_at BIGINT NOT NULL,
  opens_at BIGINT NOT NULL,
  upgrade_to SMALLINT, upgrade_start_at BIGINT, upgrade_end_at BIGINT, upgrade_cost BIGINT NOT NULL DEFAULT 0,
  sim_at BIGINT NOT NULL,
  rent_coef DOUBLE PRECISION NOT NULL, demand_coef DOUBLE PRECISION NOT NULL,
  queue DOUBLE PRECISION NOT NULL CHECK (queue >= 0),
  satisfaction DOUBLE PRECISION NOT NULL CHECK (satisfaction BETWEEN 1 AND 5),
  service DOUBLE PRECISION NOT NULL, demand_level DOUBLE PRECISION NOT NULL,
  serve_carry DOUBLE PRECISION NOT NULL, shelve_carry DOUBLE PRECISION NOT NULL,
  rent_rem BIGINT NOT NULL, wage_rem BIGINT NOT NULL,
  cum_revenue BIGINT NOT NULL CHECK (cum_revenue >= 0), invested BIGINT NOT NULL,
  auto_order BOOLEAN NOT NULL,
  rent_due_at BIGINT NOT NULL, wage_due_at BIGINT NOT NULL,
  CHECK ((upgrade_to IS NULL) = (upgrade_end_at IS NULL))
);
CREATE INDEX business_player_idx ON business(player_id);
CREATE TABLE staff_group (
  business_id UUID NOT NULL REFERENCES business(id),
  role TEXT NOT NULL CHECK (role IN ('kasa','reyon','satinalma','mudur')),
  stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  count INTEGER NOT NULL CHECK (count > 0),
  PRIMARY KEY (business_id, role, stars)
);
CREATE TABLE training (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES business(id),
  role TEXT NOT NULL, to_stars SMALLINT NOT NULL CHECK (to_stars BETWEEN 2 AND 5),
  count INTEGER NOT NULL CHECK (count > 0), end_at BIGINT NOT NULL
);
CREATE INDEX training_business_idx ON training(business_id);
CREATE TABLE stock (
  business_id UUID NOT NULL REFERENCES business(id),
  product TEXT NOT NULL,
  shelf BIGINT NOT NULL CHECK (shelf >= 0),
  depot BIGINT NOT NULL CHECK (depot >= 0),
  carry DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (business_id, product)
);
CREATE TABLE stock_order (
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES business(id),
  product TEXT NOT NULL, qty BIGINT NOT NULL CHECK (qty > 0), cost BIGINT NOT NULL CHECK (cost >= 0), arrive_at BIGINT NOT NULL
);
CREATE INDEX stock_order_business_idx ON stock_order(business_id);
-- Oyuncu başına en çok bir el işi.
CREATE TABLE manual_job (
  player_id UUID PRIMARY KEY REFERENCES player(id),
  id UUID NOT NULL UNIQUE,
  business_id UUID NOT NULL REFERENCES business(id),
  type TEXT NOT NULL CHECK (type IN ('serve','shelve')),
  start_at BIGINT NOT NULL, end_at BIGINT NOT NULL,
  customers INTEGER NOT NULL, revenue BIGINT NOT NULL CHECK (revenue >= 0), items JSONB NOT NULL
);

-- Çift taraflı defter. sys:* hesapların bakiyesi tutulmaz (kilit çekişmesi olmasın), kayıtlardan toplanır.
CREATE TABLE account (
  id TEXT PRIMARY KEY,
  player_id UUID NOT NULL REFERENCES player(id),
  balance BIGINT NOT NULL CHECK (balance <= 9000000000000000),
  CHECK (balance >= 0 OR id LIKE '%:acik:%')
);
CREATE INDEX account_player_idx ON account(player_id);
CREATE TABLE ledger_tx (
  id UUID PRIMARY KEY,
  player_id UUID NOT NULL REFERENCES player(id),
  business_id UUID,
  at BIGINT NOT NULL,
  reason TEXT NOT NULL,
  source TEXT NOT NULL,
  config_version TEXT NOT NULL,
  request_key TEXT
);
CREATE INDEX ledger_tx_player_idx ON ledger_tx(player_id, at DESC);
CREATE TABLE ledger_entry (
  tx_id UUID NOT NULL REFERENCES ledger_tx(id),
  account TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount <> 0),
  PRIMARY KEY (tx_id, account)
);
CREATE INDEX ledger_entry_account_idx ON ledger_entry(account);
-- Defter yalnız eklenir.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'ledger is append-only'; END $$;
CREATE TRIGGER ledger_tx_ro BEFORE UPDATE OR DELETE ON ledger_tx FOR EACH ROW EXECUTE PROCEDURE forbid_change();
CREATE TRIGGER ledger_entry_ro BEFORE UPDATE OR DELETE ON ledger_entry FOR EACH ROW EXECUTE PROCEDURE forbid_change();

CREATE TABLE business_day (
  business_id UUID NOT NULL REFERENCES business(id),
  day DATE NOT NULL,
  revenue BIGINT NOT NULL, profit BIGINT NOT NULL, rent BIGINT NOT NULL, wages BIGINT NOT NULL,
  extra BIGINT NOT NULL, fund BIGINT NOT NULL, customers BIGINT NOT NULL, lost BIGINT NOT NULL,
  PRIMARY KEY (business_id, day)
);
CREATE TABLE idempotency (
  player_id UUID NOT NULL REFERENCES player(id),
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  response JSONB NOT NULL,
  at BIGINT NOT NULL,
  PRIMARY KEY (player_id, key)
);
CREATE INDEX idempotency_at_idx ON idempotency(at);
