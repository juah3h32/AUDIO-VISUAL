import { esModoDemo } from "@/lib/modoDemo";
import { apiFetch } from "@/lib/apiClient";
import { DEMO_ENTREGABLES } from "@/data/demoData";
import type { ArchivoDiseno, CategoriaContenido, ChecklistItem, Entregable, EstadoEntregable, MaterialApoyo, Prioridad, UltimaActividadEntregable } from "@/types";

let demoStore: Entregable[] = [...DEMO_ENTREGABLES];
const demoComentarios: Record<string, ComentarioEntregable[]> = {};

export interface ComentarioEntregable {
  id: string;
  autorId: string;
  autorNombre: string;
  texto: string;
  /** Marcador de tiempo en el video, ej. "0:45" — opcional. En fotografia: "Foto 3" (texto
   * historico, el numero REAL se calcula en vivo con `fotosRef`). */
  momento?: string;
  /** URLs de las fotos de la galeria a las que se amarra la observacion — sobreviven a borrar,
   * reordenar o reemplazar fotos (el numero "Foto N" se corria). Sin valor = observacion vieja. */
  fotosRef?: string[];
  creadoEn: string;
  /** El responsable ya subio una correccion desde que se dejo esta observacion — no significa
   * que el aprobador ya la revalido, solo que de su lado ya quedo atendida. Se marca solo al
   * subir material de nuevo (ver marcarComentariosCorregidos), nunca a mano. */
  corregido?: boolean;
}

/** Catalogosservice.listarEntregables() lee este mismo arreglo en modo demo — si no, lo creado
 * aqui (crearEntregable/crearEntregableHistorico) nunca aparecia en la lista (cada archivo tenia
 * su propia copia de DEMO_ENTREGABLES, desincronizadas). */
export function demoEntregablesActuales(): Entregable[] {
  return demoStore;
}

export async function crearEntregable(
  data: Omit<Entregable, "id" | "version" | "estado" | "creadoEn">
): Promise<Entregable> {
  if (esModoDemo) {
    const nuevo: Entregable = { ...data, id: `e-${Date.now()}`, version: "v1", estado: "pendiente", creadoEn: new Date().toISOString() };
    demoStore = [nuevo, ...demoStore];
    return nuevo;
  }
  return apiFetch<Entregable>("/api/db/entregables", { method: "POST", body: JSON.stringify(data) });
}

