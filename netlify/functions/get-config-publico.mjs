import { sql } from "./utils/negocio.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  try {
    const url = new URL(req.url);
    const slug = url.searchParams.get("negocio");
    if (!slug) return responder(400, { ok: false, error: "Falta el negocio" });

    const [negocio] = await sql`
      SELECT nombre, horario_apertura, paleta, horario_cierre, dias_max_anticipacion,
             (COALESCE(solicitudes_activas, true)
              AND NOT COALESCE(suspendido, false)
              AND NOT (acceso_hasta IS NOT NULL AND acceso_hasta <= now())) AS solicitudes_activas
      FROM negocios WHERE slug = ${slug}
    `;

    if (!negocio) return responder(404, { ok: false, error: "Negocio no encontrado" });
    return responder(200, { ok: true, config: negocio });
  } catch (err) {
    console.error("get-config-publico:", err);
    return responder(500, { ok: false, error: "No se pudo cargar la información." });
  }
};