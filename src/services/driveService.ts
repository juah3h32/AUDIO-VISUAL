export interface ArchivoSubido {
  id: string;
  previewUrl: string;
  viewUrl: string;
  /** Carpeta de Drive donde quedo el archivo — solo en subidas nuevas (no al reemplazar
   * contenido de un `fileIdExistente`, ahi no se vuelve a resolver la carpeta). */
  carpetaId?: string;
  carpetaUrl?: string;
}

/** Extrae el ID de archivo de Drive de cualquier link (view, preview, open?id=...). */
export function extraerFileIdDrive(url: string): string | null {
  const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

/** Extrae el ID de CARPETA de un link `https://drive.google.com/drive/folders/{id}`. */
export function extraerCarpetaIdDrive(url: string): string | null {
  const match = url.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

function linksDe(id: string, carpetaId?: string): ArchivoSubido {
  return {
    id,
    previewUrl: `https://drive.google.com/file/d/${id}/preview`,
    viewUrl: `https://drive.google.com/file/d/${id}/view`,
    ...(carpetaId ? { carpetaId, carpetaUrl: `https://drive.google.com/drive/folders/${carpetaId}` } : {}),
  };
}

// La API de Drive (a diferencia de Cloud Storage) no responde CORS en sus URLs de sesion
// reanudable — el navegador NO puede hacer el PUT directo a googleapis.com (lo bloquea sin
// siquiera mandar la peticion). Por eso el archivo pasa por `/api/drive-upload-chunk`, pero en
// PEDAZOS de este tamaño para no chocar con el limite de ~4.5 MB de body de Vercel — un video de
// cualquier tamaño sube igual, solo que en varias llamadas en vez de una.
const TAMANO_CHUNK = 3 * 1024 * 1024;

/** Error que lanza una subida cancelada por la persona (no es una falla). */
export function errorCancelada(): Error {
  const e = new Error("Subida cancelada.");
  e.name = "AbortError";
  return e;
}

export function esCancelada(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

function subirUnChunk(
  chunk: Blob,
  sessionUrl: string,
  rangoBytes: string,
  onProgress?: (porcentajeDelChunk: number) => void,
  signal?: AbortSignal
): Promise<{ status: number; body: string; rango: string | null }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(errorCancelada());
    const xhr = new XMLHttpRequest();
    const alCancelar = () => xhr.abort();
    signal?.addEventListener("abort", alCancelar, { once: true });
    xhr.onloadend = () => signal?.removeEventListener("abort", alCancelar);
    xhr.onabort = () => reject(errorCancelada());
    xhr.open("PUT", "/api/drive-upload-chunk");
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-Session-Url", sessionUrl);
    xhr.setRequestHeader("Content-Range", rangoBytes);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText, rango: xhr.getResponseHeader("Range") });
    xhr.onerror = () => reject(new Error("Error de red al subir a Drive."));
    xhr.send(chunk);
  });
}

/** Codigos pasajeros (Drive/Vercel saturados, red): se reintenta en vez de tirar la subida. */
function esReintentable(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

function esperar(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(errorCancelada());
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", alCancelar);
      resolve();
    }, ms);
    const alCancelar = () => {
      clearTimeout(t);
      reject(errorCancelada());
    };
    signal?.addEventListener("abort", alCancelar, { once: true });
  });
}

/** "bytes=0-12345" -> 12346 (siguiente byte que Drive espera). */
function siguienteByte(rango: string | null, porDefecto: number): number {
  const fin = rango ? /-(\d+)\s*$/.exec(rango)?.[1] : undefined;
  return fin !== undefined ? Number(fin) + 1 : porDefecto;
}

const REINTENTOS_CHUNK = 5;

