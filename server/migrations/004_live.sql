-- Canlı işletme: aynı anda birden çok iş, temizlik ve temizlik görevlisi. Mevcut kayıtlar korunur.
ALTER TABLE business ADD COLUMN clean DOUBLE PRECISION NOT NULL DEFAULT 1 CHECK (clean BETWEEN 0 AND 1);
ALTER TABLE manual_job DROP CONSTRAINT manual_job_pkey;
ALTER TABLE manual_job DROP CONSTRAINT manual_job_id_key;
ALTER TABLE manual_job ADD PRIMARY KEY (id);
CREATE INDEX manual_job_player_idx ON manual_job(player_id);
ALTER TABLE manual_job DROP CONSTRAINT manual_job_type_check;
ALTER TABLE manual_job ADD CONSTRAINT manual_job_type_check CHECK (type IN ('serve','shelve','clean'));
ALTER TABLE staff_group DROP CONSTRAINT staff_group_role_check;
ALTER TABLE staff_group ADD CONSTRAINT staff_group_role_check CHECK (role IN ('kasa','reyon','temizlik','satinalma','mudur'));
