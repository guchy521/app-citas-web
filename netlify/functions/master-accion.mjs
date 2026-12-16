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

    const cuerpo = await req.json();
    const { accion, negocio_id } = cuerpo;
    
    if (accion === "precio-mensual") {
      const precio = Number(cuerpo.precio);
      if (!Number.isFinite(precio) || precio <= 0 || precio > 100000) return responder(400, { ok: false, error: "Precio inválido." });
      await sql`
        INSERT INTO config_global (clave, valor) VALUES ('precio_mensual', ${String(precio)})
        ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor
      `;
      return responder(200, { ok: true, precio });
    }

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
        } else if (accion === "registrar-pago") {
      const meses = Number(cuerpo.meses);
      const monto = Number(cuerpo.monto);
      const nota = String(cuerpo.nota || "").trim().slice(0, 200);
      if (!Number.isInteger(meses) || meses < 1 || meses > 36) return responder(400, { ok: false, error: "Los meses deben ser de 1 a 36." });
      if (!Number.isFinite(monto) || monto < 0 || monto > 100000) return responder(400, { ok: false, error: "Monto inválido." });
      filas = await sql.begin(async (tx) => {
        const r = await tx`
          UPDATE negocios
          SET acceso_hasta = GREATEST(now(), COALESCE(acceso_hasta, now())) + make_interval(months => ${meses})
          WHERE id = ${id}
          RETURNING nombre, acceso_hasta
        `;
        if (r.length) {
          await tx`
            INSERT INTO pagos (negocio_id, monto, meses, nota, acceso_hasta)
            VALUES (${id}, ${monto}, ${meses}, ${nota || null}, ${r[0].acceso_hasta})
          `;
        }
        return r;
      });
      if (filas.length) extra = { acceso_hasta: filas[0].acceso_hasta };
    } else if (accion === "sin-limite") {
      filas = await sql`UPDATE negocios SET acceso_hasta = NULL WHERE id = ${id} RETURNING nombre`;
    } else {
      return responder(400, { ok: false, error: "Acción desconocida" });
    }

    if (!filas.length) return responder(404, { ok: false, error: "Negocio no encontrado" });
    return responder(200, { ok: true, nombre: filas[0].nombre, ...extra });
  } catch (err) {
    return responder(500, { ok: false, error: err.message });
  }
};