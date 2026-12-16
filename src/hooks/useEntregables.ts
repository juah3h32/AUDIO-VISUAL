import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  actualizarArchivosDiseno,
  actualizarChecklist,
  actualizarDialogoTexto,
  actualizarGuionPdf,
  actualizarIndicaciones,
  actualizarMaterialesApoyo,
  actualizarPrioridad,
  adjuntarMaterialHistorico,
  agregarComentario,
  agregarVersionAlterna,
  aprobarEntregable,
  asignarProyectoEntregable,
  actualizarEntregable,
  cambiarFechaCompromiso,
  vincularGuionEntregable,
  cambiarEstadoEntregableDirecto,
  actualizarCarpetaFotos,
  cambiarTipoEntregable,
  eliminarEntregable,
  descartarEntregable,
  eliminarMaterialEntregable,
  reasignarResponsableEntregable,
  renombrarEntregable,
  crearEntregable,
  crearEntregableHistorico,
  enviarARevision,
  etiquetarOrientacion,
  etiquetarOrientacionAlt,
  guardarFotos,
  guardarFotosSinFondo,
  guardarPortadas,
  listarComentarios,
  marcarComentariosCorregidos,
  eliminarComentario,
  anclarFotosComentarios,
  marcarDemo,
  marcarFotosParaBorrar,
  marcarEntregado,
  marcarSinGuion,
  solicitarCorrecciones,
} from "@/services/entregablesService";
import type { ArchivoDiseno, CategoriaContenido, ChecklistItem, Entregable, EstadoEntregable, MaterialApoyo, Prioridad, UltimaActividadEntregable } from "@/types";