export async function actualizarEntregable(id: string, cambios: Partial<Entregable>): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, ...cambios } : e));
    return;
  }
  await apiFetch(`/api/db/entregables?id=${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(cambios) });
}

export async function asignarProyectoEntregable(id: string, proyectoId: string | null): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, proyectoId: proyectoId ?? undefined } : e));
    return;
  }
  await actualizarEntregable(id, { proyectoId: proyectoId ?? null } as Partial<Entregable>);
}

export async function vincularGuionEntregable(id: string, guionId: string | null): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, guionId: guionId ?? undefined } : e));
    return;
  }
  await actualizarEntregable(id, { guionId: guionId ?? null } as Partial<Entregable>);
}

/** Dialogo pegado directo en el entregable (sin pasar por el modulo Guiones) — ver comentario en
 * `Entregable.dialogoTexto`, types/index.ts. */
export async function actualizarDialogoTexto(id: string, dialogoTexto: string | null): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, dialogoTexto: dialogoTexto ?? undefined } : e));
    return;
  }
  await actualizarEntregable(id, { dialogoTexto: dialogoTexto ?? null } as Partial<Entregable>);
}

/** Solo superadmin/lider pueden cambiar esto (el backend lo vuelve a validar, ver
 * puedeActualizar() en api/db/entregables.ts) — define el orden en que se debe atender el trabajo. */
export async function actualizarPrioridad(id: string, prioridad: Prioridad): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, prioridad } : e));
    return;
  }
  await actualizarEntregable(id, { prioridad });
}

/** Recorrer la fecha de entrega (YYYY-MM-DD) — solo superadmin/lider (ver puedeActualizar en
 * api/db/entregables.ts). Todo lo demas (calendario, atrasos, reporte PDF) se calcula de este campo. */
export async function cambiarFechaCompromiso(id: string, fechaCompromiso: string): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, fechaCompromiso } : e));
    return;
  }
  await actualizarEntregable(id, { fechaCompromiso });
}

/** `esDemo` marca la TARJETA como prueba de edicion (no tiene nada que ver con `esModoDemo` de
 * arriba, que es el modo sandbox de toda la app) — solo superadmin la pone (el backend lo vuelve
 * a validar, ver puedeActualizar() en api/db/entregables.ts). */
export async function marcarDemo(id: string, esDemo: boolean): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, esDemo } : e));
    return;
  }
  await actualizarEntregable(id, { esDemo });
}

/** Solo superadmin/lider pueden cambiar esto (el backend lo vuelve a validar, ver
 * puedeActualizar() en api/db/entregables.ts) — apaga los bloques de guion para este entregable. */
export async function marcarSinGuion(id: string, sinGuion: boolean): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, sinGuion } : e));
    return;
  }
  await actualizarEntregable(id, { sinGuion });
}

/** Como debe quedar este entregable (estilo/encuadre/referencias) — solo superadmin/lider la
 * escriben (el backend lo vuelve a validar, ver puedeActualizar() en api/db/entregables.ts). */
export async function actualizarIndicaciones(id: string, indicaciones: string | null): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, indicaciones: indicaciones ?? undefined } : e));
    return;
  }
  await actualizarEntregable(id, { indicaciones } as Partial<Entregable>);
}

/** Lista completa de materiales de apoyo (footage crudo, brief, fotos de referencia...) — se
 * manda la lista entera, igual que `assets` en Marcas, no un solo archivo. */
export async function actualizarMaterialesApoyo(id: string, materialesApoyo: MaterialApoyo[]): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, materialesApoyo } : e));
    return;
  }
  await actualizarEntregable(id, { materialesApoyo } as Partial<Entregable>);
}

/** `guionPdf: null` quita el PDF (reemplazar/quitar) — distinto de `undefined` (no tocar nada). */
export async function actualizarGuionPdf(id: string, guionPdf: MaterialApoyo | null): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, guionPdf: guionPdf ?? undefined } : e));
    return;
  }
  await actualizarEntregable(id, { guionPdf } as Partial<Entregable>);
}

/** Archivos finales de un entregable de diseño, etiquetados (editable/PDF final/logo) — ver
 * `ArchivoDiseno`. Se manda la lista entera, igual que `materialesApoyo`. */
export async function actualizarArchivosDiseno(id: string, archivosDiseno: ArchivoDiseno[]): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, archivosDiseno } : e));
    return;
  }
  await actualizarEntregable(id, { archivosDiseno } as Partial<Entregable>);
}

/** Lista completa del checklist — se manda entera, igual que materialesApoyo/archivosDiseno.
 * Agregar/redactar/borrar items es solo de superadmin/lider (ver puedeAsignarEntregables); el
 * responsable solo marca/desmarca `hecho` de items existentes (el backend lo vuelve a validar,
 * ver puedeActualizar() en api/db/entregables.ts). */
export async function actualizarChecklist(id: string, checklist: ChecklistItem[]): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, checklist } : e));
    return;
  }
  await actualizarEntregable(id, { checklist } as Partial<Entregable>);
}

export async function renombrarEntregable(id: string, nombre: string): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, nombre } : e));
    return;
  }
  await actualizarEntregable(id, { nombre });
}

export async function cambiarTipoEntregable(id: string, tipo: CategoriaContenido): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, tipo } : e));
    return;
  }
  await actualizarEntregable(id, { tipo });
}

export async function eliminarMaterialEntregable(id: string): Promise<void> {
  const limpio = {
    estado: "pendiente" as EstadoEntregable,
    urlRevision: undefined, urlFinal: undefined, urlRevisionAlt: undefined, urlFinalAlt: undefined,
    orientacionVideo: undefined, orientacionVideoAlt: undefined, fotos: undefined,
    aprobadorId: undefined, fechaAprobado: undefined, fechaEntregado: undefined, fechaEnviado: undefined,
  };
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, ...limpio } : e));
    return;
  }
  // El servidor trata `null` como "borrar el campo" (equivalente a deleteField() de Firestore).
  const paraServidor = Object.fromEntries(Object.entries(limpio).map(([k, v]) => [k, v === undefined ? null : v]));
  await actualizarEntregable(id, paraServidor as Partial<Entregable>);
}

/** Descartar (motivo) o reactivar (null). No borra nada: conserva material y estado. */
export async function descartarEntregable(id: string, motivo: string | null): Promise<void> {
  await actualizarEntregable(id, {
    descartadoEn: motivo === null ? null : new Date().toISOString(),
    motivoDescarte: motivo === null ? null : motivo.trim() || null,
  } as unknown as Partial<Entregable>);
}

export async function eliminarEntregable(id: string): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.filter((e) => e.id !== id);
    delete demoComentarios[id];
    return;
  }
  await apiFetch(`/api/db/entregables?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function reasignarResponsableEntregable(id: string, responsableId: string): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, responsableId } : e));
    return;
  }
  await actualizarEntregable(id, { responsableId });
}

