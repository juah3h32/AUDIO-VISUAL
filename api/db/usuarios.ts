import type { VercelRequest, VercelResponse } from "@vercel/node";
import type { InStatement, InValue } from "@libsql/client";
import { db, parseJsonArray, parseJsonObject, parseBool } from "../_shared/turso.js";
import { requerirUsuario, esSuperadmin, esLiderAudiovisual, puedeGestionarUsuarios, type UsuarioFila } from "../_shared/authz.js";
import { manejarApi, cuerpoJson } from "../_shared/http.js";
import { ErrorAuth } from "../_shared/session.js";
import { limpiarIntentos } from "../_shared/rateLimit.js";
import { generarCodigo } from "../_shared/codigos.js";

// El alta/activacion de cuenta (correo + password) vive en api/auth/*.ts — este archivo solo
// administra usuarios YA existentes e invitaciones, siempre con sesion activa.

const ROLES_VALIDOS = new Set([
  "superadmin",
  "lider_audiovisual",
  "colaborador_audiovisual",
  "solicitante",
  "aprobador_departamental",
  "community",
]);
/** Roles que solo un superadmin puede otorgar, reiniciar o desactivar. */
const ROLES_PROTEGIDOS = new Set(["superadmin", "lider_audiovisual"]);

function filaAUsuario(f: Record<string, unknown>) {
  return {
    id: String(f.id),
    nombre: String(f.nombre),
    correo: String(f.correo),
    rol: String(f.rol),
    puesto: f.puesto ? String(f.puesto) : undefined,
    especialidades: parseJsonArray(f.especialidades),
    avatarUrl: f.avatar_url ? String(f.avatar_url) : undefined,
    gestorRequisiciones: parseJsonObject(f.gestor_requisiciones),
    activo: parseBool(f.activo),
    desactivadoEn: f.desactivado_en ? String(f.desactivado_en) : undefined,
    creadoEn: String(f.creado_en),
  };
}

function filaAInvitacion(f: Record<string, unknown>) {
  return {
    correo: String(f.correo),
    nombre: String(f.nombre),
    rol: String(f.rol),
    gestorRequisiciones: parseJsonObject(f.gestor_requisiciones),
    creadoPorId: String(f.creado_por_id),
    creadoEn: String(f.creado_en),
    codigoExpira: f.codigo_expira ? String(f.codigo_expira) : undefined,
  };
}

/** Superadmin administra a cualquiera; lider solo a roles por debajo de el (nunca a otro lider ni
 * a un superadmin — antes podia invitar superadmins o reiniciarles la contraseña). */
function puedeAdministrarRol(editor: UsuarioFila, rolObjetivo: string): boolean {
  if (esSuperadmin(editor)) return true;
  if (esLiderAudiovisual(editor)) return !ROLES_PROTEGIDOS.has(rolObjetivo);
  return false;
}

async function cargarObjetivo(id: string): Promise<Record<string, unknown>> {
  const res = await db().execute({ sql: "SELECT * FROM usuarios WHERE id = ?", args: [id] });
  const fila = res.rows[0];
  if (!fila) throw new ErrorAuth(404, "Usuario no encontrado.");
  return fila as Record<string, unknown>;
}

/** Campos permitidos por quien edita, portado de la regla `usuarios.update` de las viejas
 * firestore.rules, mas candados: nadie se cambia su propio rol/activo/permiso de gestor (evita
 * autoescalarse o dejar el sistema sin superadmin), y el lider solo toca roles por debajo de el.
 * `activo` aqui solo sirve para REACTIVAR — desactivar va por DELETE (reasigna pendientes). */
function camposPermitidos(editor: UsuarioFila, objetivo: Record<string, unknown>): string[] {
  const esMismo = editor.id === String(objetivo.id);
  const rolObjetivo = String(objetivo.rol);
  if (esSuperadmin(editor)) {
    return esMismo
      ? ["nombre", "correo", "puesto", "especialidades", "avatarUrl", "gestorRequisiciones"]
      : ["nombre", "correo", "rol", "puesto", "especialidades", "avatarUrl", "gestorRequisiciones", "activo"];
  }
  if (esLiderAudiovisual(editor)) {
    if (esMismo) return ["especialidades", "puesto", "avatarUrl"];
    if (!puedeAdministrarRol(editor, rolObjetivo)) return ["especialidades", "puesto"];
    return ["gestorRequisiciones", "especialidades", "puesto", "activo"];
  }
  if (esMismo) return ["avatarUrl"];
  return [];
}

