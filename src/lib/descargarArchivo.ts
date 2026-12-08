/**
 * Descarga un archivo de Drive via `/api/drive-video?download=1` en tramos de 16MB y los junta
 * en el navegador. Antes era un `<a href>` directo: el archivo completo pasaba por UNA funcion
 * de Vercel con limite de 60s — un video grande se cortaba a medias (archivo roto o descarga
 * fallida). Cada tramo termina holgado dentro del limite y se reintenta si falla.
 */
const TRAMO = 16 * 1024 * 1024;
const REINTENTOS = 3;

async function pedirTramo(url: string, inicio: number, fin: number): Promise<Response> {
  let ultimoError: unknown;
  for (let intento = 0; intento < REINTENTOS; intento++) {
    try {
      const r = await fetch(url, { headers: { Range: `bytes=${inicio}-${fin}` }, credentials: "same-origin" });
      if (r.ok) return r;
      if (r.status === 401 || r.status === 403 || r.status === 404) {
        const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
        throw Object.assign(new Error(cuerpo?.error ?? `Error ${r.status}`), { definitivo: true });
      }
      ultimoError = new Error(`Error ${r.status}`);
    } catch (err) {
      if ((err as { definitivo?: boolean }).definitivo) throw err;
      ultimoError = err;
    }
    await new Promise((res) => setTimeout(res, 800 * (intento + 1)));
  }
  throw ultimoError instanceof Error ? ultimoError : new Error("No se pudo descargar.");
}

export async function descargarArchivoDrive(
  fileId: string,
  nombre: string,
  onProgreso?: (pct: number) => void
): Promise<void> {
  const url = `/api/drive-video?id=${encodeURIComponent(fileId)}&download=1&nombre=${encodeURIComponent(nombre)}`;
  const primero = await pedirTramo(url, 0, TRAMO - 1);
  const nombreFinal = decodeURIComponent(primero.headers.get("X-Archivo-Nombre") ?? encodeURIComponent(nombre));
  const tipo = primero.headers.get("Content-Type") ?? "application/octet-stream";
  // "bytes 0-16777215/123456789" -> total. Sin Content-Range (archivo chico, 200) = ya vino completo.
  const total = Number(/\/(\d+)$/.exec(primero.headers.get("Content-Range") ?? "")?.[1] ?? NaN);
  const partes: Blob[] = [await primero.blob()];
  let recibido = partes[0].size;
  if (Number.isFinite(total) && total > 0) {
    onProgreso?.(Math.round((recibido / total) * 100));
    while (recibido < total) {
      const fin = Math.min(recibido + TRAMO, total) - 1;
      const parte = await (await pedirTramo(url, recibido, fin)).blob();
      if (parte.size === 0) throw new Error("Drive devolvio un tramo vacio.");
      partes.push(parte);
      recibido += parte.size;
      onProgreso?.(Math.round((recibido / total) * 100));
    }
  }
  const blob = new Blob(partes, { type: tipo });
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objUrl;
  a.download = nombreFinal;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Margen para que el navegador termine de tomar el archivo antes de liberar la memoria.
  setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
}
