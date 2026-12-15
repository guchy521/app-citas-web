ALTER TABLE negocios ADD COLUMN IF NOT EXISTS acceso_hasta timestamptz;

CREATE TABLE IF NOT EXISTS pagos (
  id serial PRIMARY KEY,
  negocio_id integer NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
  monto numeric(10,2) NOT NULL,
  meses integer NOT NULL,
  nota text,
  acceso_hasta timestamptz NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pagos_negocio_idx ON pagos (negocio_id, creado_en DESC);