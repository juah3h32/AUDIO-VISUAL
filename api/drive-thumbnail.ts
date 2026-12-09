import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleAuth } from "google-auth-library";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ErrorAuth, requerirSesion } from "./_shared/session.js";

/**
 * Igual que `drive-video.ts` pero para la miniatura: con la cuenta de servicio, cualquiera ve la
 * miniatura real sin conectar nada propio.
 *
 * Solo pide los metadatos (`thumbnailLink`) y redirige ahi — el link de miniatura de Drive ya
 * es publico una vez generado, no hace falta bajar y reenviar los bytes nosotros mismos.
 *
 * SEGURIDAD: igual que el video, este endpoint exige la cookie de sesion de AV Control
 * (`requerirSesion`) — el navegador la manda sola en cualquier <img src> al mismo origen.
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
  // Primero la sesion: sin usuario valido no se consulta Drive ni se revela el link de miniatura.
  try {
    await requerirSesion(req);
  } catch (err) {
    const e = err as ErrorAuth;
    // El <img> ignora el cuerpo, pero el JSON sirve para diagnosticar desde las herramientas.
    res.status(e.status ?? 401).json({ error: e.message });
    return;
  }

  const fileId = typeof req.query.id === "string" ? req.query.id : null;
  if (!fileId) {
    res.status(400).end();
    return;
  }

  let token: string;
  try {
    token = await obtenerTokenServicio();
  } catch {
    res.status(500).end();
    return;
  }

  // Con una galeria de 30+ fotos el navegador pide 30+ miniaturas a la vez y Drive responde
  // 403/429 (limite de tasa) a algunas -> se quedaban en "Procesando..." / "Sin vista previa".
  // Se reintenta aqui con espera corta antes de fallar.
  const pedirMeta = async (): Promise<Response | null> => {
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=thumbnailLink,mimeType,size&supportsAllDrives=true`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (r.ok || ![403, 429, 500, 502, 503, 504].includes(r.status)) return r;
      } catch {
        // red: reintentar
      }
      await new Promise((ok) => setTimeout(ok, 400 * 2 ** i + Math.random() * 300));
    }
    return null;
  };

  const metaRes = await pedirMeta();
  if (!metaRes) {
    res.status(503).end();
    return;
  }
  if (!metaRes.ok) {
    res.status(metaRes.status).end();
    return;
  }

  const data = (await metaRes.json()) as { thumbnailLink?: string; mimeType?: string; size?: string };
  const peso = Number(data.size ?? 0);
  // PNG/WebP/GIF/SVG chicos (logos): la miniatura de Drive pinta la transparencia de NEGRO
  // (logos con cuadro negro). Se manda el archivo original, que conserva la transparencia.
  const conTransparencia = ["image/png", "image/webp", "image/gif"].includes(data.mimeType ?? "");
  const usarOriginal = conTransparencia && peso > 0 && peso <= 4 * 1024 * 1024;
  if (!data.thumbnailLink || usarOriginal) {
    // Drive no genero miniatura (pasa con algunas fotos grandes/HEIC/recien subidas). Para una
    // IMAGEN se manda el archivo original (hasta 25MB) — antes quedaba sin vista previa para siempre.
    // SVG nunca se sirve tal cual desde nuestro dominio (podria traer scripts).
    const esImagen = (data.mimeType ?? "").startsWith("image/") && data.mimeType !== "image/svg+xml";
    if (!esImagen || !(peso > 0 && peso <= 25 * 1024 * 1024)) {
      res.status(404).end();
      return;
    }
    let archivo: Response;
    try {
      archivo = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
    } catch {
      res.status(502).end();
      return;
    }
    if (!archivo.ok || !archivo.body) {
      res.status(archivo.ok ? 404 : archivo.status).end();
      return;
    }
    res.status(200);
    res.setHeader("Content-Type", archivo.headers.get("content-type") ?? data.mimeType ?? "image/jpeg");
    const largo = archivo.headers.get("content-length");
    if (largo) res.setHeader("Content-Length", largo);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
    try {
      await pipeline(Readable.fromWeb(archivo.body as import("node:stream/web").ReadableStream), res);
    } catch {
      // cliente cerro la conexion
    }
    return;
  }

  // El link viene con un tamaño chico al final (ej. "=s220") — se cambia por uno mas grande.
  // `size` opcional (ej. para la vista previa ampliada de una foto, mas grande que la miniatura
  // de la cuadricula) — se acota entre 100 y 2000 para no pedirle a Drive un numero absurdo.
  const sizeParam = Number(req.query.size);
  const size = Number.isFinite(sizeParam) ? Math.min(2000, Math.max(100, Math.round(sizeParam))) : 400;
  const miniaturaGrande = data.thumbnailLink.replace(/=s\d+$/, `=s${size}`);
  // Cache corto: el thumbnailLink de Drive caduca; con 1h el navegador podia seguir usando un
  // redirect a un link ya vencido (imagen rota).
  res.setHeader("Cache-Control", "private, max-age=600");
  res.redirect(302, miniaturaGrande);
}
