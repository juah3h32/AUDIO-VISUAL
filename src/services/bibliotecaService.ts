import { apiFetch } from "@/lib/apiClient";

/** Ver `api/biblioteca.ts`. Las divisiones y tipos los define el servidor (fuente unica). */

export interface DivisionBiblioteca {
  clave: string;
  numero: string;
  nombre: string;
  carpetaId: string;
}

export interface TipoBiblioteca {
  clave: string;
  nombre: string;
}

export interface InfoBiblioteca {
  raizUrl: string;
  /** Carpeta "AV Control" (entregables de proyectos) dentro de la biblioteca, si ya existe. */
  proyectosId: string | null;
  raizId: string;
  puedeSubir: boolean;
  puedeBorrar: boolean;
  tipos: TipoBiblioteca[];
  divisiones: DivisionBiblioteca[];
}

export interface ItemBiblioteca {
  id: string;
  nombre: string;
  mimeType: string;
  esCarpeta: boolean;
  tamano: number | null;
  modificado: string | null;
  miniatura: boolean;
  verEnDrive: string;
  division?: string;
}

export interface ListadoCarpeta {
  ruta: { id: string; nombre: string }[];
  items: ItemBiblioteca[];
  siguientePagina: string | null;
}

export function obtenerInfoBiblioteca(): Promise<InfoBiblioteca> {
  return apiFetch("/api/biblioteca?accion=divisiones");
}

export function listarCarpeta(carpetaId: string, pagina?: string): Promise<ListadoCarpeta> {
  const params = new URLSearchParams({ accion: "listar", carpeta: carpetaId });
  if (pagina) params.set("pagina", pagina);
  return apiFetch(`/api/biblioteca?${params}`);
}

export function buscarEnBiblioteca(texto: string): Promise<{ items: ItemBiblioteca[]; truncado?: boolean }> {
  return apiFetch(`/api/biblioteca?${new URLSearchParams({ accion: "buscar", q: texto })}`);
}

export async function carpetaDestino(division: string, tipo: string): Promise<string> {
  const r = await apiFetch<{ carpetaId: string }>("/api/biblioteca", {
    method: "POST",
    body: JSON.stringify({ accion: "carpetaTipo", division, tipo }),
  });
  return r.carpetaId;
}

export function borrarDeBiblioteca(id: string): Promise<void> {
  return apiFetch("/api/biblioteca", { method: "POST", body: JSON.stringify({ accion: "borrar", id }) });
}

/** Tipo sugerido segun el archivo, para preseleccionar en el dialogo de subida. */
export function tipoSugerido(file: File): string {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (file.type.startsWith("video/")) return "videos";
  if (["ai", "psd", "fig", "sketch", "eps", "svg"].includes(ext)) return "disenos";
  if (file.type.startsWith("image/")) return "fotos";
  return "documentos";
}

export function urlDescarga(item: Pick<ItemBiblioteca, "id" | "nombre">): string {
  return `/api/drive-video?id=${encodeURIComponent(item.id)}&download=1&nombre=${encodeURIComponent(item.nombre)}`;
}

/** Archivos nativos de Google (Docs, Sheets...) no se pueden bajar con alt=media: solo abrir en Drive. */
export function esNativoGoogle(mimeType: string): boolean {
  return mimeType.startsWith("application/vnd.google-apps.");
}
