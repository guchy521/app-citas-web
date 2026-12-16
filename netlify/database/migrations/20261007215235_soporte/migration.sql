CREATE TABLE IF NOT EXISTS config_global (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
INSERT INTO config_global (clave, valor) VALUES
  ('soporte_whatsapp', '50600000000'),
  ('soporte_horario', 'Lunes a viernes, 7:00 a.m. a 6:00 p.m.')
ON CONFLICT (clave) DO NOTHING;

CREATE TABLE IF NOT EXISTS mensajes_soporte (
  id SERIAL PRIMARY KEY,
  negocio_id INTEGER REFERENCES negocios(id) ON DELETE CASCADE,
  asunto TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'nuevo',
  respuesta TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS errores_app (
  id SERIAL PRIMARY KEY,
  negocio_id INTEGER,
  origen TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  detalle TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS faq (
  id SERIAL PRIMARY KEY,
  pregunta TEXT NOT NULL,
  respuesta TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0,
  activa BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS respuestas_rapidas (
  id SERIAL PRIMARY KEY,
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0
);

INSERT INTO faq (pregunta, respuesta, orden)
SELECT v.pregunta, v.respuesta, v.orden FROM (VALUES
  ('¿Cómo agrego una cita?', 'Ve a la pestaña Agendar, escribe el nombre del cliente, elige el servicio, la fecha y la hora, y toca Guardar cita.', 1),
  ('¿Cómo comparto mi enlace para que me pidan citas?', 'En la pestaña Solicitudes, al final, está tu enlace. Toca Copiar enlace y envíalo a tus clientes por WhatsApp o redes sociales.', 2),
  ('¿Qué pasa cuando alguien pide una cita por mi enlace?', 'Llega a la pestaña Solicitudes. Puedes aceptarla, y entonces pasa a tu lista de citas, o cancelarla y avisar al cliente por WhatsApp.', 3),
  ('¿Cómo cambio mi PIN?', 'En Configuración, sección PIN, escribe tu PIN actual y el nuevo (de 4 a 6 números).', 4),
  ('Olvidé mi PIN, ¿qué hago?', 'Escríbenos por WhatsApp desde este botón de Ayuda. Te daremos un PIN temporal para que entres y lo cambies.', 5),
  ('Mi PIN se bloqueó, ¿qué hago?', 'Después de 5 intentos fallidos el PIN se bloquea por 15 minutos y se libera solo. Si necesitas entrar antes, escríbenos.', 6),
  ('¿Puedo apagar la contabilidad?', 'Sí. En Configuración, sección Funciones, apaga Llevar contabilidad. Ya no se pedirá costo ni estado de pago.', 7),
  ('¿Cómo cambio el color de mi app?', 'En Configuración, sección Apariencia, elige una de las paletas y toca Guardar cambios.', 8)
) AS v(pregunta, respuesta, orden)
WHERE NOT EXISTS (SELECT 1 FROM faq);

INSERT INTO respuestas_rapidas (titulo, texto, orden)
SELECT v.titulo, v.texto, v.orden FROM (VALUES
  ('Saludo', 'Hola, gracias por escribirnos. ¿En qué podemos ayudarte?', 1),
  ('PIN temporal', 'Te generamos un PIN temporal: {PIN}. Entra con él y cámbialo en Configuración, sección PIN.', 2),
  ('PIN bloqueado', 'Tu PIN se bloqueó por varios intentos fallidos. Se libera solo en 15 minutos; si necesitas entrar ya, avísanos y lo desbloqueamos.', 3),
  ('Enlace para clientes', 'Tu enlace para que te pidan citas está en la pestaña Solicitudes, al final. Toca Copiar enlace y compártelo por WhatsApp.', 4),
  ('Revisando', 'Gracias por avisarnos. Estamos revisando el problema y te escribimos en cuanto esté resuelto.', 5),
  ('Cierre', 'Listo. ¿Hay algo más en lo que podamos ayudarte?', 6)
) AS v(titulo, texto, orden)
WHERE NOT EXISTS (SELECT 1 FROM respuestas_rapidas);