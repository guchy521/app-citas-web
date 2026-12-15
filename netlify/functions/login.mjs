import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { sql } from "./utils/negocio.mjs";

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

function verificarPin(pinIngresado, hashGuardado) {
  const [salt, hashOriginal] = hashGuardado.split(":");
  const hashIntentado = crypto.scryptSync(pinIngresado, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hashOriginal, "hex"), Buffer.from(hashIntentado, "hex"));
}

export default async (req) => {
  try {
    if (req.method !== "POST") return responder(405, { ok: false, error: "Método no permitido" });

    const { slug, pin } = await req.json();
    if (!slug || !pin) return responder(400, { ok: false, error: "Faltan datos" });

    const [negocio] = await sql`
      SELECT id, admin_pin_hash, intentos_pin_fallidos, suspendido, debe_cambiar_pin,
             acceso_hasta, (acceso_hasta IS NOT NULL AND acceso_hasta <= now()) AS vencido,
             EXTRACT(EPOCH FROM (acceso_hasta - now()))::int AS segundos_acceso,
             CEIL(EXTRACT(EPOCH FROM (pin_bloqueado_hasta - now())) / 60)::int AS minutos_restantes,
             (pin_bloqueado_hasta IS NOT NULL AND pin_bloqueado_hasta > now()) AS bloqueado
      FROM negocios WHERE slug = ${slug}
    `;

    if (!negocio || !negocio.admin_pin_hash) {
      return responder(404, { ok: false, error: "Negocio no encontrado o sin PIN configurado" });
    }

    if (negocio.suspendido) {
      return responder(403, { ok: false, error: "Esta cuenta está suspendida. Contáctanos para reactivarla." });
    }

    if (negocio.bloqueado) {
      return responder(429, {
        ok: false,
        error: `Demasiados intentos. Espera ${negocio.minutos_restantes} minuto(s) e inténtalo de nuevo.`
      });
    }

    if (!verificarPin(String(pin), negocio.admin_pin_hash)) {
      const [r] = await sql`
        UPDATE negocios SET
          intentos_pin_fallidos = CASE WHEN intentos_pin_fallidos + 1 >= ${MAX_INTENTOS} THEN 0 ELSE intentos_pin_fallidos + 1 END,
          pin_bloqueado_hasta = CASE WHEN intentos_pin_fallidos + 1 >= ${MAX_INTENTOS}
                                     THEN now() + make_interval(mins => ${MINUTOS_BLOQUEO})
                                     ELSE pin_bloqueado_hasta END
        WHERE id = ${negocio.id}
        RETURNING intentos_pin_fallidos
      `;
      if (r.intentos_pin_fallidos === 0) {
        return responder(429, {
          ok: false,
          error: `Demasiados intentos. Por seguridad, espera ${MINUTOS_BLOQUEO} minutos e inténtalo de nuevo.`
        });
      }
      const quedan = MAX_INTENTOS - r.intentos_pin_fallidos;
      return responder(401, { ok: false, error: `PIN incorrecto. Te quedan ${quedan} intento(s).` });
    }

    if (negocio.intentos_pin_fallidos > 0 || negocio.minutos_restantes !== null) {
      await sql`UPDATE negocios SET intentos_pin_fallidos = 0, pin_bloqueado_hasta = NULL WHERE id = ${negocio.id}`;
    }

    if (negocio.vencido) {
      return responder(403, { ok: false, error: "Tu acceso venció. Escríbenos para renovarlo." });
    }

    const SEIS_HORAS = 6 * 3600;
    const duracion = negocio.segundos_acceso === null
      ? SEIS_HORAS
      : Math.max(1, Math.min(SEIS_HORAS, negocio.segundos_acceso));
    const token = jwt.sign({ negocio_id: negocio.id }, process.env.JWT_SECRET, { expiresIn: duracion });
    return responder(200, { ok: true, token, debe_cambiar_pin: negocio.debe_cambiar_pin, acceso_hasta: negocio.acceso_hasta });
  } catch (err) {
    return responder(500, { ok: false, error: err.message });
  }
};