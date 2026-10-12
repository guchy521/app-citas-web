ALTER TABLE negocios ADD COLUMN IF NOT EXISTS intentos_pin_fallidos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS pin_bloqueado_hasta TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS registros_ip (
  id SERIAL PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_registros_ip_hash_fecha ON registros_ip (ip_hash, creado_en);