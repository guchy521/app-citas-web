import postgres from "postgres";
import crypto from "node:crypto";
import { validarMaster } from "./utils/master.mjs";

const sql = postgres(process.env.NETLIFY_DB_URL);

function generarSlug(nombre) {
    return nombre
        .toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
}

function hashearPin(pin) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(pin, salt, 64).toString("hex");
    return `${salt}:${hash}`;
}

const json = (cuerpo, status = 200) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

export default async (req) => {
    try {
        if (!(await validarMaster(req))) return json({ ok: false, error: "No autorizado." }, 401);
        if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);

        let datos;
        try { datos = await req.json(); } catch { return json({ ok: false, error: "Solicitud inválida." }, 400); }
        const { nombreNegocio, correo } = datos || {};
        const meses = Number(datos?.meses);
        const monto = Number(datos?.monto);
        if (!Number.isInteger(meses) || meses < 0 || meses > 36) return json({ ok: false, error: "Meses inválidos." }, 400);
        if (meses > 0 && (!Number.isFinite(monto) || monto < 0 || monto > 100000)) return json({ ok: false, error: "Monto inválido." }, 400);

        const nombreLimpio = String(nombreNegocio || "").trim();
        if (nombreLimpio.length < 2) return json({ ok: false, error: "Escribe el nombre del negocio." }, 400);
        if (nombreLimpio.length > 50) return json({ ok: false, error: "El nombre no puede pasar de 50 caracteres." }, 400);

        const correoLimpio = String(correo || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) return json({ ok: false, error: "Escribe un correo válido." }, 400);

        const [correoExistente] = await sql`SELECT id FROM negocios WHERE correo = ${correoLimpio}`;
        if (correoExistente) return json({ ok: false, error: "Ya existe un negocio con ese correo." }, 409);

        const slugBase = generarSlug(nombreLimpio) || "negocio";
        let slugFinal = slugBase;
        let intento = 1;
        while (true) {
            const [existe] = await sql`SELECT id FROM negocios WHERE slug = ${slugFinal}`;
            if (!existe) break;
            intento++;
            slugFinal = `${slugBase}-${intento}`;
        }

        const pinTemporal = String(crypto.randomInt(100000, 1000000));
        const pinHash = hashearPin(pinTemporal);

        const negocio = await sql.begin(async (tx) => {
            const [n] = await tx`
        INSERT INTO negocios (nombre, slug, correo, horario_apertura, horario_cierre, admin_pin_hash, debe_cambiar_pin, acceso_hasta)
        VALUES (${nombreLimpio}, ${slugFinal}, ${correoLimpio}, '09:00', '18:00', ${pinHash}, true,
                CASE WHEN ${meses} > 0 THEN now() + make_interval(months => ${meses}) ELSE NULL END)
        RETURNING id, slug, acceso_hasta
      `;
            if (meses > 0) {
                await tx`
          INSERT INTO pagos (negocio_id, monto, meses, nota, acceso_hasta)
          VALUES (${n.id}, ${monto}, ${meses}, 'Pago inicial', ${n.acceso_hasta})
        `;
            }
            return n;
        });

        return json({ ok: true, slug: negocio.slug, nombre: nombreLimpio, pin_temporal: pinTemporal, acceso_hasta: negocio.acceso_hasta });
    } catch (err) {
        console.error("registrar-negocio:", err);
        return json({ ok: false, error: "No se pudo crear el negocio." }, 500);
    }
};