export function useCrearEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Omit<Entregable, "id" | "version" | "estado" | "creadoEn">) => crearEntregable(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useCrearEntregableHistorico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      data,
      opciones,
    }: {
      data: Parameters<typeof crearEntregableHistorico>[0];
      opciones: Parameters<typeof crearEntregableHistorico>[1];
    }) => crearEntregableHistorico(data, opciones),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useEnviarARevision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      id: string; urlRevision: string; orientacionVideo?: "vertical" | "horizontal";
      ultimaActividad?: UltimaActividadEntregable;
    }) => enviarARevision(data.id, data.urlRevision, data.orientacionVideo, data.ultimaActividad),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useAsignarProyectoEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, proyectoId }: { id: string; proyectoId: string | null }) =>
      asignarProyectoEntregable(id, proyectoId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useVincularGuionEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, guionId }: { id: string; guionId: string | null }) =>
      vincularGuionEntregable(id, guionId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarDialogoTexto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dialogoTexto }: { id: string; dialogoTexto: string | null }) =>
      actualizarDialogoTexto(id, dialogoTexto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarMaterialesApoyo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, materialesApoyo }: { id: string; materialesApoyo: MaterialApoyo[] }) =>
      actualizarMaterialesApoyo(id, materialesApoyo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarGuionPdf() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, guionPdf }: { id: string; guionPdf: MaterialApoyo | null }) => actualizarGuionPdf(id, guionPdf),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarArchivosDiseno() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, archivosDiseno }: { id: string; archivosDiseno: ArchivoDiseno[] }) =>
      actualizarArchivosDiseno(id, archivosDiseno),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarChecklist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, checklist }: { id: string; checklist: ChecklistItem[] }) => actualizarChecklist(id, checklist),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarPrioridad() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, prioridad }: { id: string; prioridad: Prioridad }) => actualizarPrioridad(id, prioridad),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useCambiarFechaCompromiso() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fechaCompromiso }: { id: string; fechaCompromiso: string }) =>
      cambiarFechaCompromiso(id, fechaCompromiso),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useMarcarDemo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, esDemo }: { id: string; esDemo: boolean }) => marcarDemo(id, esDemo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useMarcarSinGuion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, sinGuion }: { id: string; sinGuion: boolean }) => marcarSinGuion(id, sinGuion),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarIndicaciones() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, indicaciones }: { id: string; indicaciones: string | null }) =>
      actualizarIndicaciones(id, indicaciones),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useActualizarCarpetaFotos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, carpetaFotosUrl }: { id: string; carpetaFotosUrl: string }) =>
      actualizarCarpetaFotos(id, carpetaFotosUrl),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useCambiarTipoEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, tipo }: { id: string; tipo: CategoriaContenido }) => cambiarTipoEntregable(id, tipo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useEliminarMaterialEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => eliminarMaterialEntregable(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useDescartarEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string | null }) => descartarEntregable(id, motivo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useEliminarEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => eliminarEntregable(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useReasignarResponsableEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, responsableId }: { id: string; responsableId: string }) =>
      reasignarResponsableEntregable(id, responsableId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useRenombrarEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, nombre }: { id: string; nombre: string }) => renombrarEntregable(id, nombre),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useAgregarVersionAlterna() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      url,
      orientacionVideoAlt,
      comoHistorico,
    }: {
      id: string;
      url: string;
      orientacionVideoAlt: "vertical" | "horizontal";
      comoHistorico: boolean;
    }) => agregarVersionAlterna(id, url, orientacionVideoAlt, comoHistorico),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useCambiarEstadoEntregableDirecto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      estado,
      actual,
    }: {
      id: string;
      estado: EstadoEntregable;
      actual: Pick<Entregable, "fechaAprobado" | "fechaEntregado">;
    }) => cambiarEstadoEntregableDirecto(id, estado, actual),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useAdjuntarMaterialHistorico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { id: string; urlFinal: string; orientacionVideo?: "vertical" | "horizontal" }) =>
      adjuntarMaterialHistorico(data.id, data.urlFinal, data.orientacionVideo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useAprobarEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      aprobadorId,
      urlFinal,
      urlFinalAlt,
    }: {
      id: string;
      aprobadorId: string;
      urlFinal: string;
      urlFinalAlt?: string;
    }) => aprobarEntregable(id, aprobadorId, urlFinal, urlFinalAlt),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useSolicitarCorrecciones() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => solicitarCorrecciones(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useMarcarEntregado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => marcarEntregado(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useEtiquetarOrientacion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, orientacionVideo }: { id: string; orientacionVideo: "vertical" | "horizontal" }) =>
      etiquetarOrientacion(id, orientacionVideo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useEtiquetarOrientacionAlt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, orientacionVideoAlt }: { id: string; orientacionVideoAlt: "vertical" | "horizontal" }) =>
      etiquetarOrientacionAlt(id, orientacionVideoAlt),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useGuardarFotos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      fotos,
      comoHistorico,
      carpetaFotosUrl,
      ultimaActividad,
    }: {
      id: string;
      fotos: string[];
      comoHistorico: boolean;
      carpetaFotosUrl?: string;
      ultimaActividad?: UltimaActividadEntregable;
    }) => guardarFotos(id, fotos, { comoHistorico, carpetaFotosUrl, ultimaActividad }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useGuardarPortadas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, portadas }: { id: string; portadas: string[] }) => guardarPortadas(id, portadas),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useGuardarFotosSinFondo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fotosSinFondo }: { id: string; fotosSinFondo: string[] }) =>
      guardarFotosSinFondo(id, fotosSinFondo),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export function useMarcarFotosParaBorrar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fotosParaBorrar }: { id: string; fotosParaBorrar: string[] }) =>
      marcarFotosParaBorrar(id, fotosParaBorrar),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}

export const useComentarios = (entregableId: string) =>
  useQuery({
    queryKey: ["comentarios", entregableId],
    queryFn: () => listarComentarios(entregableId),
    enabled: Boolean(entregableId),
  });

export function useAgregarComentario(entregableId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { autorId: string; autorNombre: string; texto: string; momento?: string; fotosRef?: string[] }) =>
      agregarComentario(entregableId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comentarios", entregableId] }),
  });
}

export function useAnclarFotosComentarios(entregableId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof anclarFotosComentarios>[1]) => anclarFotosComentarios(entregableId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comentarios", entregableId] }),
  });
}

export function useEliminarComentario(entregableId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (comentarioId: string) => eliminarComentario(entregableId, comentarioId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comentarios", entregableId] }),
  });
}

export function useMarcarComentariosCorregidos(entregableId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (soloSinFoto?: boolean) => marcarComentariosCorregidos(entregableId, soloSinFoto ?? false),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comentarios", entregableId] }),
  });
}

/** Revisores puestos directo en el entregable (superadmin/lider). */
export function useAsignarRevisoresEntregable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, revisoresIds }: { id: string; revisoresIds: string[] }) =>
      actualizarEntregable(id, { revisoresIds }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entregables"] }),
  });
}
