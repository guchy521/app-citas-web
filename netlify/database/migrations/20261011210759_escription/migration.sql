INSERT INTO config_global (clave, valor) VALUES
  ('wa_base_confirmacion', 'Hola {nombre}, te escribo para confirmar tu cita de {servicio} el {fecha} a las {hora}.'),
  ('wa_base_solicitud',    'Hola {nombre}, vi tu solicitud de cita para {servicio} el {fecha} a las {hora}.'),
  ('wa_base_cancelacion',  'Hola {nombre}, tu solicitud de cita para {servicio} el {fecha} a las {hora} fue cancelada.')
ON CONFLICT (clave) DO NOTHING;