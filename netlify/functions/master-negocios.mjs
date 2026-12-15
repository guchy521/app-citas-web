import { sql } from "./utils/negocio.mjs";
import { validarMaster } from "./utils/master.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  try {
    if (!validarMaster(req)) return responder(401, { ok: false, error: "No autorizado" });

    const negocios = await sql`
      SELECT n.id, n.nombre, n.correo, n.slug, n.suspendido, n.debe_cambiar_pin, n.creado_en,
             n.acceso_hasta,
             (n.acceso_hasta IS NOT NULL AND n.acceso_hasta <= now()) AS vencido,
             CEIL(EXTRACT(EPOCH FROM (n.acceso_hasta - now())) / 86400)::int AS dias_restantes,
             (SELECT json_build_object('monto', p.monto, 'meses', p.meses, 'creado_en', p.creado_en)
                FROM pagos p WHERE p.negocio_id = n.id
                ORDER BY p.creado_en DESC, p.id DESC LIMIT 1) AS ultimo_pago,
             (n.pin_bloqueado_hasta IS NOT NULL AND n.pin_bloqueado_hasta > now()) AS pin_bloqueado,
             (SELECT COUNT(*)::int FROM citas c WHERE c.negocio_id = n.id) AS total_citas
      FROM negocios n
      ORDER BY n.creado_en DESC, n.id DESC
    `;

    const [cfg] = await sql`SELECT valor FROM config_global WHERE clave = 'precio_mensual'`;

    const totalCitas = negocios.reduce((suma, n) => suma + n.total_citas, 0);

    return responder(200, {
      ok: true,
      negocios,
      resumen: {
        total_negocios: negocios.length,
        total_citas: totalCitas,
        vencidos: negocios.filter(n => n.vencido).length,
        precio_mensual: Number(cfg?.valor) || 20
      }
    });
  } catch (err) {
    return responder(500, { ok: false, error: err.message });
  }
};