/** "Hoy" en Mexico (YYYY-MM-DD) — `toISOString()` da UTC y despues de las 18:00 ya es mañana. */
function hoyMexico(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
}

const ENTREGABLE_ABIERTO = "estado NOT IN ('aprobado', 'entregado')";
const PROYECTO_ABIERTO = "etapa_actual NOT IN ('entregado', 'cerrado')";
const GUION_ABIERTO = "estado <> 'aprobado'";
const REQUISICION_ABIERTA = "estado IN ('borrador', 'enviada', 'en_evaluacion', 'requiere_informacion')";

/** Trabajo ABIERTO a nombre de la persona. Lo cerrado (aprobado/entregado/salidas pasadas) se queda
 * con ella para no reescribir historial ni metricas de rendimiento. */
async function contarPendientes(id: string) {
  const hoy = hoyMexico();
  const r = await db().execute({
    sql: `SELECT
      (SELECT COUNT(*) FROM entregables WHERE responsable_id = ?1 AND ${ENTREGABLE_ABIERTO}) AS entregables,
      (SELECT COUNT(*) FROM proyectos WHERE ${PROYECTO_ABIERTO} AND (responsable_principal_id = ?1
         OR EXISTS (SELECT 1 FROM json_each(proyectos.colaboradores_ids) WHERE value = ?1))) AS proyectos,
      (SELECT COUNT(*) FROM guiones WHERE ${GUION_ABIERTO} AND (responsable_id = ?1 OR gestor_responsable_id = ?1)) AS guiones,
      (SELECT COUNT(*) FROM salidas WHERE fecha >= ?2 AND (responsable_produccion_id = ?1
         OR EXISTS (SELECT 1 FROM json_each(salidas.personal_asignado) WHERE value = ?1))) AS salidas,
      (SELECT COUNT(*) FROM equipo_av WHERE responsable_id = ?1) AS equipo,
      (SELECT COUNT(*) FROM requisiciones WHERE responsable_venta_id = ?1 AND ${REQUISICION_ABIERTA}) AS requisiciones`,
    args: [id, hoy],
  });
  const f = r.rows[0];
  const conteo = {
    entregables: Number(f.entregables) || 0,
    proyectos: Number(f.proyectos) || 0,
    guiones: Number(f.guiones) || 0,
    salidas: Number(f.salidas) || 0,
    equipo: Number(f.equipo) || 0,
    requisiciones: Number(f.requisiciones) || 0,
  };
  const total = Object.values(conteo).reduce((a, b) => a + b, 0);
  return { ...conteo, total };
}