async function subirBytesPorChunks(
  file: File,
  sessionUrl: string,
  onProgress?: (porcentaje: number) => void,
  signal?: AbortSignal
): Promise<{ id: string }> {
  const total = file.size || 1;
  const leerId = (body: string) => {
    try {
      return JSON.parse(body) as { id: string };
    } catch {
      throw new Error("Drive no entrego el id del archivo subido.");
    }
  };

  // Antes: un solo pedazo que fallara (red, 500/503 de Drive, 429 por muchas fotos a la vez)
  // tiraba la foto entera, y con ella todo el lote. Ahora se reintenta con espera creciente y se
  // le pregunta a Drive cuantos bytes ya tiene ("bytes */total") para seguir desde ahi.
  let inicio = 0;
  let fallos = 0;
  while (inicio < total) {
    if (signal?.aborted) throw errorCancelada();
    const fin = Math.min(inicio + TAMANO_CHUNK, total);
    const chunk = file.slice(inicio, fin);
    const desde = inicio;
    let r: { status: number; body: string; rango: string | null } | null = null;
    try {
      r = await subirUnChunk(
        chunk,
        sessionUrl,
        `bytes ${inicio}-${fin - 1}/${total}`,
        (pctChunk) => {
          if (!onProgress) return;
          onProgress(Math.round(((desde + (pctChunk / 100) * chunk.size) / total) * 100));
        },
        signal
      );
    } catch (e) {
      if (esCancelada(e)) throw e;
    }

    if (r && (r.status === 200 || r.status === 201)) return leerId(r.body);
    // 308 = "falta mas" (protocolo normal de subida reanudable).
    if (r && r.status === 308) {
      inicio = siguienteByte(r.rango, fin);
      fallos = 0;
      continue;
    }
    if (r && !esReintentable(r.status)) {
      throw new Error(`No se pudo subir el archivo a Drive (codigo ${r.status}).`);
    }
    if (++fallos > REINTENTOS_CHUNK) {
      throw new Error(r ? `No se pudo subir el archivo a Drive (codigo ${r.status}).` : "Error de red al subir a Drive.");
    }
    await esperar(Math.min(1000 * 2 ** (fallos - 1), 15000) + Math.random() * 500, signal);
    try {
      const q = await subirUnChunk(new Blob([]), sessionUrl, `bytes */${total}`, undefined, signal);
      if (q.status === 200 || q.status === 201) return leerId(q.body);
      if (q.status === 308) inicio = siguienteByte(q.rango, 0);
      else if (q.status === 404 || q.status === 410) throw new Error("La sesion de subida de Drive expiro. Vuelve a intentar.");
    } catch (e) {
      if (esCancelada(e) || (e instanceof Error && e.message.startsWith("La sesion"))) throw e;
      // sin respuesta: se reintenta el mismo pedazo en la siguiente vuelta
    }
  }

  throw new Error("La subida termino sin que Drive confirmara el archivo.");
}

/** Carpetas ya compartidas en esta sesion: subir 50 fotos a la misma carpeta la compartia 50
 * veces (una llamada extra por foto, en serie). Con una basta. */
const carpetasCompartidas = new Set<string>();