export async function crearEntregableHistorico(
  data: Omit<Entregable, "id" | "version" | "estado" | "creadoEn" | "urlFinal" | "aprobadorId" | "fechaAprobado" | "fechaEntregado">,
  opciones: { estadoFinal: "aprobado" | "entregado"; fecha: string; urlFinal: string; aprobadorId: string }
): Promise<Entregable> {
  if (esModoDemo) {
    const nuevo = await crearEntregable(data as Omit<Entregable, "id" | "version" | "estado" | "creadoEn">);
    const cambios: Partial<Entregable> = {
      estado: opciones.estadoFinal, urlFinal: opciones.urlFinal, aprobadorId: opciones.aprobadorId,
      fechaAprobado: opciones.fecha, creadoEn: opciones.fecha,
      ...(opciones.estadoFinal === "entregado" ? { fechaEntregado: opciones.fecha } : {}),
    };
    await actualizarEntregable(nuevo.id, cambios);
    return { ...nuevo, ...cambios };
  }
  return apiFetch<Entregable>("/api/db/entregables", { method: "POST", body: JSON.stringify({ ...data, opciones }) });
}

/** Solo la PRIMERA subida fija `fechaEnviado`: si luego hay correcciones, la entrega original
 * sigue contando con su fecha (no se vuelve "tarde" por la revision de community). */
export async function enviarARevision(
  id: string, urlRevision: string, orientacionVideo?: "vertical" | "horizontal",
  ultimaActividad?: UltimaActividadEntregable
): Promise<void> {
  const yaEnviado = esModoDemo
    ? Boolean(demoStore.find((e) => e.id === id)?.fechaEnviado)
    : Boolean((await apiFetch<Entregable>(`/api/db/entregables?id=${encodeURIComponent(id)}`)).fechaEnviado);
  await actualizarEntregable(id, {
    urlRevision, estado: "en_revision",
    ...(yaEnviado ? {} : { fechaEnviado: new Date().toISOString() }),
    ...(orientacionVideo ? { orientacionVideo } : {}),
    ...(ultimaActividad ? { ultimaActividad } : {}),
  });
}

export async function adjuntarMaterialHistorico(id: string, urlFinal: string, orientacionVideo?: "vertical" | "horizontal"): Promise<void> {
  await actualizarEntregable(id, { urlFinal, ...(orientacionVideo ? { orientacionVideo } : {}) });
}

export async function agregarVersionAlterna(
  id: string, url: string, orientacionVideoAlt: "vertical" | "horizontal", comoHistorico: boolean
): Promise<void> {
  await actualizarEntregable(id, {
    orientacionVideoAlt,
    ...(comoHistorico ? { urlFinalAlt: url } : { urlRevisionAlt: url }),
  });
}

