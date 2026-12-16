import postgres from "postgres";
import { verificarToken } from "./utils/auth.mjs";

const sql = postgres(process.env.NETLIFY_DB_URL);

export default async (req) => {
  const sesion = verificarToken(req);
  if (!sesion) {
    return new Response(JSON.stringify({ exito: false, mensaje: "Sesión inválida o expirada." }), { status: 401, headers: { "Content-Type": "application/json" } });
  }

  try {
    const datos = await req.json();
    const { nombre, correo, whatsapp, horarioApertura, horarioCierre, paleta, icono, solicitudesActivas, contabilidadActiva, mensajeConfirmacion, mensajeSolicitud, mensajeCancelacion } = datos;

    if (!nombre || !horarioApertura || !horarioCierre) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Faltan campos requeridos." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    if (nombre.length > 50) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El nombre del negocio no puede tener más de 50 caracteres." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const regexCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!correo || !regexCorreo.test(String(correo).trim())) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Ingresa un correo válido." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const correoLimpio = String(correo).trim().toLowerCase();
    const [correoExistente] = await sql`SELECT id FROM negocios WHERE correo = ${correoLimpio} AND id != ${sesion.negocio_id}`;
    if (correoExistente) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Ya existe otra cuenta registrada con ese correo." }), { status: 409, headers: { "Content-Type": "application/json" } });
    }

    const regexHora = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!regexHora.test(horarioApertura) || !regexHora.test(horarioCierre)) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El horario debe tener formato HH:MM (24 horas)." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    if (horarioApertura >= horarioCierre) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El horario de cierre debe ser posterior al de apertura." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const iconoLimpio = /^[a-z_]{2,40}$/.test(String(icono || '')) ? String(icono) : 'spa';
    const PALETAS = ['marino', 'azul', 'esmeralda', 'morado', 'vino', 'grafito', 'ambar', 'naranja'];
    const paletaLimpia = PALETAS.includes(paleta) ? paleta : 'marino';

    await sql`
  UPDATE negocios SET
    nombre = ${nombre},
    correo = ${String(correo).trim().toLowerCase()},
    whatsapp = ${whatsapp || ''},
    horario_apertura = ${horarioApertura},
    horario_cierre = ${horarioCierre},
    paleta = ${paletaLimpia},
    solicitudes_activas = ${solicitudesActivas === true},
    contabilidad_activa = ${contabilidadActiva === true},
    icono = ${iconoLimpio},
    mensaje_whatsapp_confirmacion = ${mensajeConfirmacion || ''},
    mensaje_whatsapp_solicitud = ${mensajeSolicitud || ''},
    mensaje_whatsapp_cancelacion = ${mensajeCancelacion || ''}
  WHERE id = ${sesion.negocio_id}
`;

    return new Response(JSON.stringify({ exito: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ exito: false, mensaje: err.message }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
};