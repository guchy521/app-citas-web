import { sql, obtenerNegocioIdPorSlug } from "./utils/negocio.mjs";
import { parsearFechaHora } from "./utils/fechas.mjs";
import { limpiarTelefono, telefonoValido } from "./utils/telefono.mjs";

export default async (req) => {
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ exito: false, mensaje: "Método no permitido" }), { status: 405, headers: { "Content-Type": "application/json" } });
    }

    const { negocio, nombre, telefono, servicio, fechaInicio } = await req.json();

    if (!negocio || !nombre || !servicio || !fechaInicio) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Faltan datos requeridos." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const nombreLimpio = String(nombre).trim();
    if (nombreLimpio.length < 2) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Ingresa tu nombre completo." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    if (!telefonoValido(telefono)) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El teléfono ingresado no parece válido." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const [fila] = await sql`
      SELECT id, solicitudes_activas, suspendido,
             (acceso_hasta IS NOT NULL AND acceso_hasta <= now()) AS vencido
      FROM negocios WHERE slug = ${negocio}
    `;
    if (!fila) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Negocio no encontrado." }), { status: 404, headers: { "Content-Type": "application/json" } });
    }
    if (fila.solicitudes_activas === false || fila.suspendido || fila.vencido) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Este negocio no está aceptando solicitudes en línea por ahora." }), { status: 403, headers: { "Content-Type": "application/json" } });
    }

    const [servicioValido] = await sql`SELECT id FROM servicios WHERE negocio_id = ${fila.id} AND nombre = ${servicio} AND activo = true`;
    if (!servicioValido) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El servicio seleccionado no es válido." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const partes = parsearFechaHora(fechaInicio);

    await sql`
      INSERT INTO solicitudes (negocio_id, nombre_cliente, telefono, servicio, fecha_inicio)
      VALUES (
        ${fila.id}, ${nombreLimpio}, ${limpiarTelefono(telefono)}, ${servicio},
        make_timestamp(${partes.anio}, ${partes.mes}, ${partes.dia}, ${partes.hora}, ${partes.minuto}, 0)
      )
    `;

    return new Response(JSON.stringify({ exito: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (err) {
    console.error("crear-solicitud:", err);
    return new Response(JSON.stringify({ exito: false, mensaje: "No se pudo enviar la solicitud. Intenta de nuevo." }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
};