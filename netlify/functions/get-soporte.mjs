import { sql } from "./utils/negocio.mjs";
import { verificarToken } from "./utils/auth.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  try {
    const sesion = verificarToken(req);
    if (!sesion) return responder(401, { ok: false, error: "Sesión inválida o expirada." });
    const negocioId = sesion.negocio_id;

    const url = new URL(req.url);
    if (url.searchParams.get("contar")) {
      const [{ total }] = await sql`
        SELECT COUNT(*)::int AS total FROM casos_soporte WHERE negocio_id = ${negocioId} AND pendiente_negocio
      `;
      return responder(200, { ok: true, pendientes: total });
    }

    const [config, faq] = await Promise.all([
      sql`SELECT clave, valor FROM config_global
          WHERE clave IN ('soporte_whatsapp', 'soporte_horario', 'soporte_casos_activo')`,
      sql`SELECT pregunta, respuesta FROM faq WHERE activa = true ORDER BY orden, id`
    ]);
    const cfg = Object.fromEntries(config.map(c => [c.clave, c.valor]));
    const casosActivos = cfg.soporte_casos_activo === "true";

    let casos = [];
    if (casosActivos) {
      const lista = await sql`
        SELECT id, asunto, estado, pendiente_negocio, creado_en, actualizado_en
        FROM casos_soporte WHERE negocio_id = ${negocioId}
        ORDER BY (estado = 'cerrado'), actualizado_en DESC LIMIT 30`;
      const ids = lista.map(c => c.id);
      const msgs = ids.length
        ? await sql`SELECT caso_id, autor, texto, creado_en FROM mensajes_caso
                    WHERE caso_id IN ${sql(ids)} ORDER BY creado_en, id`
        : [];
      const porCaso = {};
      msgs.forEach(m => { (porCaso[m.caso_id] = porCaso[m.caso_id] || []).push(m); });
      await sql`UPDATE casos_soporte SET pendiente_negocio = false WHERE negocio_id = ${negocioId} AND pendiente_negocio`;
      casos = lista.map(c => ({ ...c, mensajes: porCaso[c.id] || [] }));
    }

    return responder(200, {
      ok: true,
      whatsapp: cfg.soporte_whatsapp || "",
      horario: cfg.soporte_horario || "",
      faq,
      casos
    });
  } catch (err) {
    console.error("get-soporte:", err);
    return responder(500, { ok: false, error: "No se pudo cargar la ayuda." });
  }
};