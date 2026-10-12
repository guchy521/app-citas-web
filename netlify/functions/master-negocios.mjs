import { sql } from "./utils/negocio.mjs";
import { validarMaster } from "./utils/master.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  try {
    if (!validarMaster(req)) return responder(401, { ok: false, error: "No autorizado" });

    const negocios = await sql`
      SELECT n.id, n.nombre, n.correo, n.slug, n.suspendido, n.creado_en,
             (n.pin_bloqueado_hasta IS NOT NULL AND n.pin_bloqueado_hasta > now()) AS pin_bloqueado,
             (SELECT COUNT(*)::int FROM citas c WHERE c.negocio_id = n.id) AS total_citas
      FROM negocios n
      ORDER BY n.creado_en DESC, n.id DESC
    `;
    const [r] = await sql`
      SELECT COUNT(*)::int AS registros_24h FROM registros_ip WHERE creado_en > now() - interval '24 hours'
    `;
    const totalCitas = negocios.reduce((suma, n) => suma + n.total_citas, 0);

    return responder(200, {
      ok: true,
      negocios,
      resumen: { total_negocios: negocios.length, total_citas: totalCitas, registros_24h: r.registros_24h }
    });
  } catch (err) {
    return responder(500, { ok: false, error: err.message });
  }
};