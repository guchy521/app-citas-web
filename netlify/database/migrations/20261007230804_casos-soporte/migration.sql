ALTER TABLE negocios ADD COLUMN IF NOT EXISTS debe_cambiar_pin BOOLEAN NOT NULL DEFAULT false;

DROP TABLE IF EXISTS mensajes_soporte;

CREATE TABLE IF NOT EXISTS casos_soporte (
  id SERIAL PRIMARY KEY,
  negocio_id INTEGER REFERENCES negocios(id) ON DELETE CASCADE,
  asunto TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'abierto',
  cerrado_por TEXT,
  pendiente_master BOOLEAN NOT NULL DEFAULT true,
  pendiente_negocio BOOLEAN NOT NULL DEFAULT false,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mensajes_caso (
  id SERIAL PRIMARY KEY,
  caso_id INTEGER NOT NULL REFERENCES casos_soporte(id) ON DELETE CASCADE,
  autor TEXT NOT NULL,
  texto TEXT NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mensajes_caso ON mensajes_caso (caso_id, creado_en);