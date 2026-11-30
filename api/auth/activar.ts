import type { VercelRequest, VercelResponse } from "@vercel/node";
import bcrypt from "bcryptjs";
import { db, parseJsonArray, parseJsonObject, parseBool } from "../_shared/turso.js";
import { manejarApi, cuerpoJson } from "../_shared/http.js";
import { ErrorAuth, firmarSesion, setCookieSesion } from "../_shared/session.js";
import { nuevoId } from "../_shared/ids.js";
import { codigoValido } from "../_shared/codigos.js";
import { verificarBloqueoLogin, registrarIntentoFallido, limpiarIntentos } from "../_shared/rateLimit.js";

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
    creadoEn: String(f.creado_en),
  };
}

/**
 * Crea la contraseña por primera vez — cubre dos casos:
 * 1. Invitacion nueva (nunca hubo cuenta): crea la fila en `usuarios` con los datos de la
 *    invitacion (nombre/rol/gestorRequisiciones).
 * 2. Cuenta real que vino de la migracion de Firebase Auth (ya tenia fila en `usuarios`, sin
 *    password_hash): solo le pone el hash, sin tocar su rol/historial.
 * En ambos casos deja la sesion iniciada (misma cookie que /api/auth/login).
 *
 * Exige el codigo de activacion que el admin vio al invitar / reiniciar (api/_shared/codigos.ts).
 * Sin el, cualquiera que supiera el correo podia crear la contraseña antes que el dueño.
 * Mismo freno de intentos que login (clave separada para no mezclar contadores).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  await manejarApi(req, res, async () => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Metodo no soportado." });
      return;
    }
    const body = cuerpoJson<{ correo: string; password: string; codigo?: string }>(req);
    const correo = (body.correo ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const codigo = body.codigo ?? "";
    if (!correo) throw new ErrorAuth(400, "Falta el correo.");
    if (password.length < 8) throw new ErrorAuth(400, "La contraseña debe tener al menos 8 caracteres.");
    if (!codigo.trim()) throw new ErrorAuth(400, "Falta el codigo de activacion. Pidelo a quien te invito.");

    const claveIntentos = `activar:${correo}`;
    await verificarBloqueoLogin(claveIntentos);
    const MENSAJE_CODIGO = "Codigo de activacion incorrecto o vencido. Pide uno nuevo a un administrador.";

    const existente = await db().execute({ sql: "SELECT * FROM usuarios WHERE correo = ?", args: [correo] });
    const filaExistente = existente.rows[0];

    if (filaExistente) {
      if (filaExistente.password_hash) {
        throw new ErrorAuth(409, "Esta cuenta ya tiene contraseña. Inicia sesion normal.");
      }
      if (!(await codigoValido(codigo, filaExistente.codigo_activacion_hash, filaExistente.codigo_activacion_expira))) {
        await registrarIntentoFallido(claveIntentos);
        throw new ErrorAuth(403, MENSAJE_CODIGO);
      }
      if (!parseBool(filaExistente.activo)) {
        throw new ErrorAuth(403, "Tu cuenta esta desactivada. Contacta a un administrador.");
      }
      const hash = await bcrypt.hash(password, 10);
      // Condicion `password_hash IS NULL` en el UPDATE: si dos pestañas activan a la vez, solo una gana.
      const upd = await db().execute({
        sql: "UPDATE usuarios SET password_hash = ?, codigo_activacion_hash = NULL, codigo_activacion_expira = NULL WHERE id = ? AND password_hash IS NULL",
        args: [hash, filaExistente.id],
      });
      if (upd.rowsAffected === 0) throw new ErrorAuth(409, "Esta cuenta ya tiene contraseña. Inicia sesion normal.");
      await limpiarIntentos(claveIntentos);
      const uid = String(filaExistente.id);
      setCookieSesion(res, await firmarSesion(uid, Number(filaExistente.sesion_version) || 0));
      const fila = await db().execute({ sql: "SELECT * FROM usuarios WHERE id = ?", args: [uid] });
      res.status(200).json(filaAUsuario(fila.rows[0] as Record<string, unknown>));
      return;
    }

    const inv = await db().execute({ sql: "SELECT * FROM invitaciones WHERE correo = ?", args: [correo] });
    const invitacion = inv.rows[0];
    if (!invitacion) {
      throw new ErrorAuth(403, "Este correo no tiene invitacion. Pide a un administrador que te agregue en Configuracion.");
    }
    if (!(await codigoValido(codigo, invitacion.codigo_hash, invitacion.codigo_expira))) {
      await registrarIntentoFallido(claveIntentos);
      throw new ErrorAuth(403, MENSAJE_CODIGO);
    }

    const hash = await bcrypt.hash(password, 10);
    const uid = nuevoId();
    const ahora = new Date().toISOString();
    // Batch = transaccion: la invitacion se consume en el mismo paso que se crea la cuenta, asi
    // no queda viva para "resucitar" la cuenta si luego se desactiva.
    // `usuarios.correo` no es UNIQUE: el INSERT condicional evita duplicar la cuenta si la misma
    // invitacion se activa dos veces al mismo tiempo (la transaccion de escritura las serializa).
    const [insert] = await db().batch(
      [
        {
          sql: `INSERT INTO usuarios (id, nombre, correo, rol, gestor_requisiciones, password_hash, activo, creado_en)
                SELECT ?, nombre, correo, rol, gestor_requisiciones, ?, 1, ? FROM invitaciones
                WHERE correo = ? AND NOT EXISTS (SELECT 1 FROM usuarios WHERE correo = ?)`,
          args: [uid, hash, ahora, correo, correo],
        },
        { sql: "DELETE FROM invitaciones WHERE correo = ?", args: [correo] },
      ],
      "write"
    );
    if (insert.rowsAffected === 0) throw new ErrorAuth(409, "Esta cuenta ya fue activada. Inicia sesion normal.");
    await limpiarIntentos(claveIntentos);
    setCookieSesion(res, await firmarSesion(uid, 0));
    const fila = await db().execute({ sql: "SELECT * FROM usuarios WHERE id = ?", args: [uid] });
    res.status(201).json(filaAUsuario(fila.rows[0] as Record<string, unknown>));
  });
}
