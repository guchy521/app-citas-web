-- Si hay datos de prueba con 2 o más casos abiertos del mismo negocio, deja solo el más reciente
UPDATE casos_soporte c
SET estado = 'cerrado', cerrado_por = 'master', pendiente_master = false
WHERE estado = 'abierto'
  AND id <> (SELECT MAX(x.id) FROM casos_soporte x
             WHERE x.negocio_id = c.negocio_id AND x.estado = 'abierto');

-- La base de datos nunca permite 2 casos abiertos del mismo negocio
CREATE UNIQUE INDEX IF NOT EXISTS un_caso_abierto_por_negocio
  ON casos_soporte (negocio_id) WHERE estado = 'abierto';