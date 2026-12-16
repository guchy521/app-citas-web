import postgres from "postgres";
import { verificarToken } from "./utils/auth.mjs";
import { parsearFechaHora, aMinutosAbsolutos, minutosDesdeTexto } from "./utils/fechas.mjs";
import { formatoTitulo } from "./utils/formatoTitulo.mjs";
import { limpiarTelefono, telefonoValido } from "./utils/telefono.mjs";

const sql = postgres(process.env.NETLIFY_DB_URL);

export default async (req) => {
  const sesion = verificarToken(req);
  if (!sesion) {
    return new Response(JSON.stringify({ exito: false, mensaje: "Sesión inválida o expirada." }), { status: 401, headers: { "Content-Type": "application/json" } });
  }

  try {
    const datos = await req.json();
    const { id, nombre, telefono, servicio, fechaInicio, tiempo, costo, estadoPago } = datos;

    if (!id || !nombre || !servicio || !fechaInicio || !tiempo || !costo) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Faltan campos requeridos." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const nombreNormalizado = formatoTitulo(nombre);
    if (nombreNormalizado.trim().length < 2) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El nombre del cliente debe tener al menos 2 caracteres." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }
    if (nombreNormalizado.trim().length > 60) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El nombre del cliente no puede tener más de 60 caracteres." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    if (!telefonoValido(telefono)) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El teléfono ingresado no parece válido." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const [servicioValido] = await sql`SELECT id FROM servicios WHERE negocio_id = ${sesion.negocio_id} AND nombre = ${servicio} AND activo = true`;
    if (!servicioValido) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El servicio seleccionado no es válido." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }    

    if (Number(tiempo) <= 0 || Number(tiempo) > 24) {
      return new Response(JSON.stringify({ exito: false, mensaje: "La duración debe estar entre 1 y 24 horas." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }


    if (Number(costo) < 0) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El costo no puede ser negativo." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const partes = parsearFechaHora(fechaInicio);
    const inicioMin = aMinutosAbsolutos(partes);
    const finMin = inicioMin + Number(tiempo) * 60;

    const citasExistentes = await sql`
  SELECT to_char(fecha_inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS fecha_inicio, tiempo_horas
  FROM citas
  WHERE negocio_id = ${sesion.negocio_id} AND id != ${id}
`;

    const haySolapamiento = citasExistentes.some(c => {
      const inicioExistenteMin = minutosDesdeTexto(c.fecha_inicio);
      const finExistenteMin = inicioExistenteMin + Number(c.tiempo_horas) * 60;
      return inicioMin < finExistenteMin && finMin > inicioExistenteMin;
    });

    if (haySolapamiento) {
      return new Response(JSON.stringify({ exito: false, mensaje: "¡Atención! Reserva duplicada en este horario", duplicado: true }), { status: 409, headers: { "Content-Type": "application/json" } });
    }

    const resultado = await sql`
      UPDATE citas SET
        nombre_cliente = ${nombreNormalizado},
        telefono = ${limpiarTelefono(telefono)},
        servicio = ${servicio},
        fecha_inicio = make_timestamp(${partes.anio}, ${partes.mes}, ${partes.dia}, ${partes.hora}, ${partes.minuto}, 0),
        tiempo_horas = ${tiempo},
        costo = ${costo},
        estado_pago = ${estadoPago || 'Pendiente'}
      WHERE id = ${id} AND negocio_id = ${sesion.negocio_id}
    `;

    if (resultado.count === 0) {
      return new Response(JSON.stringify({ exito: false, mensaje: "No se encontró la cita." }), { status: 404, headers: { "Content-Type": "application/json" } });
    }

    return new Response(JSON.stringify({ exito: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ exito: false, mensaje: err.message }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
};