import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleAuth } from "google-auth-library";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ErrorAuth, requerirSesion } from "./_shared/session.js";

/**
 * Sirve el video de Drive desde el propio dominio, con la cuenta de servicio de Google
 * (no con el token OAuth del usuario logueado). Asi no importa quien este conectado ni
 * si su sesion de Drive se vencio (pasaba cada ~1h con el reproductor anterior) — mientras
 * la carpeta de Drive este compartida con la cuenta de servicio, el video siempre carga.
 *
 * Reenvia el header `Range` que manda el <video> al buscar/saltar de posicion, y responde
 * 206 con `Content-Range` — sin esto el navegador no puede saltar a la mitad del video.
 *
 * SEGURIDAD: como la cuenta de servicio es fija, este endpoint le daria el video a CUALQUIERA
 * que adivine un fileId de Drive si no se pidiera sesion. Por eso cada peticion tiene que traer
 * la cookie de sesion de AV Control (`requerirSesion`) — el navegador la manda sola en
 * cualquier <video src>/<img src>/<a href> al mismo origen, no hace falta pegarla a la URL.
 */

let tokenCacheado: { token: string; vence: number } | null = null;

async function obtenerTokenServicio(): Promise<string> {
  if (tokenCacheado && tokenCacheado.vence > Date.now() + 60_000) return tokenCacheado.token;

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const clavePrivada = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
  if (!email || !clavePrivada) {
    throw new Error("Faltan las variables GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.");
  }

  const auth = new GoogleAuth({
    credentials: { client_email: email, private_key: clavePrivada },
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });
  const cliente = await auth.getClient();
  const { token } = await cliente.getAccessToken();
  if (!token) throw new Error("Google no entrego token para la cuenta de servicio.");

  tokenCacheado = { token, vence: Date.now() + 55 * 60 * 1000 };
  return token;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Primero la sesion: sin usuario valido no se gasta ni un token de la cuenta de servicio ni
  // se revela si un fileId existe o no.
  try {
    await requerirSesion(req);
  } catch (err) {
    const e = err as ErrorAuth;
    res.status(e.status ?? 401).json({ error: e.message });
    return;
  }

  const fileId = typeof req.query.id === "string" ? req.query.id : null;
  if (!fileId) {
    res.status(400).json({ error: "Falta el parametro id." });
    return;
  }

  let token: string;
  try {
    token = await obtenerTokenServicio();
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
    return;
  }

  // Tope por tramo para la REPRODUCCION (no para "Descargar"): sin esto, un <video> que pide
  // "el resto del archivo" (Range abierto) obligaba a esta funcion a transmitir sin parar hasta
  // el final del video. 32MB + 60s de tiempo maximo (ver vercel.json, antes el default dejaba
  // esta funcion corta de tiempo bajo cualquier conexion lenta): con ese colchon, un tramo asi
  // siempre termina comodo, y como ahora caben tramos mas grandes, el navegador pide el
  // siguiente con MENOS frecuencia — menos "cortes" perceptibles entre pedazos al reproducir.
  const TRAMO_MAX = 32 * 1024 * 1024;
  const esDescarga = Boolean(req.query.download);
  const rangeCliente = req.headers.range;
  const headersDrive: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (esDescarga) {
    // Descarga por tramos (ver src/lib/descargarArchivo.ts): el navegador pide pedazos de 16MB
    // y los junta. Antes se mandaba el archivo COMPLETO en una sola respuesta y un video grande
    // pasaba los 60s de la funcion -> descarga cortada/archivo roto. Se respeta el rango pedido
    // con el mismo tope que la reproduccion, por si alguien pide un rango abierto.
    if (typeof rangeCliente === "string") {
      const m = /bytes=(\d+)-(\d+)?/.exec(rangeCliente);
      if (m) {
        const inicio = Number(m[1]);
        const fin = m[2] ? Math.min(Number(m[2]), inicio + TRAMO_MAX - 1) : inicio + TRAMO_MAX - 1;
        headersDrive.Range = `bytes=${inicio}-${fin}`;
      }
    }
  } else {
    let inicio = 0;
    let finPedido: number | null = null;
    if (typeof rangeCliente === "string") {
      const m = /bytes=(\d+)-(\d+)?/.exec(rangeCliente);
      if (m) {
        inicio = Number(m[1]);
        if (m[2]) finPedido = Number(m[2]);
      }
    }
    const fin = finPedido !== null ? Math.min(finPedido, inicio + TRAMO_MAX - 1) : inicio + TRAMO_MAX - 1;
    headersDrive.Range = `bytes=${inicio}-${fin}`;
  }

  let driveRes: Response;
  try {
    driveRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`, {
      headers: headersDrive,
    });
  } catch {
    res.status(502).json({ error: "No se pudo contactar a Google Drive." });
    return;
  }

  if (!driveRes.ok) {
    res.status(driveRes.status).json({ error: motivoError(driveRes.status) });
    return;
  }

  res.status(driveRes.status);
  for (const nombre of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const valor = driveRes.headers.get(nombre);
    if (valor) res.setHeader(nombre, valor);
  }
  // Se fuerza aunque Drive no lo mande: el navegador necesita saber que puede seguir pidiendo
  // tramos (Range) para no tratar esto como un archivo de una sola pieza.
  if (!esDescarga) res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "private, max-age=3600");

  // Boton "Descargar" de la community (RevisarEntregableDialog.tsx) — con esto el navegador
  // guarda el archivo en vez de intentar reproducirlo inline, sin salir de la app ni pasar por Drive.
  // Nombre solo en el primer tramo (o descarga directa sin Range) — evita una llamada extra a
  // Drive por cada pedazo de 16MB.
  const esPrimerTramo = typeof rangeCliente !== "string" || /^bytes=0-/.test(rangeCliente);
  if (esDescarga && esPrimerTramo) {
    const nombreArchivo = await nombreConExtension(fileId, token, req.query.nombre, driveRes.headers.get("content-type"));
    // Bugs anteriores: (1) sin extension -> se guardaba "Video cap 1" sin .mp4 y no abria;
    // (2) caracteres fuera de latin1 (—, emojis, comillas tipograficas) en el header hacian
    // que Node tronara (ERR_INVALID_CHAR) -> error 500. Ahora: ASCII de respaldo + UTF-8 (RFC 5987).
    const ascii = nombreArchivo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
    res.setHeader("Content-Disposition", `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombreArchivo)}`);
    res.setHeader("X-Archivo-Nombre", encodeURIComponent(nombreArchivo));
  }

  // HEAD es solo para diagnostico (ver `diagnosticarProxyDrive` en DriveVideoPlayer.tsx) — no
  // tiene sentido bajar el archivo completo nada mas para confirmar que si hay acceso.
  if (req.method === "HEAD" || !driveRes.body) {
    res.end();
    return;
  }
  // Antes: loop manual leyendo de a un pedazo (`reader.read()`) y escribiendolo con `res.write()`
  // esperando "drain" a mano. Eso funciona, pero cada vuelta del loop paga el costo de dos
  // promesas (leer + quizas esperar drain) en el event loop de Node — con un stream que entrega
  // muchos pedazos chiquitos (asi llegan los streams HTTP por abajo), eso suma overhead de JS que
  // le resta a la velocidad real de entrega. `pipeline()` es la plomeria nativa de Node para esto:
  // conecta los dos streams a nivel mas bajo, maneja el backpressure el solo (sin pasar cada
  // pedazo por nuestro propio codigo) y si Drive corta a medio stream, cierra todo limpio en vez
  // de dejar la respuesta colgada a medias (que el loop manual anterior no manejaba).
  try {
    await pipeline(Readable.fromWeb(driveRes.body as import("node:stream/web").ReadableStream), res);
  } catch {
    // La conexion con quien pide el video ya se corto (cerro la pestaña, cambio de pagina a
    // medio cargar) — no hay a quien avisarle del error, solo evitar que truene sin capturar.
  }
}

const EXT_POR_MIME: Record<string, string> = {
  "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm", "video/x-msvideo": ".avi",
  "video/x-matroska": ".mkv", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
  "image/gif": ".gif", "image/heic": ".heic", "application/pdf": ".pdf", "image/vnd.adobe.photoshop": ".psd",
  "application/postscript": ".ai", "application/zip": ".zip",
};

/** Nombre pedido (o el de Drive) + extension real del archivo en Drive si le falta. */
async function nombreConExtension(fileId: string, token: string, pedido: unknown, contentType: string | null): Promise<string> {
  let nombreDrive = "";
  let mime = (contentType ?? "").split(";")[0].trim();
  try {
    const r = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?fields=name,mimeType&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (r.ok) {
      const meta = (await r.json()) as { name?: string; mimeType?: string };
      nombreDrive = meta.name ?? "";
      mime = meta.mimeType || mime;
    }
  } catch {
    // sin metadata: se usa lo que haya
  }
  const base = (typeof pedido === "string" && pedido.trim() ? pedido : nombreDrive || fileId)
    .replace(/[\r\n"/\\:*?<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const extDrive = /\.[a-z0-9]{2,5}$/i.exec(nombreDrive)?.[0] ?? EXT_POR_MIME[mime] ?? "";
  if (!extDrive || base.toLowerCase().endsWith(extDrive.toLowerCase())) return base;
  return base + extDrive.toLowerCase();
}

function motivoError(status: number): string {
  if (status === 403) return "La cuenta de servicio no tiene acceso a este archivo. Comparte la carpeta de Drive con ella.";
  if (status === 404) return "El archivo no existe en Drive (fue borrado o movido).";
  if (status === 401) return "Las credenciales de la cuenta de servicio son invalidas.";
  return "No se pudo obtener el video de Drive.";
}

export const config = {
  api: { bodyParser: false, responseLimit: false },
};
