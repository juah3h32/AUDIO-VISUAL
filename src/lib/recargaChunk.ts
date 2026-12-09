/**
 * Tras un deploy, una pestaña abierta pide archivos JS con hash viejo que ya no existen. Antes
 * eso pintaba un error en rojo ("Algo salio mal" / "Failed to fetch dynamically imported module")
 * un instante y luego cargaba normal. Ahora se recarga directo, sin mostrar el error, una vez
 * cada 15s como maximo (para no entrar en bucle si el problema es otro, ej. sin internet).
 */
const CLAVE = "av-recarga-chunk";

export function esErrorDeChunk(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? "");
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading (CSS )?chunk|module script.*MIME|Unable to preload CSS/i.test(msg);
}

/** true = ya se mando a recargar. */
export function recargarPorVersionNueva(): boolean {
  try {
    const ultima = Number(sessionStorage.getItem(CLAVE) ?? 0);
    if (Date.now() - ultima < 15_000) return false;
    sessionStorage.setItem(CLAVE, String(Date.now()));
  } catch {
    // sin sessionStorage: recargar igual
  }
  window.location.reload();
  return true;
}