export async function aprobarEntregable(id: string, aprobadorId: string, urlFinal: string, urlFinalAlt?: string): Promise<void> {
  await actualizarEntregable(id, {
    estado: "aprobado", aprobadorId, urlFinal,
    ...(urlFinalAlt ? { urlFinalAlt } : {}),
    fechaAprobado: new Date().toISOString(),
  });
}

export async function solicitarCorrecciones(id: string): Promise<void> {
  await actualizarEntregable(id, { estado: "correcciones" });
}

export async function marcarEntregado(id: string): Promise<void> {
  await actualizarEntregable(id, { estado: "entregado" as EstadoEntregable, fechaEntregado: new Date().toISOString() });
}

export async function cambiarEstadoEntregableDirecto(
  id: string, estado: EstadoEntregable, actual: Pick<Entregable, "fechaAprobado" | "fechaEntregado">
): Promise<void> {
  const cambios: Partial<Entregable> = { estado };
  if (estado === "aprobado" && !actual.fechaAprobado) cambios.fechaAprobado = new Date().toISOString();
  if (estado === "entregado" && !actual.fechaEntregado) cambios.fechaEntregado = new Date().toISOString();
  await actualizarEntregable(id, cambios);
}

export async function actualizarCarpetaFotos(id: string, carpetaFotosUrl: string): Promise<void> {
  await actualizarEntregable(id, { carpetaFotosUrl });
}

export async function marcarFotosParaBorrar(id: string, fotosParaBorrar: string[]): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, fotosParaBorrar } : e));
    return;
  }
  await actualizarEntregable(id, { fotosParaBorrar: fotosParaBorrar.length > 0 ? fotosParaBorrar : undefined });
}

export async function guardarFotos(
  id: string, fotos: string[],
  opciones: { comoHistorico: boolean; carpetaFotosUrl?: string; ultimaActividad?: UltimaActividadEntregable }
): Promise<void> {
  const campoCover = opciones.comoHistorico ? "urlFinal" : "urlRevision";
  if (esModoDemo) {
    demoStore = demoStore.map((e) =>
      e.id === id
        ? {
            ...e, fotos, [campoCover]: fotos[0],
            ...(opciones.carpetaFotosUrl ? { carpetaFotosUrl: opciones.carpetaFotosUrl } : {}),
            ...(opciones.comoHistorico ? {} : { estado: "en_revision" as EstadoEntregable }),
            ...(opciones.comoHistorico || !opciones.ultimaActividad ? {} : { ultimaActividad: opciones.ultimaActividad }),
          }
        : e
    );
    return;
  }
  await actualizarEntregable(id, {
    fotos, [campoCover]: fotos[0],
    ...(opciones.carpetaFotosUrl ? { carpetaFotosUrl: opciones.carpetaFotosUrl } : {}),
    ...(opciones.comoHistorico ? {} : { estado: "en_revision" as EstadoEntregable }),
    ...(opciones.comoHistorico || !opciones.ultimaActividad ? {} : { ultimaActividad: opciones.ultimaActividad }),
  } as Partial<Entregable>);
}

/** Portadas del video (ver `portadas` en types): material aparte, no toca estado. */
export async function guardarPortadas(id: string, portadas: string[]): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, portadas } : e));
    return;
  }
  await actualizarEntregable(id, { portadas } as Partial<Entregable>);
}

/** Galeria aparte de versiones SIN FONDO (PNG transparente) — a diferencia de `guardarFotos`, no
 * toca la portada (`urlRevision`/`urlFinal`) ni el `estado`: es material adicional, no el
 * entregable principal. */
export async function guardarFotosSinFondo(id: string, fotosSinFondo: string[]): Promise<void> {
  if (esModoDemo) {
    demoStore = demoStore.map((e) => (e.id === id ? { ...e, fotosSinFondo } : e));
    return;
  }
  await actualizarEntregable(id, { fotosSinFondo } as Partial<Entregable>);
}

