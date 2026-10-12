import postgres from "postgres";
import crypto from "node:crypto";

const sql = postgres(process.env.NETLIFY_DB_URL);

function generarSlug(nombre) {
    return nombre
        .toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // quita acentos
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
}

function hashearPin(pin) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(pin, salt, 64).toString("hex");
    return `${salt}:${hash}`;
}

export default async (req, context) => {
    try {
        if (req.method !== "POST") {
            return new Response(JSON.stringify({ exito: false, mensaje: "Método no permitido" }), { status: 405, headers: { "Content-Type": "application/json" } });
        }

        const { nombreNegocio, correo, pin, horarioApertura, horarioCierre } = await req.json();

        if (!nombreNegocio || String(nombreNegocio).trim().length < 2) {
            return new Response(JSON.stringify({ exito: false, mensaje: "Ingresa el nombre del negocio." }), { status: 400, headers: { "Content-Type": "application/json" } });
        }
        if (nombreNegocio.length > 50) {
            return new Response(JSON.stringify({ exito: false, mensaje: "El nombre del negocio no puede tener más de 50 caracteres." }), { status: 400, headers: { "Content-Type": "application/json" } });
        }
        const regexCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!correo || !regexCorreo.test(String(correo).trim())) {
            return new Response(JSON.stringify({ exito: false, mensaje: "Ingresa un correo válido." }), { status: 400, headers: { "Content-Type": "application/json" } });
        }
        const correoLimpio = String(correo).trim().toLowerCase();
        const [correoExistente] = await sql`SELECT id FROM negocios WHERE correo = ${correoLimpio}`;
        if (correoExistente) {
            return new Response(JSON.stringify({ exito: false, mensaje: "Ya existe una cuenta registrada con ese correo." }), { status: 409, headers: { "Content-Type": "application/json" } });
        }

        if (!/^\d{4,6}$/.test(String(pin || ''))) {
            return new Response(JSON.stringify({ exito: false, mensaje: "El PIN debe tener de 4 a 6 números." }), { status: 400, headers: { "Content-Type": "application/json" } });
        }

        if (!horarioApertura || !horarioCierre) {
            return new Response(JSON.stringify({ exito: false, mensaje: "Selecciona el horario de apertura y cierre." }), { status: 400, headers: { "Content-Type": "application/json" } });
        }
        const regexHora = /^([01]\d|2[0-3]):[0-5]\d$/;
        if (!regexHora.test(horarioApertura) || !regexHora.test(horarioCierre)) {
            return new Response(JSON.stringify({ exito: false, mensaje: "El horario debe tener formato HH:MM (24 horas)." }), { status: 400, headers: { "Content-Type": "application/json" } });
        }
        if (horarioApertura >= horarioCierre) {
            return new Response(JSON.stringify({ exito: false, mensaje: "El horario de cierre debe ser posterior al de apertura." }), { status: 400, headers: { "Content-Type": "application/json" } });
        }

        const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || "";
        const esLocal = ["127.0.0.1", "::1", ""].includes(ip) && !process.env.FORZAR_LIMITE_IP;
        let ipHash = null;

        if (!esLocal) {
            ipHash = crypto.createHmac("sha256", process.env.JWT_SECRET).update(ip).digest("hex");
            const [{ total }] = await sql`
    SELECT COUNT(*)::int AS total FROM registros_ip
    WHERE ip_hash = ${ipHash} AND creado_en > now() - interval '24 hours'
  `;
            if (total >= 3) {
                return new Response(JSON.stringify({
                    ok: false,
                    error: "Se alcanzó el límite de registros desde esta conexión por hoy. Inténtalo mañana o contáctanos."
                }), { status: 429, headers: { "Content-Type": "application/json" } });
            }
        }

        const nombreLimpio = String(nombreNegocio).trim();
        let slugBase = generarSlug(nombreLimpio);
        if (!slugBase) slugBase = "negocio";

        // Si el slug ya existe, le agregamos un número al final hasta encontrar uno libre.
        let slugFinal = slugBase;
        let intento = 1;
        while (true) {
            const [existe] = await sql`SELECT id FROM negocios WHERE slug = ${slugFinal}`;
            if (!existe) break;
            intento++;
            slugFinal = `${slugBase}-${intento}`;
        }

        const pinHash = hashearPin(String(pin));

        const [negocio] = await sql`
  INSERT INTO negocios (nombre, slug, correo, horario_apertura, horario_cierre, admin_pin_hash)
  VALUES (${nombreLimpio}, ${slugFinal}, ${correoLimpio}, ${horarioApertura}, ${horarioCierre}, ${pinHash})
  RETURNING id, slug
`;

        if (ipHash) {
            await sql`INSERT INTO registros_ip (ip_hash) VALUES (${ipHash})`;
            await sql`DELETE FROM registros_ip WHERE creado_en < now() - interval '7 days'`;
        }

        return new Response(JSON.stringify({ exito: true, slug: negocio.slug }), {
            status: 200,
            headers: { "Content-Type": "application/json" }
        });
    } catch (err) {
        return new Response(JSON.stringify({ exito: false, mensaje: err.message }), { status: 500, headers: { "Content-Type": "application/json" } });
    }
};