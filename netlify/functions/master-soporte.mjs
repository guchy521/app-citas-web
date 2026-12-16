import { sql } from "./utils/negocio.mjs";
import { validarMaster } from "./utils/master.mjs";

const responder = (status, cuerpo) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
const recortar = (v, max) => String(v ?? "").trim().slice(0, max);
const entero = (v, def = 0) => (Number.isInteger(Number(v)) ? Number(v) : def);

export default async (req) => {
  try {
    if (!validarMaster(req)) return responder(401, { ok: false, error: "No autorizado" });

    if (req.method === "GET") {
      const [casos, errores, faq, rapidas, config, novedades] = await Promise.all([
        sql`SELECT c.id, c.asunto, c.estado, c.cerrado_por, c.pendiente_master, c.creado_en, c.actualizado_en,
                   n.id AS negocio_id, n.nombre AS negocio, n.correo, n.whatsapp
            FROM casos_soporte c LEFT JOIN negocios n ON n.id = c.negocio_id
            ORDER BY (c.estado = 'cerrado'), c.pendiente_master DESC, c.actualizado_en DESC LIMIT 200`,
        sql`SELECT e.id, n.nombre AS negocio, e.origen, e.mensaje, e.detalle, e.creado_en
            FROM errores_app e LEFT JOIN negocios n ON n.id = e.negocio_id
            ORDER BY e.creado_en DESC LIMIT 100`,
        sql`SELECT id, pregunta, respuesta, orden, activa FROM faq ORDER BY orden, id`,
        sql`SELECT id, titulo, texto, orden FROM respuestas_rapidas ORDER BY orden, id`,
        sql`SELECT clave, valor FROM config_global`,
        sql`SELECT id, titulo, texto, activa, creado_en FROM novedades ORDER BY id DESC LIMIT 50`
      ]);

      const ids = casos.map(c => c.id);
      const msgs = ids.length
        ? await sql`SELECT caso_id, autor, texto, creado_en FROM mensajes_caso
                    WHERE caso_id IN ${sql(ids)} ORDER BY creado_en, id`
        : [];
      const porCaso = {};
      msgs.forEach(m => { (porCaso[m.caso_id] = porCaso[m.caso_id] || []).push(m); });

      return responder(200, {
        ok: true,
        casos: casos.map(c => ({ ...c, mensajes: porCaso[c.id] || [] })),
        errores, faq, rapidas, novedades,
        config: Object.fromEntries(config.map(c => [c.clave, c.valor]))
      });
    }

    if (req.method !== "POST") return responder(405, { ok: false, error: "Método no permitido" });
    let b;
    try { b = await req.json(); } catch { return responder(400, { ok: false, error: "Solicitud inválida" }); }
    b = b || {};
    const id = entero(b.id, 0);

    switch (b.accion) {
      case "caso-responder": {
        const texto = recortar(b.texto, 1000);
        if (id < 1 || texto.length < 1) return responder(400, { ok: false, error: "Escribe una respuesta" });
        // Atómico: solo responde si el caso sigue abierto
        const filas = await sql`
          WITH act AS (
            UPDATE casos_soporte SET pendiente_master = false, pendiente_negocio = true, actualizado_en = now()
            WHERE id = ${id} AND estado = 'abierto' RETURNING id
          )
          INSERT INTO mensajes_caso (caso_id, autor, texto)
          SELECT id, 'master', ${texto} FROM act
          RETURNING caso_id`;
        if (!filas.length) return responder(409, { ok: false, error: "El caso está cerrado. Recarga la lista." });
        break;
      }
      case "caso-cerrar":
        if (id < 1) return responder(400, { ok: false, error: "Caso inválido" });
        await sql`UPDATE casos_soporte SET estado = 'cerrado', cerrado_por = 'master',
                         pendiente_master = false, actualizado_en = now() WHERE id = ${id}`;
        break;
      case "caso-reabrir":
        if (id < 1) return responder(400, { ok: false, error: "Caso inválido" });
        try {
          await sql`UPDATE casos_soporte SET estado = 'abierto', cerrado_por = NULL, actualizado_en = now() WHERE id = ${id}`;
        } catch (e) {
          if (e.code === "23505") {
            return responder(409, { ok: false, error: "Ese negocio ya tiene otro caso abierto. Ciérralo primero." });
          }
          throw e;
        }
        break;
      case "faq-guardar": {
        const p = recortar(b.pregunta, 200), r = recortar(b.respuesta, 1500);
        const orden = entero(b.orden, 0);
        if (!p || !r) return responder(400, { ok: false, error: "Pregunta y respuesta son obligatorias" });
        if (id > 0) {
          await sql`UPDATE faq SET pregunta = ${p}, respuesta = ${r}, orden = ${orden}, activa = ${!!b.activa} WHERE id = ${id}`;
        } else {
          await sql`INSERT INTO faq (pregunta, respuesta, orden, activa) VALUES (${p}, ${r}, ${orden}, ${!!b.activa})`;
        }
        break;
      }
      case "faq-borrar":
        if (id < 1) return responder(400, { ok: false, error: "Elemento inválido" });
        await sql`DELETE FROM faq WHERE id = ${id}`;
        break;
      case "rapida-guardar": {
        const t = recortar(b.titulo, 60), x = recortar(b.texto, 1000);
        const orden = entero(b.orden, 0);
        if (!t || !x) return responder(400, { ok: false, error: "Título y texto son obligatorios" });
        if (id > 0) {
          await sql`UPDATE respuestas_rapidas SET titulo = ${t}, texto = ${x}, orden = ${orden} WHERE id = ${id}`;
        } else {
          await sql`INSERT INTO respuestas_rapidas (titulo, texto, orden) VALUES (${t}, ${x}, ${orden})`;
        }
        break;
      }
      case "rapida-borrar":
        if (id < 1) return responder(400, { ok: false, error: "Elemento inválido" });
        await sql`DELETE FROM respuestas_rapidas WHERE id = ${id}`;
        break;
      case "config-guardar": {
        const wa = String(b.whatsapp || "").replace(/\D/g, "").slice(0, 20);
        const horario = recortar(b.horario, 120);
        if (wa.length < 8) return responder(400, { ok: false, error: "El número debe tener código de país y solo dígitos" });
                const casos = b.casos === true ? "true" : "false";
        await sql`INSERT INTO config_global (clave, valor) VALUES ('soporte_casos_activo', ${casos})
                  ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`;
        await sql`INSERT INTO config_global (clave, valor) VALUES ('soporte_whatsapp', ${wa})
                  ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`;
        await sql`INSERT INTO config_global (clave, valor) VALUES ('soporte_horario', ${horario})
                  ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`;
        break;
      }
      case "errores-limpiar":
        await sql`DELETE FROM errores_app`;
        break;
      case "frases-guardar": {
        const frases = {
          confirmacion: recortar(b.confirmacion, 400),
          solicitud: recortar(b.solicitud, 400),
          cancelacion: recortar(b.cancelacion, 400)
        };
        for (const [k, v] of Object.entries(frases)) {
          if (v.length < 10) return responder(400, { ok: false, error: `El mensaje de "${k}" es demasiado corto.` });
        }
        await Promise.all(Object.entries(frases).map(([k, v]) =>
          sql`INSERT INTO config_global (clave, valor) VALUES (${"wa_base_" + k}, ${v})
              ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`));
        break;
      }
      case "novedad-guardar": {
        const t = recortar(b.titulo, 80), x = recortar(b.texto, 600);
        if (!t || !x) return responder(400, { ok: false, error: "Título y texto son obligatorios" });
        const activa = b.activa !== false;
        if (id > 0) {
          await sql`UPDATE novedades SET titulo = ${t}, texto = ${x}, activa = ${activa} WHERE id = ${id}`;
        } else {
          await sql`INSERT INTO novedades (titulo, texto, activa) VALUES (${t}, ${x}, ${activa})`;
        }
        break;
      }
      case "novedad-borrar":
        if (id < 1) return responder(400, { ok: false, error: "Elemento inválido" });
        await sql`DELETE FROM novedades WHERE id = ${id}`;
        break;
      default:
        return responder(400, { ok: false, error: "Acción desconocida" });
    }
    return responder(200, { ok: true });
  } catch (err) {
    console.error("master-soporte:", err);
    return responder(500, { ok: false, error: "Error del servidor. Revisa el log." });
  }
};