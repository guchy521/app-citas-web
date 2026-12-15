import { sql } from "./utils/negocio.mjs";
import { verificarToken } from "./utils/auth.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
  try {
    if (!verificarToken(req)) return responder(401, { ok: false, error: "Sesión inválida o expirada." });
    const [filas, novedades] = await Promise.all([
      sql`SELECT clave, valor FROM config_global
          WHERE clave IN ('wa_base_confirmacion', 'wa_base_solicitud', 'wa_base_cancelacion', 'soporte_casos_activo')`,
      sql`SELECT id, titulo, texto, creado_en FROM novedades WHERE activa ORDER BY id DESC LIMIT 5`
    ]);
    const frases = {};
    let soporteCasos = false;
    filas.forEach(f => {
      if (f.clave === "soporte_casos_activo") soporteCasos = f.valor === "true";
      else frases[f.clave.replace("wa_base_", "")] = f.valor;
    });
    return responder(200, { ok: true, frases, novedades, soporte_casos: soporteCasos });
  } catch (err) {
    console.error("get-contenido-app:", err);
    return responder(500, { ok: false, error: "No se pudo cargar el contenido." });
  }
};