async function compartirEnDriveCentral(id: string): Promise<void> {
  try {
    await fetch("/api/drive-share", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
  } catch {
    // si falla compartir, el archivo igual quedo subido.
  }
}

/**
 * Sube un archivo a la cuenta CENTRAL de Drive de la organizacion, sin importar de que cuenta de
 * Google sea quien esta logueado en AV Control — ver `api/drive-upload-session.ts`.
 *
 * El navegador pide la sesion de subida al backend (que resuelve/crea la carpeta y la abre con
 * la cuenta central) y luego sube los BYTES directo a esa sesion — el archivo nunca pasa por
 * nuestra funcion serverless (sin eso, un video grande chocaria con el limite de tamaño de
 * request de Vercel).
 */
/** fetch que reintenta 429/5xx/red (muchas fotos a la vez saturan Drive un momento). */
async function pedirConReintento(url: string, init: RequestInit): Promise<Response> {
  for (let intento = 0; ; intento++) {
    try {
      const res = await fetch(url, init);
      if (!esReintentable(res.status) || intento >= 3) return res;
    } catch (e) {
      if (init.signal?.aborted || (e instanceof Error && e.name === "AbortError")) throw errorCancelada();
      if (intento >= 3) throw e;
    }
    await esperar(1000 * 2 ** intento + Math.random() * 500, init.signal ?? undefined);
  }
}

export async function subirArchivoCentralizado(
  file: File,
  opciones: {
    nombre: string;
    nombreCarpeta: string;
    subcarpeta?: string;
    carpetaIdDestino?: string;
    fileIdExistente?: string;
    onProgress?: (porcentaje: number) => void;
    /** false = no abrir el archivo "cualquiera con el link" (Biblioteca: se lee por la carpeta
     * compartida con la cuenta de servicio, no hace falta hacerlo publico). Default true. */
    compartir?: boolean;
    /** Fecha real del material (grabacion) — Drive la guarda como modifiedTime. */
    fecha?: Date;
    /** Para cancelar (ver UploadQueueContext.senalDe). Cancelada = lanza error `esCancelada`. */
    signal?: AbortSignal;
  }
): Promise<ArchivoSubido> {
  const { nombre, nombreCarpeta, subcarpeta, carpetaIdDestino, fileIdExistente, onProgress, compartir = true, fecha, signal } =
    opciones;
  if (signal?.aborted) throw errorCancelada();

  async function abrirSesionYSubir(intentarReemplazo: boolean) {
    const sesionRes = await pedirConReintento("/api/drive-upload-session", {
      method: "POST",
      signal,
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre,
        // `nombre` es la etiqueta que vera Drive (ej. "Proyecto X - Entrega final"), casi nunca
        // trae la extension real del archivo — el backend valida el TIPO contra esta, el nombre
        // de archivo original tal cual lo eligio el usuario (ej. "video-final.mp4").
        nombreArchivoOriginal: file.name,
        fechaArchivo: fecha ? fecha.toISOString() : undefined,
        nombreCarpeta,
        subcarpeta,
        carpetaIdDestino,
        fileIdExistente: intentarReemplazo ? fileIdExistente : undefined,
      }),
    });
    const sesionData = (await sesionRes.json().catch(() => ({}))) as { sessionUrl?: string; carpetaId?: string | null; error?: string };
    if (!sesionRes.ok || !sesionData.sessionUrl) {
      throw new Error(sesionData.error || "No se pudo iniciar la subida a Drive.");
    }
    const { id } = await subirBytesPorChunks(file, sesionData.sessionUrl, onProgress, signal);
    return { id, carpetaId: sesionData.carpetaId ?? null };
  }

  let resultado: { id: string; carpetaId: string | null };
  try {
    resultado = await abrirSesionYSubir(Boolean(fileIdExistente));
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) throw errorCancelada();
    // Reemplazar en el MISMO archivo puede abrir la sesion bien pero rechazar los bytes ya a
    // medias (403/404) si ese archivo es de antes de centralizar — en ese caso, y SOLO si se
    // habia pedido reemplazo, se reintenta de cero como archivo NUEVO en vez de fallar la subida
    // completa ("vuelve a subir y que quede en su lugar", sin que la persona sepa de este detalle).
    const mensaje = err instanceof Error ? err.message : "";
    if (fileIdExistente && /codigo 403|codigo 404/.test(mensaje)) {
      resultado = await abrirSesionYSubir(false);
    } else {
      throw err;
    }
  }

  // Se pidio REEMPLAZAR pero Drive no dejo escribir en el archivo viejo (de antes de centralizar,
  // otro dueño) y quedo como archivo NUEVO: el viejo se manda a la papelera para que no queden
  // dos videos. Antes se quedaba el viejo en Drive. Si tampoco deja borrarlo, se sigue igual.
  if (fileIdExistente && resultado.id !== fileIdExistente) {
    try {
      await moverABasuraDrive(fileIdExistente);
    } catch (err) {
      console.warn("Reemplazo: no se pudo mandar el archivo anterior a la papelera de Drive:", err);
    }
  }

  if (!compartir) return linksDe(resultado.id, resultado.carpetaId ?? undefined);
  await compartirEnDriveCentral(resultado.id);
  if (resultado.carpetaId && !carpetasCompartidas.has(resultado.carpetaId)) {
    await compartirEnDriveCentral(resultado.carpetaId);
    carpetasCompartidas.add(resultado.carpetaId);
  }
  return linksDe(resultado.id, resultado.carpetaId ?? undefined);
}

/** Manda un archivo de Drive a la papelera (no borrado permanente — recuperable desde la
 * papelera de Drive por 30 dias) usando la cuenta central del dueño. Para cuando de verdad ya no
 * se quiere el archivo, no solo quitar su referencia del sistema (eso es
 * `eliminarMaterialEntregable`) — asi no hay que entrar a Drive a mano a borrarlo. */
export async function moverABasuraDrive(fileId: string): Promise<void> {
  const res = await fetch("/api/drive-delete", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: fileId }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "No se pudo borrar el archivo en Drive.");
  }
}

/**
 * Corre `fn` sobre cada elemento con a lo mas `limite` a la vez (fotos: varias en paralelo; un
 * video grande conviene de a uno). Una cancelacion siempre detiene las que faltan. Otro error:
 * por defecto tambien; con `continuarSiFalla` se sigue con las demas (100 fotos no se caen por
 * una). `error` = primer error; `fallidas` = cuantas fallaron sin ser cancelacion.
 * `resultados[i]` queda undefined si no termino.
 */
export async function enParalelo<T, R>(
  items: T[],
  limite: number,
  fn: (item: T, i: number) => Promise<R>,
  opciones: { continuarSiFalla?: boolean } = {}
): Promise<{ resultados: (R | undefined)[]; error?: unknown; fallidas: number }> {
  const resultados: (R | undefined)[] = new Array(items.length);
  let siguiente = 0;
  let error: unknown;
  let detener = false;
  let fallidas = 0;
  const trabajador = async () => {
    while (!detener && siguiente < items.length) {
      const i = siguiente++;
      try {
        resultados[i] = await fn(items[i], i);
      } catch (e) {
        if (error === undefined) error = e;
        if (esCancelada(e) || !opciones.continuarSiFalla) detener = true;
        if (!esCancelada(e)) fallidas++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, trabajador));
  return { resultados, error, fallidas };
}