export async function etiquetarOrientacion(id: string, orientacionVideo: "vertical" | "horizontal"): Promise<void> {
  await actualizarEntregable(id, { orientacionVideo });
}

export async function etiquetarOrientacionAlt(id: string, orientacionVideoAlt: "vertical" | "horizontal"): Promise<void> {
  await actualizarEntregable(id, { orientacionVideoAlt });
}

export async function listarComentarios(entregableId: string): Promise<ComentarioEntregable[]> {
  if (esModoDemo) return demoComentarios[entregableId] ?? [];
  return apiFetch<ComentarioEntregable[]>(`/api/db/entregables?id=${encodeURIComponent(entregableId)}&sub=comentarios`);
}

export async function agregarComentario(
  entregableId: string, data: { autorId: string; autorNombre: string; texto: string; momento?: string; fotosRef?: string[] }
): Promise<void> {
  if (esModoDemo) {
    const lista = demoComentarios[entregableId] ?? [];
    demoComentarios[entregableId] = [...lista, { id: `c-${Date.now()}`, ...data, creadoEn: new Date().toISOString() }];
    return;
  }
  await apiFetch(`/api/db/entregables?id=${encodeURIComponent(entregableId)}&sub=comentarios`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

/** Solo el autor del comentario o superadmin (lo vuelve a validar el servidor). */
export async function eliminarComentario(entregableId: string, comentarioId: string): Promise<void> {
  if (esModoDemo) {
    demoComentarios[entregableId] = (demoComentarios[entregableId] ?? []).filter((c) => c.id !== comentarioId);
    return;
  }
  await apiFetch(
    `/api/db/entregables?id=${encodeURIComponent(entregableId)}&sub=comentarios&comentarioId=${encodeURIComponent(comentarioId)}`,
    { method: "DELETE" }
  );
}

export async function marcarComentariosCorregidos(entregableId: string, soloSinFoto = false): Promise<void> {
  if (esModoDemo) {
    const lista = demoComentarios[entregableId] ?? [];
    demoComentarios[entregableId] = lista.map((c) =>
      c.corregido || (soloSinFoto && (c.fotosRef || c.momento?.startsWith("Foto"))) ? c : { ...c, corregido: true }
    );
    return;
  }
  await apiFetch(`/api/db/entregables?id=${encodeURIComponent(entregableId)}&sub=comentarios&action=marcar-corregidos${soloSinFoto ? "&soloSinFoto=1" : ""}`, {
    method: "PATCH",
  });
}

/** Ver action `anclar-fotos` en api/db/entregables.ts. */
export async function anclarFotosComentarios(
  entregableId: string,
  data: { anclas?: { comentarioId: string; fotosRef: string[] }[]; reemplazo?: { de: string; a: string } }
): Promise<void> {
  if (esModoDemo) {
    const lista = demoComentarios[entregableId] ?? [];
    demoComentarios[entregableId] = lista.map((c) => {
      let out = c;
      const ancla = data.anclas?.find((a) => a.comentarioId === c.id);
      if (ancla && !out.fotosRef) out = { ...out, fotosRef: ancla.fotosRef };
      const rp = data.reemplazo;
      if (rp && out.fotosRef?.includes(rp.de)) {
        out = {
          ...out,
          fotosRef: out.fotosRef.map((r) => (r === rp.de ? rp.a : r)),
          corregido: out.fotosRef.length === 1 ? true : out.corregido,
        };
      }
      return out;
    });
    return;
  }
  await apiFetch(`/api/db/entregables?id=${encodeURIComponent(entregableId)}&sub=comentarios&action=anclar-fotos`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

/** Convierte un link normal de Google Drive a su variante embebible (iframe). */
export function driveUrlAPreview(url: string): string | null {
  const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (!match) return null;
  return `https://drive.google.com/file/d/${match[1]}/preview`;
}