/** Reemplaza `de` por `a` dentro de una columna TEXT con arreglo JSON, sin duplicar a `a` si ya estaba. */
function reemplazarEnArregloJson(tabla: string, columna: string, filtro: string, de: string, a: string, extraArgs: InValue[] = []): InStatement {
  return {
    sql: `UPDATE ${tabla} SET ${columna} = (
            SELECT json_group_array(v) FROM (
              SELECT DISTINCT CASE WHEN value = ?1 THEN ?2 ELSE value END AS v FROM json_each(${tabla}.${columna})
            )
          )
          WHERE ${filtro} AND EXISTS (SELECT 1 FROM json_each(${tabla}.${columna}) WHERE value = ?1)`,
    args: [de, a, ...extraArgs],
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await manejarApi(req, res, async () => {
    // --- Invitaciones ---
    if (req.query.sub === "invitaciones") {
      const usuario = await requerirUsuario(req);
      if (!puedeGestionarUsuarios(usuario)) throw new ErrorAuth(403, "No tienes permiso para gestionar invitaciones.");

      if (req.method === "GET") {
        const filas = await db().execute("SELECT * FROM invitaciones");
        res.status(200).json(filas.rows.map((f) => filaAInvitacion(f as Record<string, unknown>)));
        return;
      }
      if (req.method === "POST") {
        const body = cuerpoJson<{ correo?: string; nombre?: string; rol?: string; gestorRequisiciones?: unknown }>(req);
        const correo = (body.correo ?? "").trim().toLowerCase();
        const nombre = (body.nombre ?? "").trim();
        const rol = body.rol ?? "";
        if (!correo || !correo.includes("@")) throw new ErrorAuth(400, "Correo invalido.");
        if (nombre.length < 2) throw new ErrorAuth(400, "Falta el nombre.");
        if (!ROLES_VALIDOS.has(rol)) throw new ErrorAuth(400, "Rol invalido.");
        if (!puedeAdministrarRol(usuario, rol)) throw new ErrorAuth(403, "Solo un superadministrador puede invitar con ese rol.");
        const yaExiste = await db().execute({ sql: "SELECT activo FROM usuarios WHERE correo = ?", args: [correo] });
        if (yaExiste.rows[0]) {
          throw new ErrorAuth(
            409,
            parseBool(yaExiste.rows[0].activo)
              ? "Ese correo ya tiene cuenta. Si olvido su contraseña, usa \"Reiniciar contraseña\"."
              : "Ese correo tiene una cuenta desactivada. Reactivala desde la lista de usuarios."
          );
        }
        // Reinvitar el mismo correo (ON CONFLICT) genera codigo nuevo: sirve para "reenviar codigo".
        const { codigo, hash, expira } = await generarCodigo();
        const gestor = body.gestorRequisiciones ? JSON.stringify(body.gestorRequisiciones) : null;
        const ahora = new Date().toISOString();
        await db().execute({
          sql: `INSERT INTO invitaciones (correo, nombre, rol, gestor_requisiciones, creado_por_id, creado_en, codigo_hash, codigo_expira)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(correo) DO UPDATE SET nombre = excluded.nombre, rol = excluded.rol,
                  gestor_requisiciones = excluded.gestor_requisiciones, creado_por_id = excluded.creado_por_id,
                  codigo_hash = excluded.codigo_hash, codigo_expira = excluded.codigo_expira`,
          args: [correo, nombre, rol, gestor, usuario.id, ahora, hash, expira],
        });
        res.status(201).json({ ok: true, codigo, codigoExpira: expira });
        return;
      }
      if (req.method === "DELETE") {
        const correo = String(req.query.correo ?? "").trim().toLowerCase();
        if (!correo) throw new ErrorAuth(400, "Falta el correo.");
        const inv = await db().execute({ sql: "SELECT rol FROM invitaciones WHERE correo = ?", args: [correo] });
        if (inv.rows[0] && !puedeAdministrarRol(usuario, String(inv.rows[0].rol))) {
          throw new ErrorAuth(403, "Solo un superadministrador puede borrar esa invitacion.");
        }
        await db().execute({ sql: "DELETE FROM invitaciones WHERE correo = ?", args: [correo] });
        res.status(204).end();
        return;
      }
      res.status(405).json({ error: "Metodo no soportado." });
      return;
    }

    // --- Usuarios ---
    const usuario = await requerirUsuario(req);

    if (req.method === "GET" && req.query.action === "pendientes") {
      if (!puedeGestionarUsuarios(usuario)) throw new ErrorAuth(403, "No tienes permiso.");
      const id = String(req.query.id ?? "");
      if (!id) throw new ErrorAuth(400, "Falta el id del usuario.");
      await cargarObjetivo(id);
      res.status(200).json(await contarPendientes(id));
      return;
    }

    if (req.method === "GET") {
      const filas = await db().execute("SELECT * FROM usuarios");
      res.status(200).json(filas.rows.map((f) => filaAUsuario(f as Record<string, unknown>)));
      return;
    }

    if (req.method === "PATCH" && req.query.action === "reiniciar-password") {
      if (!puedeGestionarUsuarios(usuario)) throw new ErrorAuth(403, "No tienes permiso para reiniciar contraseñas.");
      const id = String(req.query.id ?? "");
      if (!id) throw new ErrorAuth(400, "Falta el id del usuario.");
      if (id === usuario.id) throw new ErrorAuth(400, "No puedes reiniciar tu propia contraseña desde aqui.");
      const objetivo = await cargarObjetivo(id);
      if (!puedeAdministrarRol(usuario, String(objetivo.rol))) {
        throw new ErrorAuth(403, "Solo un superadministrador puede reiniciar la contraseña de esta cuenta.");
      }
      // La cuenta queda "pendiente de activar" pero SOLO con el codigo que ve el admin — antes
      // cualquiera que supiera el correo podia ponerle contraseña primero. Tambien cierra todas
      // sus sesiones abiertas (sesion_version + 1).
      const { codigo, hash, expira } = await generarCodigo();
      await db().execute({
        sql: `UPDATE usuarios SET password_hash = NULL, codigo_activacion_hash = ?, codigo_activacion_expira = ?,
                sesion_version = sesion_version + 1 WHERE id = ?`,
        args: [hash, expira, id],
      });
      await limpiarIntentos(String(objetivo.correo));
      await limpiarIntentos(`activar:${String(objetivo.correo)}`);
      res.status(200).json({ ok: true, codigo, codigoExpira: expira });
      return;
    }

    if (req.method === "PATCH") {
      const id = String(req.query.id ?? "");
      if (!id) throw new ErrorAuth(400, "Falta el id del usuario.");
      const objetivo = await cargarObjetivo(id);
      const body = cuerpoJson<Record<string, unknown>>(req);
      const permitidos = camposPermitidos(usuario, objetivo);
      const enviados = Object.keys(body);
      const noPermitidos = enviados.filter((c) => !permitidos.includes(c));
      if (noPermitidos.length > 0) throw new ErrorAuth(403, `No tienes permiso para cambiar: ${noPermitidos.join(", ")}.`);
      if (enviados.length === 0) { res.status(200).json({ ok: true }); return; }

      if ("rol" in body) {
        const rol = String(body.rol ?? "");
        if (!ROLES_VALIDOS.has(rol)) throw new ErrorAuth(400, "Rol invalido.");
        if (objetivo.rol === "superadmin" && rol !== "superadmin") await exigirOtroSuperadmin(id);
      }
      if ("activo" in body && body.activo !== true) {
        throw new ErrorAuth(400, "Para desactivar usa \"Desactivar\": reasigna sus pendientes antes.");
      }

      const mapaColumnas: Record<string, string> = {
        nombre: "nombre", correo: "correo", rol: "rol", puesto: "puesto",
        especialidades: "especialidades", avatarUrl: "avatar_url",
        gestorRequisiciones: "gestor_requisiciones", activo: "activo",
      };
      const campos: string[] = [];
      const args: (string | number | null)[] = [];
      for (const campo of enviados) {
        campos.push(`${mapaColumnas[campo]} = ?`);
        const valor = body[campo];
        if (campo === "especialidades") args.push(JSON.stringify(valor ?? []));
        else if (campo === "gestorRequisiciones") args.push(valor ? JSON.stringify(valor) : null);
        else if (campo === "activo") args.push(1);
        else if (campo === "correo") args.push(String(valor ?? "").trim().toLowerCase());
        else args.push(valor == null ? null : String(valor));
      }
      if ("activo" in body) campos.push("desactivado_en = NULL");
      args.push(id);
      await db().execute({ sql: `UPDATE usuarios SET ${campos.join(", ")} WHERE id = ?`, args });
      res.status(200).json({ ok: true });
      return;
    }

    // DELETE = DESACTIVAR (no borra la fila): la persona ya no entra, sus sesiones abiertas se
    // cierran y su trabajo ABIERTO pasa a `reasignarA`. Historial, comentarios y metricas se
    // quedan a su nombre. Reversible con PATCH { activo: true }.
    if (req.method === "DELETE") {
      if (!puedeGestionarUsuarios(usuario)) throw new ErrorAuth(403, "No tienes permiso para desactivar usuarios.");
      const id = String(req.query.id ?? "");
      if (!id) throw new ErrorAuth(400, "Falta el id del usuario.");
      if (id === usuario.id) throw new ErrorAuth(400, "No puedes desactivar tu propia cuenta.");
      const objetivo = await cargarObjetivo(id);
      if (!puedeAdministrarRol(usuario, String(objetivo.rol))) {
        throw new ErrorAuth(403, "Solo un superadministrador puede desactivar esta cuenta.");
      }
      if (!parseBool(objetivo.activo)) { res.status(204).end(); return; }
      if (objetivo.rol === "superadmin") await exigirOtroSuperadmin(id);

      const reasignarA = String(req.query.reasignarA ?? "");
      const pendientes = await contarPendientes(id);
      if (pendientes.total > 0 && !reasignarA) {
        res.status(409).json({ error: "Tiene trabajo abierto. Elige a quien reasignarlo.", pendientes });
        return;
      }

      const hoy = hoyMexico();
      const ahora = new Date().toISOString();
      const pasos: InStatement[] = [];
      if (pendientes.total > 0) {
        if (reasignarA === id) throw new ErrorAuth(400, "No puedes reasignar a la misma persona.");
        const destino = await db().execute({ sql: "SELECT correo, activo FROM usuarios WHERE id = ?", args: [reasignarA] });
        if (!destino.rows[0] || !parseBool(destino.rows[0].activo)) {
          throw new ErrorAuth(400, "La persona a quien reasignas no existe o esta desactivada.");
        }
        const correoDestino = String(destino.rows[0].correo);
        pasos.push(
          { sql: `UPDATE entregables SET responsable_id = ? WHERE responsable_id = ? AND ${ENTREGABLE_ABIERTO}`, args: [reasignarA, id] },
          { sql: `UPDATE proyectos SET responsable_principal_id = ?, actualizado_en = ? WHERE responsable_principal_id = ? AND ${PROYECTO_ABIERTO}`, args: [reasignarA, ahora, id] },
          reemplazarEnArregloJson("proyectos", "colaboradores_ids", PROYECTO_ABIERTO, id, reasignarA),
          { sql: `UPDATE guiones SET responsable_id = ? WHERE responsable_id = ? AND ${GUION_ABIERTO}`, args: [reasignarA, id] },
          { sql: `UPDATE guiones SET gestor_responsable_id = ? WHERE gestor_responsable_id = ? AND ${GUION_ABIERTO}`, args: [reasignarA, id] },
          { sql: "UPDATE salidas SET responsable_produccion_id = ? WHERE responsable_produccion_id = ? AND fecha >= ?", args: [reasignarA, id, hoy] },
          reemplazarEnArregloJson("salidas", "personal_asignado", "fecha >= ?3", id, reasignarA, [hoy]),
          { sql: "UPDATE equipo_av SET responsable_id = ? WHERE responsable_id = ?", args: [reasignarA, id] },
          {
            sql: `UPDATE requisiciones SET responsable_venta_id = ?, responsable_venta_correo = ?, actualizado_en = ?
                  WHERE responsable_venta_id = ? AND ${REQUISICION_ABIERTA}`,
            args: [reasignarA, correoDestino, ahora, id],
          }
        );
      }
      pasos.push(
        {
          sql: "UPDATE usuarios SET activo = 0, desactivado_en = ?, sesion_version = sesion_version + 1 WHERE id = ?",
          args: [ahora, id],
        },
        // Sin invitacion viva no puede "reactivarse" solo; sin notificaciones no se acumulan.
        { sql: "DELETE FROM invitaciones WHERE correo = ?", args: [String(objetivo.correo)] },
        { sql: "DELETE FROM notificaciones WHERE para_usuario_id = ?", args: [id] }
      );
      // Batch "write" = una sola transaccion: o se reasigna todo y se desactiva, o nada.
      await db().batch(pasos, "write");
      res.status(200).json({ ok: true, reasignados: pendientes });
      return;
    }

    res.status(405).json({ error: "Metodo no soportado." });
  });
}

async function exigirOtroSuperadmin(excluirId: string): Promise<void> {
  const r = await db().execute({
    sql: "SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'superadmin' AND activo = 1 AND id <> ?",
    args: [excluirId],
  });
  if ((Number(r.rows[0]?.n) || 0) === 0) {
    throw new ErrorAuth(400, "Es el ultimo superadministrador activo. Nombra otro antes.");
  }
}
