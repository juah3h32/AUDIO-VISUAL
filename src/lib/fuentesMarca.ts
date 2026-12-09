import { useEffect, useState } from "react";

/**
 * Tipografias de marca (archivos .ttf/.otf en Drive) cargadas con la API FontFace.
 *
 * Bug anterior: `@font-face` con `font-display: optional` — si el archivo no llegaba en ~100ms
 * (siempre, via el proxy de Drive) el navegador NUNCA usaba la fuente en esa visita y mostraba la
 * de reemplazo (serif). Ahora se baja una vez, se registra en `document.fonts` y la pagina se
 * actualiza cuando ya esta lista. Cache en memoria: cambiar de marca y volver no la baja de nuevo.
 */
const cargas = new Map<string, Promise<boolean>>();

function cargarFuente(familia: string, fileId: string): Promise<boolean> {
  const previa = cargas.get(familia);
  if (previa) return previa;
  const p = (async () => {
    try {
      const res = await fetch(`/api/drive-video?id=${encodeURIComponent(fileId)}`, { credentials: "include" });
      if (!res.ok) return false;
      const datos = await res.arrayBuffer();
      const cara = new FontFace(familia, datos);
      await cara.load();
      document.fonts.add(cara);
      return true;
    } catch {
      return false;
    }
  })();
  // Si falla no se guarda: el siguiente intento puede funcionar.
  p.then((ok) => {
    if (!ok) cargas.delete(familia);
  });
  cargas.set(familia, p);
  return p;
}

/** Devuelve el set de familias ya listas para usarse. */
export function useFuentesMarca(fuentes: { familia: string; fileId?: string }[]): Set<string> {
  const [listas, setListas] = useState<Set<string>>(() => new Set());
  const clave = fuentes.map((f) => `${f.familia}:${f.fileId ?? ""}`).join("|");

  useEffect(() => {
    let vivo = true;
    fuentes.forEach(({ familia, fileId }) => {
      if (!fileId) return;
      cargarFuente(familia, fileId).then((ok) => {
        if (ok && vivo) setListas((prev) => (prev.has(familia) ? prev : new Set(prev).add(familia)));
      });
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  return listas;
}

/** Precarga sin esperar (ej. todas las marcas al abrir la pagina de Marcas). */
export function precargarFuentesMarca(fuentes: { familia: string; fileId?: string }[]): void {
  fuentes.forEach(({ familia, fileId }) => {
    if (fileId) void cargarFuente(familia, fileId);
  });
}
