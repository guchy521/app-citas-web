import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { sql } from "./utils/negocio.mjs";

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 30;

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
    if (!process.env.MASTER_PIN_HASH || !process.env.MASTER_JWT_SECRET) {
      return responder(500, { ok: false, error: "Panel maestro sin configurar" });
    }

    const { pin } = await req.json();
    if (!pin) return responder(400, { ok: false, error: "Falta el PIN" });

    const [seg] = await sql`
      SELECT CEIL(EXTRACT(EPOCH FROM (bloqueado_hasta - now())) / 60)::int AS minutos,
             (bloqueado_hasta IS NOT NULL AND bloqueado_hasta > now()) AS bloqueado
      FROM master_seguridad WHERE id = 1
    `;
    if (seg?.bloqueado) {
      return responder(429, { ok: false, error: `Bloqueado. Espera ${seg.minutos} minuto(s).` });
    }

    if (!verificarPin(String(pin), process.env.MASTER_PIN_HASH)) {
      await sql`
        UPDATE master_seguridad SET
          intentos_fallidos = CASE WHEN intentos_fallidos + 1 >= ${MAX_INTENTOS} THEN 0 ELSE intentos_fallidos + 1 END,
          bloqueado_hasta = CASE WHEN intentos_fallidos + 1 >= ${MAX_INTENTOS}
                                 THEN now() + make_interval(mins => ${MINUTOS_BLOQUEO})
                                 ELSE bloqueado_hasta END
        WHERE id = 1
      `;
      return responder(401, { ok: false, error: "PIN incorrecto" });
    }

    await sql`UPDATE master_seguridad SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = 1`;
    const token = jwt.sign({ rol: "master" }, process.env.MASTER_JWT_SECRET, { expiresIn: "2h" });
    return responder(200, { ok: true, token });
  } catch (err) {
    return responder(500, { ok: false, error: err.message });
  }
};