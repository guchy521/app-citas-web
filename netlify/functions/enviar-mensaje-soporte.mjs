import { sql } from "./utils/negocio.mjs";
import { verificarToken } from "./utils/auth.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

const ERR_UN_CASO = "Ya tienes una consulta abierta. Ciérrala para abrir una nueva.";
const ERR_REABRIR = "Cierra tu consulta abierta antes de reabrir otra.";

export default async (req) => {
  try {
    if (req.method !== "POST") return responder(405, { ok: false, error: "Método no permitido" });
    const sesion = verificarToken(req);
    if (!sesion) return responder(401, { ok: false, error: "Sesión inválida o expirada." });
    const negocioId = sesion.negocio_id;

    let datos;
    try { datos = await req.json(); } catch { return responder(400, { ok: false, error: "Solicitud inválida." }); }
    const { accion, caso_id, asunto, mensaje } = datos || {};

    const id = caso_id == null || caso_id === "" ? null : Number(caso_id);
    if (id !== null && !Number.isInteger(id)) return responder(400, { ok: false, error: "Caso inválido." });

    // Cerrar caso (1 consulta)
    if (accion === "cerrar") {
      if (id === null) return responder(400, { ok: false, error: "Caso inválido." });
      const filas = await sql`
        UPDATE casos_soporte SET estado = 'cerrado', cerrado_por = 'negocio',
               pendiente_master = false, actualizado_en = now()
        WHERE id = ${id} AND negocio_id = ${negocioId} RETURNING id
      `;
      if (!filas.length) return responder(404, { ok: false, error: "Caso no encontrado" });
      return responder(200, { ok: true });
    }

    const m = String(mensaje || "").trim();
    if (m.length < 2 || m.length > 1000) {
      return responder(400, { ok: false, error: "El mensaje debe tener entre 2 y 1000 caracteres." });
    }
    const a = String(asunto || "").trim();
    if (id === null && (a.length < 3 || a.length > 80)) {
      return responder(400, { ok: false, error: "El asunto debe tener entre 3 y 80 caracteres." });
    }

    // Límite anti-abuso: 30 mensajes cada 24 h por negocio (1 consulta)
    const [{ total }] = await sql`
      SELECT COUNT(*)::int AS total FROM mensajes_caso mc
      JOIN casos_soporte c ON c.id = mc.caso_id
      WHERE c.negocio_id = ${negocioId} AND mc.autor = 'negocio' AND mc.creado_en > now() - interval '24 hours'
    `;
    if (total >= 30) {
      return responder(429, { ok: false, error: "Enviaste muchos mensajes hoy. Escríbenos por WhatsApp." });
    }

    // Responder un caso (reabre si estaba cerrado): una sola sentencia atómica
    if (id !== null) {
      try {
        const filas = await sql`
          WITH act AS (
            UPDATE casos_soporte SET estado = 'abierto', cerrado_por = NULL,
                   pendiente_master = true, actualizado_en = now()
            WHERE id = ${id} AND negocio_id = ${negocioId}
            RETURNING id
          )
          INSERT INTO mensajes_caso (caso_id, autor, texto)
          SELECT id, 'negocio', ${m} FROM act
          RETURNING caso_id
        `;
        if (!filas.length) return responder(404, { ok: false, error: "Caso no encontrado" });
        return responder(200, { ok: true, caso_id: id });
      } catch (e) {
        if (e.code === "23505") return responder(409, { ok: false, error: ERR_REABRIR });
        throw e;
      }
    }

    // Caso nuevo con su primer mensaje: una sola sentencia atómica
    try {
      const [fila] = await sql`
        WITH nuevo AS (
          INSERT INTO casos_soporte (negocio_id, asunto) VALUES (${negocioId}, ${a}) RETURNING id
        )
        INSERT INTO mensajes_caso (caso_id, autor, texto)
        SELECT id, 'negocio', ${m} FROM nuevo
        RETURNING caso_id
      `;
      return responder(200, { ok: true, caso_id: fila.caso_id });
    } catch (e) {
      if (e.code === "23505") return responder(409, { ok: false, error: ERR_UN_CASO });
      throw e;
    }
  } catch (err) {
    console.error("enviar-mensaje-soporte:", err);
    return responder(500, { ok: false, error: "No se pudo enviar el mensaje. Intenta de nuevo." });
  }
};