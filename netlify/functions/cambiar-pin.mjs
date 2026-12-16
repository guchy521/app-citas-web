import postgres from "postgres";
import crypto from "node:crypto";
import { verificarToken } from "./utils/auth.mjs";

const sql = postgres(process.env.NETLIFY_DB_URL);

function verificarPin(pinIngresado, hashGuardado) {
  const [salt, hashOriginal] = hashGuardado.split(":");
  const hashIntentado = crypto.scryptSync(pinIngresado, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hashOriginal, "hex"), Buffer.from(hashIntentado, "hex"));
}

function hashearPin(pin) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export default async (req) => {
  const sesion = verificarToken(req);
  if (!sesion) {
    return new Response(JSON.stringify({ exito: false, mensaje: "Sesión inválida o expirada." }), { status: 401, headers: { "Content-Type": "application/json" } });
  }

  try {
    const { pinActual, pinNuevo } = await req.json();

    if (!pinActual || !pinNuevo) {
      return new Response(JSON.stringify({ exito: false, mensaje: "Completa ambos campos." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }    

    if (!/^\d{4,6}$/.test(String(pinNuevo))) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El nuevo PIN debe tener de 4 a 6 números." }), { status: 400, headers: { "Content-Type": "application/json" } });
    }

    const [negocio] = await sql`SELECT admin_pin_hash FROM negocios WHERE id = ${sesion.negocio_id}`;
    if (!negocio || !verificarPin(String(pinActual), negocio.admin_pin_hash)) {
      return new Response(JSON.stringify({ exito: false, mensaje: "El PIN actual es incorrecto." }), { status: 401, headers: { "Content-Type": "application/json" } });
    }

    const nuevoHash = hashearPin(String(pinNuevo));
    await sql`UPDATE negocios SET admin_pin_hash = ${nuevoHash}, debe_cambiar_pin = false WHERE id = ${sesion.negocio_id}`;

    return new Response(JSON.stringify({ exito: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ exito: false, mensaje: err.message }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
};