UPDATE casos_soporte c SET estado = 'cerrado', cerrado_por = 'master'
WHERE estado = 'abierto'
  AND id <> (SELECT MAX(id) FROM casos_soporte x
             WHERE x.negocio_id = c.negocio_id AND x.estado = 'abierto');

CREATE UNIQUE INDEX IF NOT EXISTS un_caso_abierto_por_negocio
  ON casos_soporte (negocio_id) WHERE estado = 'abierto';