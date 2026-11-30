import type { VercelRequest, VercelResponse } from "@vercel/node";
import { SignJWT, jwtVerify } from "jose";
import { db } from "./turso.js";

export class ErrorAuth extends Error {
  constructor(
    readonly status: number,
    mensaje: string
  ) {
    super(mensaje);
  }
}

const COOKIE = "av_session";
const DURACION_SEGUNDOS = 30 * 24 * 60 * 60; // 30 dias — herramienta interna, prioriza comodidad.

function secreto(): Uint8Array {
  const valor = process.env.SESSION_SECRET;
  if (!valor) throw new ErrorAuth(500, "Falta la variable SESSION_SECRET en el servidor.");
  return new TextEncoder().encode(valor);
}

/** Firma una sesion nueva para este usuario (uid = id en la tabla `usuarios`). `version` =
 * `usuarios.sesion_version` al momento de firmar: desactivar o reiniciar la contraseña la
 * incrementa y todas las cookies firmadas antes dejan de valer (revocacion). */
export async function firmarSesion(uid: string, version = 0): Promise<string> {
  return new SignJWT({ uid, v: version })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${DURACION_SEGUNDOS}s`)
    .sign(secreto());
}

/** `Secure` solo fuera de `vercel dev` local (ahi la app corre en http plano y el navegador
 * descartaria una cookie `Secure` sin avisar — se quedaria "logueado" sin sesion real). */
function esProduccionOPreview(): boolean {
  return process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview";
}

export function setCookieSesion(res: VercelResponse, token: string): void {
  const partes = [
    `${COOKIE}=${token}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${DURACION_SEGUNDOS}`,
  ];
  if (esProduccionOPreview()) partes.push("Secure");
  res.setHeader("Set-Cookie", partes.join("; "));
}

export function borrarCookieSesion(res: VercelResponse): void {
  const partes = [`${COOKIE}=`, "HttpOnly", "Path=/", "SameSite=Lax", "Max-Age=0"];
  if (esProduccionOPreview()) partes.push("Secure");
  res.setHeader("Set-Cookie", partes.join("; "));
}

export interface SesionToken {
  uid: string;
  /** Tokens firmados antes de existir `sesion_version` no traen `v` — cuentan como 0. */
  version: number;
}

/** Solo valida firma/expiracion del JWT — NO consulta la base. Usar `requerirSesion` (o
 * `requerirUsuario` de authz.ts) en endpoints: esos ademas revisan cuenta activa y version. */
export async function leerTokenSesion(req: VercelRequest): Promise<SesionToken> {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new ErrorAuth(401, "Falta tu sesion de AV Control.");
  try {
    const { payload } = await jwtVerify(token, secreto());
    if (typeof payload.uid !== "string" || !payload.uid) throw new Error("payload invalido");
    return { uid: payload.uid, version: typeof payload.v === "number" ? payload.v : 0 };
  } catch {
    throw new ErrorAuth(401, "Tu sesion expiro o no es valida. Vuelve a iniciar sesion.");
  }
}

/** Mismo criterio en todos los endpoints: la cuenta existe, esta activa y la cookie no fue
 * revocada. 401 (no 403) para que el frontend lo trate como "sesion terminada" y mande a login. */
export function validarCuentaDeSesion(
  fila: Record<string, unknown> | undefined,
  sesion: SesionToken
): asserts fila is Record<string, unknown> {
  if (!fila) throw new ErrorAuth(401, "Tu cuenta ya no existe. Vuelve a iniciar sesion.");
  const activo = fila.activo === 1 || fila.activo === "1" || fila.activo === true;
  if (!activo) throw new ErrorAuth(401, "Tu cuenta esta desactivada. Contacta a un administrador.");
  if ((Number(fila.sesion_version) || 0) !== sesion.version) {
    throw new ErrorAuth(401, "Tu sesion fue cerrada por un administrador. Vuelve a iniciar sesion.");
  }
}

/** Verifica la cookie de sesion + que la cuenta siga activa y no revocada. Devuelve el `uid`. */
export async function requerirSesion(req: VercelRequest): Promise<string> {
  const sesion = await leerTokenSesion(req);
  const res = await db().execute({ sql: "SELECT activo, sesion_version FROM usuarios WHERE id = ?", args: [sesion.uid] });
  validarCuentaDeSesion(res.rows[0] as Record<string, unknown> | undefined, sesion);
  return sesion.uid;
}
