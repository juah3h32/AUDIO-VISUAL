import { apiFetch } from "@/lib/apiClient";

/** Ver `api/biblioteca.ts`. Las divisiones y tipos los define el servidor (fuente unica). */

export interface DivisionBiblioteca {
  clave: string;
  numero: string;
  nombre: string;
  carpetaId: string;
}

export interface OpcionBiblioteca {
  clave: string;
  nombre: string;
}

/** Videos y Fotos traen `estados` (RAW / Editado); dentro van los temas (Maquinaria...). */
export interface TipoBiblioteca extends OpcionBiblioteca {
  estados?: OpcionBiblioteca[];
}

export interface InfoBiblioteca {
  raizUrl: string;
  /** Carpeta "AV Control" (entregables de proyectos) dentro de la biblioteca, si ya existe. */
  proyectosId: string | null;
  /** Carpeta "Catálogo" (fotos de producto de todas las divisiones), si ya existe. */
  catalogoId?: string | null;
  raizId: string;
  puedeSubir: boolean;
  puedeBorrar: boolean;
  tipos: TipoBiblioteca[];
  temas: OpcionBiblioteca[];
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

/** Ruta desde la raiz: [Biblioteca, division, ...subcarpetas]. */
export type RutaBiblioteca = { id: string; nombre: string }[];

export interface ListadoCarpeta {
  ruta: RutaBiblioteca;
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

export async function carpetaDestino(destino: {
  division: string;
  tipo?: string;
  estado?: string;
  tema?: string;
  producto?: string;
  /** true = Catálogo/<division>/<producto> (sin tipo ni fecha). */
  catalogo?: boolean;
  anio?: number;
  mes?: number;
}): Promise<string> {
  const r = await apiFetch<{ carpetaId: string }>("/api/biblioteca", {
    method: "POST",
    body: JSON.stringify({ accion: "carpetaTipo", ...destino }),
  });
  return r.carpetaId;
}

/** Productos que ya tienen carpeta en la division (para sugerir al subir). */
export async function productosDe(division: string): Promise<string[]> {
  const r = await apiFetch<{ productos: string[] }>(`/api/biblioteca?${new URLSearchParams({ accion: "productos", division })}`);
  return r.productos;
}

/** Fotos de una carpeta de la Biblioteca (solo superadmin): para vincular las ya subidas a mano. */
export function imagenesDeCarpeta(
  carpeta: string
): Promise<{ ruta: RutaBiblioteca; imagenes: { id: string; nombre: string }[] }> {
  return apiFetch(`/api/biblioteca?${new URLSearchParams({ accion: "imagenes", carpeta })}`);
}

export function crearEstructuraEn(division: string): Promise<void> {
  return apiFetch("/api/biblioteca", { method: "POST", body: JSON.stringify({ accion: "crearEstructura", division }) });
}

export interface DestinoOrden {
  tipo: string;
  estado?: string;
  tema?: string;
  producto?: string;
  anio: number;
  mes: number;
}

/** Propuesta del servidor para un archivo suelto: de donde sale y a donde iria. */
export interface PropuestaOrden extends DestinoOrden {
  id: string;
  nombre: string;
  desde: string;
  hacia: string;
}

/** `desde`: ordenar solo esa subcarpeta de la division (y lo que tenga dentro). */
export function planOrden(division: string, desde?: string): Promise<{ items: PropuestaOrden[]; truncado: boolean }> {
  return apiFetch("/api/biblioteca", {
    method: "POST",
    body: JSON.stringify({ accion: "planOrden", division, ...(desde ? { desde } : {}) }),
  });
}

/** Valida en el servidor que la carpeta abierta es de la Biblioteca y la devuelve como destino. */
export async function carpetaAqui(id: string): Promise<string> {
  const r = await apiFetch<{ carpetaId: string }>("/api/biblioteca", {
    method: "POST",
    body: JSON.stringify({ accion: "carpetaAqui", id }),
  });
  return r.carpetaId;
}

/** Max 15 por llamada (ver api/biblioteca.ts). */
export function moverOrden(
  division: string,
  items: (DestinoOrden & { id: string })[]
): Promise<{ resultados: { id: string; ok: boolean; error?: string }[] }> {
  return apiFetch("/api/biblioteca", { method: "POST", body: JSON.stringify({ accion: "moverOrden", division, items }) });
}

export function borrarDeBiblioteca(id: string): Promise<void> {
  return apiFetch("/api/biblioteca", { method: "POST", body: JSON.stringify({ accion: "borrar", id }) });
}

const EXT_FOTO_RAW = ["arw", "cr2", "cr3", "nef", "dng", "raf", "orf"];
const EXT_VIDEO_RAW = ["mxf", "mts"];

/** Tipo (y estado si es obvio por la extension) sugerido para preseleccionar al subir. Un .MP4
 * en S-Log no se distingue de uno editado por la extension: ahi el estado lo elige la persona. */
export function tipoSugerido(file: File): { tipo: string; estado?: string } {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (EXT_VIDEO_RAW.includes(ext)) return { tipo: "videos", estado: "raw" };
  if (EXT_FOTO_RAW.includes(ext)) return { tipo: "fotos", estado: "raw" };
  if (file.type.startsWith("video/")) return { tipo: "videos" };
  if (["ai", "psd", "fig", "sketch", "eps", "svg"].includes(ext)) return { tipo: "disenos" };
  if (file.type.startsWith("image/")) return { tipo: "fotos" };
  return { tipo: "documentos" };
}

export function urlDescarga(item: Pick<ItemBiblioteca, "id" | "nombre">): string {
  return `/api/drive-video?id=${encodeURIComponent(item.id)}&download=1&nombre=${encodeURIComponent(item.nombre)}`;
}

/** Archivos nativos de Google (Docs, Sheets...) no se pueden bajar con alt=media: solo abrir en Drive. */
export function esNativoGoogle(mimeType: string): boolean {
  return mimeType.startsWith("application/vnd.google-apps.");
}
