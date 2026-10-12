import crypto from "node:crypto";
import { sql } from "./utils/negocio.mjs";
import { validarMaster } from "./utils/master.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

function hashearPin(pin) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(pin, salt, 64).toString("hex")}`;
}

export default async (req) => {
  try {
    if (req.method !== "POST") return responder(405, { ok: false, error: "Método no permitido" });
    if (!validarMaster(req)) return responder(401, { ok: false, error: "No autorizado" });

    const { accion, negocio_id } = await req.json();
    const id = Number(negocio_id);
    if (!Number.isInteger(id)) return responder(400, { ok: false, error: "Negocio inválido" });

    let filas;
    let extra = {};

    if (accion === "desbloquear") {
      filas = await sql`UPDATE negocios SET intentos_pin_fallidos = 0, pin_bloqueado_hasta = NULL WHERE id = ${id} RETURNING nombre`;
    } else if (accion === "resetear-pin") {
      const pinTemporal = String(crypto.randomInt(100000, 1000000));
      filas = await sql`
        UPDATE negocios SET admin_pin_hash = ${hashearPin(pinTemporal)},
                            intentos_pin_fallidos = 0, pin_bloqueado_hasta = NULL,
                            debe_cambiar_pin = true
        WHERE id = ${id} RETURNING nombre
      `;
      extra = { pin_temporal: pinTemporal };
    } else if (accion === "suspender") {
      filas = await sql`UPDATE negocios SET suspendido = true WHERE id = ${id} RETURNING nombre`;
    } else if (accion === "reactivar") {
      filas = await sql`UPDATE negocios SET suspendido = false WHERE id = ${id} RETURNING nombre`;
    } else {
      return responder(400, { ok: false, error: "Acción desconocida" });
    }

    if (!filas.length) return responder(404, { ok: false, error: "Negocio no encontrado" });
    return responder(200, { ok: true, nombre: filas[0].nombre, ...extra });
  } catch (err) {
    return responder(500, { ok: false, error: err.message });
  }
};