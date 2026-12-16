import { sql } from "./utils/negocio.mjs";
import { verificarToken } from "./utils/auth.mjs";

const ok = () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
const recortar = (v, max) => String(v ?? "").trim().slice(0, max);

export default async (req) => {
  try {
    if (req.method !== "POST") return ok();
    const { origen, mensaje, detalle } = await req.json();
    const sesion = verificarToken(req);

    const [{ total }] = await sql`
      SELECT COUNT(*)::int AS total FROM errores_app WHERE creado_en > now() - interval '10 minutes'
    `;
    if (total >= 100) return ok();

    await sql`
      INSERT INTO errores_app (negocio_id, origen, mensaje, detalle)
      VALUES (${sesion ? sesion.negocio_id : null},
              ${recortar(origen, 60) || "desconocido"},
              ${recortar(mensaje, 300) || "(sin mensaje)"},
              ${recortar(detalle, 2000) || null})
    `;
    await sql`DELETE FROM errores_app WHERE creado_en < now() - interval '30 days'`;
    return ok();
  } catch {
    return ok();
  }
};