import type { VercelRequest, VercelResponse } from "@vercel/node";
import { manejarApi, cuerpoJson } from "./_shared/http.js";
import { requerirUsuario, type UsuarioFila } from "./_shared/authz.js";
import { ErrorAuth } from "./_shared/session.js";
import { tokenPropietarioDrive, driveGet, escaparQ, TODAS_LAS_UNIDADES } from "./_shared/driveOwner.js";

/**
 * Biblioteca de material. Fuente unica: una carpeta de Drive (`BIBLIOTECA_DRIVE_FOLDER_ID`). Cada
 * carpeta de primer nivel de la raiz es una "division" (tal cual la tenga el equipo, ej.
 * "02 ARPILLAS", "05 ESQUINEROS") — la app NO impone nombres. Al subir se crea, si falta:
 *
 *   <raiz>/<carpeta elegida>/Videos|Fotos|Diseños|Documentos/...
 *
 * "AV Control" (entregables, ver drive-upload-session.ts) se muestra aparte como Proyectos.
 *
 * Todo pasa por la cuenta central (OAuth del dueño, scope drive completo). La raiz tiene que
 * estar compartida como EDITOR con esa cuenta (listar + subir) y como LECTOR con la cuenta de
 * servicio (la usan /api/drive-video y /api/drive-thumbnail para ver y descargar).
 *
 * Toda carpeta/archivo que se pide se valida contra la raiz (subiendo por `parents`) — sin eso
 * cualquier usuario podria listar o borrar cualquier cosa del Drive de la cuenta central.
 *
 * GET  ?accion=divisiones                  -> carpetas de primer nivel + tipos
 * GET  ?accion=listar&carpeta=ID[&pagina=] -> contenido de una carpeta + ruta (breadcrumb)
 * GET  ?accion=buscar&q=texto              -> archivos por nombre en toda la biblioteca
 * POST {accion:"carpetaTipo", division, tipo, estado?, tema?, anio?, mes?} -> id de carpeta destino
 *       (con anio+mes agrega .../2026/08 AGOSTO al final: fecha de GRABACION, no de subida)
 * POST {accion:"crearEstructura", division} -> crea el arbol estandar en esa carpeta (superadmin / lider)
 *
 * Estructura estandar dentro de cada division:
 *   Videos/RAW (S-Log)|Editados/Maquinaria|Personal|Producto|Planta
 *   Fotos/RAW|Editadas/Maquinaria|Personal|Producto|Planta
 *   Diseños/   Documentos/
 * POST {accion:"borrar", id}               -> manda a papelera (solo superadmin / lider)
 * POST {accion:"planOrden", division}      -> propuesta para ordenar el material suelto de una
 *       carpeta (por extension, nombre y ruta). No mueve nada. (superadmin / lider)
 * POST {accion:"moverOrden", division, items:[{id,tipo,estado?,tema?,anio,mes}]} -> mueve esos
 *       archivos a su destino estandar. Max 15 por llamada (tiempo de la funcion). (superadmin / lider)
 */

interface Opcion {
  clave: string;
  nombre: string;
}

const TEMAS: Opcion[] = [
  { clave: "maquinaria", nombre: "Maquinaria" },
  { clave: "personal", nombre: "Personal" },
  { clave: "producto", nombre: "Producto" },
  { clave: "planta", nombre: "Planta" },
];

const TIPOS: (Opcion & { estados?: Opcion[] })[] = [
  {
    clave: "videos",
    nombre: "Videos",
    estados: [
      { clave: "raw", nombre: "RAW (S-Log)" },
      { clave: "editado", nombre: "Editados" },
    ],
  },
  {
    clave: "fotos",
    nombre: "Fotos",
    estados: [
      { clave: "raw", nombre: "RAW" },
      { clave: "editado", nombre: "Editadas" },
    ],
  },
  { clave: "disenos", nombre: "Diseños" },
  { clave: "documentos", nombre: "Documentos" },
];

const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

const ROLES_SUBEN = new Set(["superadmin", "lider_audiovisual", "colaborador_audiovisual"]);
const ROLES_BORRAN = new Set(["superadmin", "lider_audiovisual"]);
const MIME_CARPETA = "application/vnd.google-apps.folder";
const CAMPOS_ARCHIVO = "id,name,mimeType,size,modifiedTime,hasThumbnail,webViewLink,parents";

interface ArchivoDrive {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  hasThumbnail?: boolean;
  webViewLink?: string;
  parents?: string[];
}

function raizId(): string {
  const id = process.env.BIBLIOTECA_DRIVE_FOLDER_ID;
  if (!id) throw new ErrorAuth(500, "Falta BIBLIOTECA_DRIVE_FOLDER_ID (carpeta raiz de la Biblioteca en Drive).");
  return id;
}

const CARPETA_PROYECTOS = "AV Control";
/** Fotos para catalogo de TODAS las divisiones en un solo lugar: Catálogo/<DIVISION>/<PRODUCTO>.
 * Sin año/mes: el catalogo se arma por producto, no por fecha. */
const CARPETA_CATALOGO = "Catálogo";
/** Carpetas de primer nivel que NO son divisiones. */
const esCarpetaEspecial = (nombre: string) => nombre === CARPETA_PROYECTOS || nombre === CARPETA_CATALOGO;

/** Busca de una vez las subcarpetas `nombres` bajo `parentId` y crea (en paralelo) las que falten.
 * Una sola consulta de lista en vez de una busqueda por nombre: crear el arbol de una division
 * son ~24 carpetas y en serie no cabria en el tiempo de la funcion. */
async function obtenerOCrearHijas(parentId: string, nombres: string[], token: string): Promise<Record<string, string>> {
  const q = encodeURIComponent(`'${escaparQ(parentId)}' in parents and mimeType='${MIME_CARPETA}' and trashed=false`);
  const data = await driveGet<{ files?: { id: string; name: string }[] }>(
    `files?q=${q}&fields=files(id,name)&orderBy=createdTime&pageSize=1000&${TODAS_LAS_UNIDADES}`,
    token
  );
  const ids: Record<string, string> = {};
  for (const f of data.files ?? []) if (!(f.name in ids)) ids[f.name] = f.id;
  await Promise.all(
    nombres
      .filter((n) => !ids[n])
      .map(async (n) => {
        ids[n] = await obtenerOCrearCarpeta(n, parentId, token);
      })
  );
  return ids;
}

async function crearEstructura(divisionId: string, token: string): Promise<void> {
  const nivelTipos = await obtenerOCrearHijas(divisionId, TIPOS.map((t) => t.nombre), token);
  await Promise.all(
    TIPOS.filter((t) => t.estados).map(async (t) => {
      const estados = t.estados!.map((e) => e.nombre);
      const nivelEstados = await obtenerOCrearHijas(nivelTipos[t.nombre], estados, token);
      await Promise.all(
        estados.map(async (e) => {
          await obtenerOCrearHijas(nivelEstados[e], TEMAS.map((x) => x.nombre), token);
        })
      );
    })
  );
}

// --- Carpetas ---------------------------------------------------------------------------------

async function buscarCarpeta(nombre: string, parentId: string, token: string): Promise<string | null> {
  const q = encodeURIComponent(
    `name='${escaparQ(nombre)}' and mimeType='${MIME_CARPETA}' and trashed=false and '${escaparQ(parentId)}' in parents`
  );
  // Con nombres repetidos (ej. una carpeta movida a mano junto a otra creada por la app) gana la
  // MAS ANTIGUA: siempre la misma, y normalmente la que ya tiene el material.
  const data = await driveGet<{ files?: { id: string }[] }>(
    `files?q=${q}&fields=files(id)&orderBy=createdTime&${TODAS_LAS_UNIDADES}`,
    token
  );
  return data.files?.[0]?.id ?? null;
}

async function obtenerOCrearCarpeta(nombre: string, parentId: string, token: string): Promise<string> {
  const existente = await buscarCarpeta(nombre, parentId, token);
  if (existente) return existente;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: nombre, mimeType: MIME_CARPETA, parents: [parentId] }),
  });
  if (!res.ok) throw new Error(`No se pudo crear la carpeta "${nombre}" (${res.status}).`);
  return ((await res.json()) as { id: string }).id;
}

interface CarpetaRaiz {
  id: string;
  nombre: string;
}

/** Carpetas de primer nivel de la raiz (todas, paginado). Cache corto: el equipo las mueve a mano. */
let cacheRaiz: { raiz: string; vence: number; carpetas: CarpetaRaiz[] } | null = null;

async function carpetasRaiz(token: string): Promise<CarpetaRaiz[]> {
  const raiz = raizId();
  if (cacheRaiz?.raiz === raiz && cacheRaiz.vence > Date.now()) return cacheRaiz.carpetas;
  const carpetas: CarpetaRaiz[] = [];
  let pagina: string | undefined;
  do {
    const q = encodeURIComponent(`'${escaparQ(raiz)}' in parents and mimeType='${MIME_CARPETA}' and trashed=false`);
    const data = await driveGet<{ files?: { id: string; name: string }[]; nextPageToken?: string }>(
      `files?q=${q}&fields=nextPageToken,files(id,name)&orderBy=name&pageSize=1000&${TODAS_LAS_UNIDADES}${
        pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""
      }`,
      token
    );
    for (const f of data.files ?? []) carpetas.push({ id: f.id, nombre: f.name });
    pagina = data.nextPageToken;
  } while (pagina);
  cacheRaiz = { raiz, vence: Date.now() + 60 * 1000, carpetas };
  return carpetas;
}

/** "02 ARPILLAS" -> { numero: "02", nombre: "ARPILLAS" }. Sin numero al inicio: numero "". */
function separarNumero(nombre: string): { numero: string; nombre: string } {
  const m = nombre.trim().match(/^(\d{1,3})[\s._-]+(.+)$/);
  return m ? { numero: m[1], nombre: m[2].trim() } : { numero: "", nombre: nombre.trim() };
}

// --- Validacion de pertenencia a la raiz --------------------------------------------------------

/** Carpetas ya confirmadas dentro de la raiz -> su ruta desde la raiz. */
const rutasConocidas = new Map<string, { id: string; nombre: string }[]>();
const PROFUNDIDAD_MAX = 12;

/** Devuelve la ruta [raiz.., id] si `id` vive dentro de la raiz; lanza 404 si no. */
async function rutaDentroDeRaiz(id: string, token: string): Promise<{ id: string; nombre: string }[]> {
  const raiz = raizId();
  if (id === raiz) return [{ id: raiz, nombre: "Biblioteca" }];
  const conocida = rutasConocidas.get(id);
  if (conocida) return conocida;

  const cadena: { id: string; nombre: string }[] = [];
  let actual = id;
  for (let i = 0; i < PROFUNDIDAD_MAX; i++) {
    let meta: { name: string; parents?: string[] };
    try {
      meta = await driveGet(`files/${encodeURIComponent(actual)}?fields=name,parents&supportsAllDrives=true`, token);
    } catch {
      break;
    }
    cadena.unshift({ id: actual, nombre: meta.name });
    const padre = meta.parents?.[0];
    if (!padre) break;
    if (padre === raiz) {
      const ruta = [{ id: raiz, nombre: "Biblioteca" }, ...cadena];
      rutasConocidas.set(id, ruta);
      return ruta;
    }
    const rutaPadre = rutasConocidas.get(padre);
    if (rutaPadre) {
      const ruta = [...rutaPadre, ...cadena];
      rutasConocidas.set(id, ruta);
      return ruta;
    }
    actual = padre;
  }
  throw new ErrorAuth(404, "Ese elemento no pertenece a la Biblioteca.");
}

// --- Busqueda ---------------------------------------------------------------------------------

/** Todas las carpetas bajo la raiz (BFS) -> id de la carpeta de primer nivel a la que pertenecen. */
let cacheArbol: { vence: number; carpetas: Map<string, string> } | null = null;
const MAX_CARPETAS = 3000;
const LOTE_PADRES = 40;
const CONSULTAS_PARALELAS = 8;

async function hijasDe(padres: string[], token: string): Promise<{ id: string; parents?: string[] }[]> {
  const cond = padres.map((p) => `'${escaparQ(p)}' in parents`).join(" or ");
  const salida: { id: string; parents?: string[] }[] = [];
  let pagina: string | undefined;
  do {
    const q = encodeURIComponent(`mimeType='${MIME_CARPETA}' and trashed=false and (${cond})`);
    const data = await driveGet<{ files?: { id: string; parents?: string[] }[]; nextPageToken?: string }>(
      `files?q=${q}&fields=nextPageToken,files(id,parents)&pageSize=1000&${TODAS_LAS_UNIDADES}${
        pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""
      }`,
      token
    );
    salida.push(...(data.files ?? []));
    pagina = data.nextPageToken;
  } while (pagina);
  return salida;
}

async function arbolCarpetas(token: string): Promise<{ carpetas: Map<string, string>; truncado: boolean }> {
  if (cacheArbol && cacheArbol.vence > Date.now()) {
    return { carpetas: cacheArbol.carpetas, truncado: cacheArbol.carpetas.size >= MAX_CARPETAS };
  }
  const primerNivel = await carpetasRaiz(token);
  const carpetas = new Map<string, string>(primerNivel.map((c) => [c.id, c.id]));
  let nivel = primerNivel.map((c) => c.id);
  while (nivel.length && carpetas.size < MAX_CARPETAS) {
    const lotes: string[][] = [];
    for (let i = 0; i < nivel.length; i += LOTE_PADRES) lotes.push(nivel.slice(i, i + LOTE_PADRES));
    const siguiente: string[] = [];
    for (let i = 0; i < lotes.length; i += CONSULTAS_PARALELAS) {
      const resultados = await Promise.all(lotes.slice(i, i + CONSULTAS_PARALELAS).map((l) => hijasDe(l, token)));
      for (const f of resultados.flat()) {
        if (carpetas.has(f.id)) continue;
        const top = carpetas.get(f.parents?.[0] ?? "");
        if (!top) continue;
        carpetas.set(f.id, top);
        siguiente.push(f.id);
      }
    }
    nivel = siguiente;
  }
  cacheArbol = { vence: Date.now() + 3 * 60 * 1000, carpetas };
  return { carpetas, truncado: carpetas.size >= MAX_CARPETAS };
}

function aSalida(f: ArchivoDrive, division?: string) {
  return {
    id: f.id,
    nombre: f.name,
    mimeType: f.mimeType,
    esCarpeta: f.mimeType === MIME_CARPETA,
    tamano: f.size ? Number(f.size) : null,
    modificado: f.modifiedTime ?? null,
    miniatura: Boolean(f.hasThumbnail),
    verEnDrive: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`,
    ...(division ? { division } : {}),
  };
}


// --- Destino estandar ---------------------------------------------------------------------------

interface Destino {
  tipo?: string;
  estado?: string;
  tema?: string;
  /** Solo con tema "producto": subcarpeta del producto (ej. ARPILLA 50X80). */
  producto?: string;
  anio?: number;
  mes?: number;
}

/** Nombre de producto seguro para carpeta: sin / \ ni control, espacios colapsados, MAYUSCULAS,
 * max 60. Vacio -> undefined. */
function limpiarProducto(valor: unknown): string | undefined {
  if (typeof valor !== "string") return undefined;
  const limpio = valor
    .replace(/[\u0000-\u001f\u007f/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, 60)
    .trim();
  return limpio || undefined;
}

const ES_ANIO = /^\d{4}$/;
const ES_MES = /^(\d{2}) (\S+)$/;

/** Ruta con Producto/<nombre>: devuelve <nombre> (si no es año ni mes). */
function productoEnRuta(ruta: string[]): string | undefined {
  const i = ruta.indexOf(TEMAS.find((t) => t.clave === "producto")!.nombre);
  const sig = i >= 0 ? ruta[i + 1] : undefined;
  return sig && !ES_ANIO.test(sig) && !ES_MES.test(sig) ? sig : undefined;
}

/** Nombres de carpeta desde la division hasta el destino, validando cada pieza. */
function nombresDestino(d: Destino): string[] {
  const tipo = TIPOS.find((t) => t.clave === d.tipo);
  if (!tipo) throw new ErrorAuth(400, "Tipo no valido.");
  const nombres = [tipo.nombre];
  if (tipo.estados) {
    const estado = tipo.estados.find((e) => e.clave === d.estado);
    if (!estado) throw new ErrorAuth(400, "Elige RAW o Editado.");
    nombres.push(estado.nombre);
    if (d.tema) {
      const tema = TEMAS.find((t) => t.clave === d.tema);
      if (!tema) throw new ErrorAuth(400, "Tema no valido.");
      nombres.push(tema.nombre);
      const producto = tema.clave === "producto" ? limpiarProducto(d.producto) : undefined;
      if (producto) nombres.push(producto);
    }
  }
  if (d.anio !== undefined || d.mes !== undefined) {
    const anio = Number(d.anio);
    const mes = Number(d.mes);
    const actual = new Date().getFullYear();
    if (!Number.isInteger(anio) || anio < 2000 || anio > actual + 1 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
      throw new ErrorAuth(400, "Año o mes no valido.");
    }
    nombres.push(String(anio), `${String(mes).padStart(2, "0")} ${MESES[mes - 1]}`);
  }
  return nombres;
}

/** Recorre/crea la ruta. `cache` (padre/nombre -> id) evita repetir busquedas dentro de una llamada. */
async function resolverDestino(divisionId: string, nombres: string[], token: string, cache = new Map<string, string>()) {
  let actual = divisionId;
  for (const n of nombres) {
    const clave = `${actual}/${n}`;
    let id = cache.get(clave);
    if (!id) {
      id = await obtenerOCrearCarpeta(n, actual, token);
      cache.set(clave, id);
    }
    actual = id;
  }
  return actual;
}

// --- Ordenar material existente -----------------------------------------------------------------

const LIMITE_PLAN = 1500;
const MAX_MOVER = 15;
const EXT_VIDEO = new Set(["mp4", "mov", "avi", "mkv", "m4v", "wmv", "webm", "mxf", "mts", "m2ts", "3gp"]);
const EXT_VIDEO_RAW = new Set(["mxf", "mts", "m2ts"]);
const EXT_FOTO = new Set(["jpg", "jpeg", "png", "heic", "heif", "webp", "gif", "tif", "tiff", "bmp"]);
const EXT_FOTO_RAW = new Set(["arw", "cr2", "cr3", "nef", "dng", "raf", "orf", "rw2"]);
const EXT_DISENO = new Set(["ai", "psd", "eps", "svg", "indd", "xd", "cdr", "fig", "sketch"]);
/** Nombres tal cual salen de camara: C0001.MP4 (Sony), DSC_..., MVI_..., GX01..., DJI_... */
const NOMBRE_CAMARA = /^(C\d{4}|DSC|_DSC|MVI_|IMG_\d|GH\d|GX\d|GOPR|DJI_|A\d{3}C\d{3}|MAH\d|PXL_|VID_\d)/i;

interface ArchivoOrden {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  createdTime?: string;
  modifiedTime?: string;
  imageMediaMetadata?: { time?: string };
}

function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

function temaDe(texto: string): string | undefined {
  if (/MAQUINA/.test(texto)) return "maquinaria";
  if (/PERSONAL|COLABORADOR|GENTE|EQUIPO DE TRABAJO|ENTREVISTA/.test(texto)) return "personal";
  if (/PRODUCTO/.test(texto)) return "producto";
  if (/PLANTA|NAVE|INSTALACION|BODEGA|ALMACEN/.test(texto)) return "planta";
  return undefined;
}

/** Tipo / estado / tema por extension, nombre de archivo y nombres de las carpetas donde esta. */
function clasificar(f: ArchivoOrden, carpetas: string[]): Omit<Destino, "anio" | "mes"> {
  const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase() : "";
  const ruta = normalizar(carpetas.join(" / "));
  const texto = `${ruta} / ${normalizar(f.name)}`;
  const tema = temaDe(texto);
  const pistaEditado = /EDITAD|EDICION|FINAL|EXPORT|MASTER|ENTREGA/.test(texto);
  const pistaRaw = /\bRAW\b|S-?LOG|BRUTO|CRUDO|ORIGINAL/.test(texto);

  const esVideo = EXT_VIDEO.has(ext) || f.mimeType.startsWith("video/");
  const esFoto = EXT_FOTO.has(ext) || EXT_FOTO_RAW.has(ext) || (f.mimeType.startsWith("image/") && !EXT_DISENO.has(ext));
  if (esVideo || esFoto) {
    const rawFijo = EXT_VIDEO_RAW.has(ext) || EXT_FOTO_RAW.has(ext);
    const estado = rawFijo || (!pistaEditado && (pistaRaw || NOMBRE_CAMARA.test(f.name))) ? "raw" : "editado";
    return { tipo: esVideo ? "videos" : "fotos", estado, tema };
  }
  if (EXT_DISENO.has(ext)) return { tipo: "disenos" };
  return { tipo: "documentos" };
}

/** Fecha de grabacion aproximada: EXIF de la foto si Drive lo leyo; si no, la mas vieja entre
 * creado y modificado (la subida web de Drive conserva la fecha del archivo original). */
function fechaDe(f: ArchivoOrden): { anio: number; mes: number } {
  const exif = f.imageMediaMetadata?.time?.match(/^(\d{4}):(\d{2}):\d{2}/);
  const anioActual = new Date().getFullYear();
  if (exif) {
    const anio = Number(exif[1]);
    const mes = Number(exif[2]);
    if (anio >= 2000 && anio <= anioActual && mes >= 1 && mes <= 12) return { anio, mes };
  }
  const fechas = [f.createdTime, f.modifiedTime]
    .map((x) => (x ? Date.parse(x) : NaN))
    .filter((x) => Number.isFinite(x) && new Date(x).getFullYear() >= 2000);
  const d = new Date(fechas.length ? Math.min(...fechas) : Date.now());
  return { anio: d.getFullYear(), mes: d.getMonth() + 1 };
}

interface Propuesta extends Destino {
  id: string;
  nombre: string;
  desde: string;
  hacia: string;
}

/** true si la ruta (desde la division) ya es un lugar final de la estructura:
 * Tipo[/Estado[/Tema]]/AAAA/MM MES, y el tipo coincide con el del archivo. */
function yaEstaEnSuLugar(ruta: string[], tipoArchivo: string | undefined): boolean {
  const tipo = TIPOS.find((t) => t.nombre === ruta[0]);
  if (!tipo || tipo.clave !== tipoArchivo) return false;
  let i = 1;
  if (tipo.estados) {
    if (!tipo.estados.some((e) => e.nombre === ruta[i])) return false;
    i++;
    if (TEMAS.some((t) => t.nombre === ruta[i])) {
      const esProducto = ruta[i] === TEMAS.find((t) => t.clave === "producto")!.nombre;
      i++;
      // Producto/<nombre del producto>/AAAA/MM MES tambien es lugar final.
      if (esProducto && ruta[i] !== undefined && !ES_ANIO.test(ruta[i])) i++;
    }
  }
  const mes = ruta[i + 1]?.match(/^(\d{2}) (\S+)$/);
  return (
    ruta.length === i + 2 &&
    /^\d{4}$/.test(ruta[i]) &&
    Boolean(mes) &&
    MESES[Number(mes![1]) - 1] === mes![2]
  );
}

/** Recorre la division (o solo una subcarpeta suya, `desde`) y propone destino para cada archivo
 * que no este ya en su lugar final (ver yaEstaEnSuLugar) — tambien lo que quedo suelto DENTRO de
 * Videos/Fotos/Diseños/Documentos (antes esas carpetas ni se recorrian y lo de adentro nunca se
 * ordenaba). `rutaInicial` = nombres desde la division hasta `desde`. */
async function planOrden(
  divisionId: string,
  token: string,
  desde: { id: string; rutaInicial: string[] } = { id: divisionId, rutaInicial: [] }
): Promise<{ items: Propuesta[]; truncado: boolean }> {
  const rutas = new Map<string, string[]>([[desde.id, desde.rutaInicial]]);
  let nivel = [desde.id];
  const items: Propuesta[] = [];
  let truncado = false;
  const campos = "nextPageToken,files(id,name,mimeType,parents,createdTime,modifiedTime,imageMediaMetadata(time))";

  while (nivel.length && !truncado) {
    const lotes: string[][] = [];
    for (let i = 0; i < nivel.length; i += LOTE_PADRES) lotes.push(nivel.slice(i, i + LOTE_PADRES));
    const siguiente: string[] = [];
    for (let i = 0; i < lotes.length; i += CONSULTAS_PARALELAS) {
      const resultados = await Promise.all(
        lotes.slice(i, i + CONSULTAS_PARALELAS).map(async (lote) => {
          const cond = lote.map((p) => `'${escaparQ(p)}' in parents`).join(" or ");
          const salida: ArchivoOrden[] = [];
          let pagina: string | undefined;
          do {
            const q = encodeURIComponent(`trashed=false and (${cond})`);
            const data = await driveGet<{ files?: ArchivoOrden[]; nextPageToken?: string }>(
              `files?q=${q}&fields=${campos}&pageSize=1000&${TODAS_LAS_UNIDADES}${
                pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""
              }`,
              token
            );
            salida.push(...(data.files ?? []));
            pagina = data.nextPageToken;
          } while (pagina);
          return salida;
        })
      );
      for (const f of resultados.flat()) {
        const padre = f.parents?.[0] ?? "";
        const rutaPadre = rutas.get(padre);
        if (!rutaPadre) continue;
        if (f.mimeType === MIME_CARPETA) {
          rutas.set(f.id, [...rutaPadre, f.name]);
          siguiente.push(f.id);
          continue;
        }
        if (f.mimeType.startsWith("application/vnd.google-apps.") && f.mimeType !== "application/vnd.google-apps.document"
          && f.mimeType !== "application/vnd.google-apps.spreadsheet" && f.mimeType !== "application/vnd.google-apps.presentation") {
          continue; // accesos directos, formularios, etc.: se quedan donde estan
        }
        if (items.length >= LIMITE_PLAN) {
          truncado = true;
          break;
        }
        // Lo que ya estaba dentro de Producto/<nombre> conserva su producto al ordenarse.
        const producto = productoEnRuta(rutaPadre);
        const clase = { ...clasificar(f, rutaPadre), ...(producto ? { tema: "producto", producto } : {}) };
        if (yaEstaEnSuLugar(rutaPadre, clase.tipo)) continue;
        const destino = { ...clase, ...fechaDe(f) };
        items.push({
          id: f.id,
          nombre: f.name,
          desde: rutaPadre.join(" / ") || "(suelto)",
          hacia: nombresDestino(destino).join(" / "),
          ...destino,
        });
      }
      if (truncado) break;
    }
    nivel = siguiente;
  }
  return { items, truncado };
}

// --- Handler ----------------------------------------------------------------------------------

function exigirRol(u: UsuarioFila, roles: Set<string>, mensaje: string) {
  if (!roles.has(u.rol)) throw new ErrorAuth(403, mensaje);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await manejarApi(req, res, async () => {
    const usuario = await requerirUsuario(req);
    let token: string;
    try {
      token = await tokenPropietarioDrive();
    } catch (err) {
      throw new ErrorAuth(500, err instanceof Error ? err.message : "No se pudo autenticar con Drive.");
    }

    if (req.method === "GET") {
      const accion = String(req.query.accion ?? "");

      if (accion === "divisiones") {
        const raiz = raizId();
        const todas = await carpetasRaiz(token);
        // "AV Control" la crea la primera subida de un entregable; aqui solo se muestra si existe.
        const proyectos = todas.find((c) => c.nombre === CARPETA_PROYECTOS);
        const catalogo = todas.find((c) => c.nombre === CARPETA_CATALOGO);
        res.status(200).json({
          proyectosId: proyectos?.id ?? null,
          catalogoId: catalogo?.id ?? null,
          raizId: raiz,
          raizUrl: `https://drive.google.com/drive/folders/${raiz}`,
          puedeSubir: ROLES_SUBEN.has(usuario.rol),
          puedeBorrar: ROLES_BORRAN.has(usuario.rol),
          tipos: TIPOS,
          temas: TEMAS,
          divisiones: todas
            .filter((c) => !esCarpetaEspecial(c.nombre))
            .map((c) => ({ clave: c.id, carpetaId: c.id, ...separarNumero(c.nombre) })),
        });
        return;
      }

      if (accion === "listar") {
        const carpeta = typeof req.query.carpeta === "string" ? req.query.carpeta : "";
        if (!carpeta) throw new ErrorAuth(400, "Falta carpeta.");
        const ruta = await rutaDentroDeRaiz(carpeta, token);
        const pagina = typeof req.query.pagina === "string" ? req.query.pagina : "";
        const q = encodeURIComponent(`'${escaparQ(carpeta)}' in parents and trashed=false`);
        const data = await driveGet<{ files?: ArchivoDrive[]; nextPageToken?: string }>(
          `files?q=${q}&fields=nextPageToken,files(${CAMPOS_ARCHIVO})&orderBy=folder,name&pageSize=100&${TODAS_LAS_UNIDADES}${
            pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""
          }`,
          token
        );
        // Las subcarpetas ya quedan validadas: su padre es `carpeta`, que esta dentro de la raiz.
        for (const f of data.files ?? []) {
          if (f.mimeType === MIME_CARPETA) rutasConocidas.set(f.id, [...ruta, { id: f.id, nombre: f.name }]);
        }
        res.status(200).json({
          ruta,
          items: (data.files ?? []).map((f) => aSalida(f)),
          siguientePagina: data.nextPageToken ?? null,
        });
        return;
      }

      // Fotos que ya estan en una carpeta (subidas a mano) para vincularlas a un entregable de
      // fotografia. Solo superadmin y solo carpetas de la Biblioteca (la cuenta de servicio las
      // puede leer, asi miniaturas y descargas funcionan sin hacer nada publico).
      if (accion === "imagenes") {
        if (usuario.rol !== "superadmin") throw new ErrorAuth(403, "Solo superadmin puede vincular carpetas.");
        const carpeta = typeof req.query.carpeta === "string" ? req.query.carpeta : "";
        if (!/^[\w-]{10,100}$/.test(carpeta)) throw new ErrorAuth(400, "Carpeta no valida.");
        const ruta = await rutaDentroDeRaiz(carpeta, token);
        const meta = await driveGet<{ mimeType: string }>(
          `files/${encodeURIComponent(carpeta)}?fields=mimeType&supportsAllDrives=true`,
          token
        );
        if (meta.mimeType !== MIME_CARPETA) throw new ErrorAuth(400, "Eso no es una carpeta.");
        // Recorre tambien las subcarpetas (fotos repartidas en varias carpetas dentro de la elegida).
        const imagenes: { id: string; nombre: string }[] = [];
        const pendientes: { id: string; prefijo: string }[] = [{ id: carpeta, prefijo: "" }];
        let revisadas = 0;
        while (pendientes.length > 0 && revisadas < 300 && imagenes.length < 2000) {
          const actual = pendientes.shift()!;
          revisadas++;
          let pagina: string | undefined;
          do {
            const q = encodeURIComponent(`'${escaparQ(actual.id)}' in parents and trashed=false`);
            const data = await driveGet<{ files?: { id: string; name: string; mimeType: string }[]; nextPageToken?: string }>(
              `files?q=${q}&fields=nextPageToken,files(id,name,mimeType)&orderBy=name&pageSize=1000&${TODAS_LAS_UNIDADES}${
                pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""
              }`,
              token
            );
            for (const f of data.files ?? []) {
              if (f.mimeType === MIME_CARPETA) {
                pendientes.push({ id: f.id, prefijo: `${actual.prefijo}${f.name}/` });
                continue;
              }
              const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase() : "";
              if (f.mimeType.startsWith("image/") || EXT_FOTO.has(ext) || EXT_FOTO_RAW.has(ext)) {
                imagenes.push({ id: f.id, nombre: `${actual.prefijo}${f.name}` });
              }
            }
            pagina = data.nextPageToken;
          } while (pagina && imagenes.length < 2000);
        }
        imagenes.sort((x, y) => x.nombre.localeCompare(y.nombre, "es", { numeric: true }));
        res.status(200).json({ ruta, imagenes: imagenes.slice(0, 2000) });
        return;
      }

      // Productos ya usados en la division (subcarpetas de cualquier .../Producto): sugerencias
      // al subir, asi no se crean "ARPILLA" y "ARPILLAS" por separado.
      if (accion === "productos") {
        const division = (await carpetasRaiz(token)).find((c) => c.id === String(req.query.division ?? ""));
        if (!division) throw new ErrorAuth(400, "Carpeta no valida.");
        const temaProducto = TEMAS.find((t) => t.clave === "producto")!.nombre;
        const rutas = TIPOS.flatMap((t) => (t.estados ?? []).map((e) => [t.nombre, e.nombre, temaProducto]));
        const nombres = new Set<string>();
        const catalogo = (await carpetasRaiz(token)).find((c) => c.nombre === CARPETA_CATALOGO);
        if (catalogo) {
          const enCatalogo = await buscarCarpeta(division.nombre, catalogo.id, token);
          if (enCatalogo) {
            const q = encodeURIComponent(`'${escaparQ(enCatalogo)}' in parents and mimeType='${MIME_CARPETA}' and trashed=false`);
            const data = await driveGet<{ files?: { name: string }[] }>(
              `files?q=${q}&fields=files(name)&pageSize=200&${TODAS_LAS_UNIDADES}`,
              token
            );
            for (const f of data.files ?? []) nombres.add(f.name);
          }
        }
        await Promise.all(
          rutas.map(async (ruta) => {
            let actual: string | null = division.id;
            for (const n of ruta) {
              actual = actual ? await buscarCarpeta(n, actual, token) : null;
            }
            if (!actual) return;
            const q = encodeURIComponent(`'${escaparQ(actual)}' in parents and mimeType='${MIME_CARPETA}' and trashed=false`);
            const data = await driveGet<{ files?: { name: string }[] }>(
              `files?q=${q}&fields=files(name)&pageSize=200&${TODAS_LAS_UNIDADES}`,
              token
            );
            for (const f of data.files ?? []) if (!ES_ANIO.test(f.name)) nombres.add(f.name);
          })
        );
        res.status(200).json({ productos: [...nombres].sort((a, b) => a.localeCompare(b, "es")) });
        return;
      }

      if (accion === "buscar") {
        const texto = String(req.query.q ?? "").trim().slice(0, 80);
        if (texto.length < 2) {
          res.status(200).json({ items: [] });
          return;
        }
        const { carpetas, truncado } = await arbolCarpetas(token);
        const ids = [...carpetas.keys()];
        const resultados: ReturnType<typeof aSalida>[] = [];
        const lotes: string[][] = [];
        for (let i = 0; i < ids.length; i += LOTE_PADRES) lotes.push(ids.slice(i, i + LOTE_PADRES));
        for (let i = 0; i < lotes.length && resultados.length < 100; i += CONSULTAS_PARALELAS) {
          const paginas = await Promise.all(
            lotes.slice(i, i + CONSULTAS_PARALELAS).map((lote) => {
              const padres = lote.map((p) => `'${escaparQ(p)}' in parents`).join(" or ");
              const q = encodeURIComponent(
                `name contains '${escaparQ(texto)}' and trashed=false and mimeType!='${MIME_CARPETA}' and (${padres})`
              );
              return driveGet<{ files?: ArchivoDrive[] }>(
                `files?q=${q}&fields=files(${CAMPOS_ARCHIVO})&pageSize=100&${TODAS_LAS_UNIDADES}`,
                token
              );
            })
          );
          for (const data of paginas) {
            for (const f of data.files ?? []) resultados.push(aSalida(f, carpetas.get(f.parents?.[0] ?? "")));
          }
        }
        res.status(200).json({ items: resultados.slice(0, 100), truncado });
        return;
      }

      throw new ErrorAuth(400, "Accion no valida.");
    }

    if (req.method === "POST") {
      const body = cuerpoJson<{
        accion?: string;
        division?: string;
        tipo?: string;
        estado?: string;
        tema?: string;
        producto?: string;
        catalogo?: boolean;
        anio?: number;
        mes?: number;
        id?: string;
        desde?: string;
        items?: ({ id?: string } & Destino)[];
      }>(req);

      if (body.accion === "carpetaTipo") {
        exigirRol(usuario, ROLES_SUBEN, "Tu rol no puede subir material a la Biblioteca.");
        cacheRaiz = null;
        const division = (await carpetasRaiz(token)).find((c) => c.id === body.division);
        if (!division) throw new ErrorAuth(400, "Carpeta no valida.");
        if (body.catalogo) {
          if (esCarpetaEspecial(division.nombre)) throw new ErrorAuth(400, "Elige una division.");
          const producto = limpiarProducto(body.producto);
          const catalogoId = await obtenerOCrearCarpeta(CARPETA_CATALOGO, raizId(), token);
          const carpetaId = await resolverDestino(catalogoId, [division.nombre, ...(producto ? [producto] : [])], token);
          cacheRaiz = null;
          cacheArbol = null;
          res.status(200).json({ carpetaId });
          return;
        }
        const carpetaId = await resolverDestino(division.id, nombresDestino(body), token);
        cacheArbol = null;
        res.status(200).json({ carpetaId });
        return;
      }

      if (body.accion === "planOrden") {
        exigirRol(usuario, ROLES_BORRAN, "Solo superadmin o lider audiovisual pueden ordenar.");
        cacheRaiz = null;
        const division = (await carpetasRaiz(token)).find((c) => c.id === body.division);
        if (!division || esCarpetaEspecial(division.nombre)) throw new ErrorAuth(400, "Carpeta no valida.");
        // Ordenar solo una subcarpeta: tiene que vivir dentro de ESTA division.
        let desde: { id: string; rutaInicial: string[] } | undefined;
        if (body.desde && body.desde !== division.id) {
          const ruta = await rutaDentroDeRaiz(body.desde, token);
          if (ruta[1]?.id !== division.id) throw new ErrorAuth(400, "Esa carpeta no es de esta division.");
          desde = { id: body.desde, rutaInicial: ruta.slice(2).map((x) => x.nombre) };
        }
        res.status(200).json(await planOrden(division.id, token, desde));
        return;
      }

      // Subir directo a la carpeta abierta (fuera de la estructura estandar): se valida que sea
      // una carpeta de la Biblioteca — el cliente no puede mandar cualquier id de Drive.
      if (body.accion === "carpetaAqui") {
        exigirRol(usuario, ROLES_SUBEN, "Tu rol no puede subir material a la Biblioteca.");
        if (!body.id) throw new ErrorAuth(400, "Falta carpeta.");
        const meta = await driveGet<{ mimeType: string }>(
          `files/${encodeURIComponent(body.id)}?fields=mimeType&supportsAllDrives=true`,
          token
        ).catch(() => {
          throw new ErrorAuth(404, "Carpeta no encontrada en Drive.");
        });
        if (meta.mimeType !== MIME_CARPETA) throw new ErrorAuth(400, "No es una carpeta.");
        await rutaDentroDeRaiz(body.id, token);
        res.status(200).json({ carpetaId: body.id });
        return;
      }

      if (body.accion === "moverOrden") {
        exigirRol(usuario, ROLES_BORRAN, "Solo superadmin o lider audiovisual pueden ordenar.");
        const division = (await carpetasRaiz(token)).find((c) => c.id === body.division);
        if (!division || esCarpetaEspecial(division.nombre)) throw new ErrorAuth(400, "Carpeta no valida.");
        const items = Array.isArray(body.items) ? body.items.slice(0, MAX_MOVER) : [];
        const cache = new Map<string, string>();
        const resultados: { id: string; ok: boolean; error?: string }[] = [];
        for (const it of items) {
          try {
            if (typeof it?.id !== "string" || !it.id) throw new Error("id no valido");
            const nombres = nombresDestino(it);
            const meta = await driveGet<{ parents?: string[]; mimeType: string }>(
              `files/${encodeURIComponent(it.id)}?fields=parents,mimeType&supportsAllDrives=true`,
              token
            );
            if (meta.mimeType === MIME_CARPETA) throw new Error("es carpeta");
            const padre = meta.parents?.[0];
            if (!padre) throw new Error("sin carpeta");
            const ruta = await rutaDentroDeRaiz(padre, token).catch(() => null);
            if (ruta?.[1]?.id !== division.id) throw new Error("no pertenece a esta carpeta");
            const destino = await resolverDestino(division.id, nombres, token, cache);
            if (destino !== padre) {
              const r = await fetch(
                `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(it.id)}?addParents=${encodeURIComponent(
                  destino
                )}&removeParents=${encodeURIComponent(padre)}&supportsAllDrives=true&fields=id`,
                { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" }
              );
              if (!r.ok) throw new Error(r.status === 403 ? "Drive no dio permiso de mover" : `Drive respondio ${r.status}`);
            }
            resultados.push({ id: it.id, ok: true });
          } catch (err) {
            resultados.push({ id: String(it?.id ?? ""), ok: false, error: err instanceof Error ? err.message : "error" });
          }
        }
        cacheArbol = null;
        res.status(200).json({ resultados });
        return;
      }

      if (body.accion === "crearEstructura") {
        exigirRol(usuario, ROLES_BORRAN, "Solo superadmin o lider audiovisual pueden crear la estructura.");
        cacheRaiz = null;
        const division = (await carpetasRaiz(token)).find((c) => c.id === body.division);
        if (!division || esCarpetaEspecial(division.nombre)) throw new ErrorAuth(400, "Carpeta no valida.");
        await crearEstructura(division.id, token);
        cacheArbol = null;
        res.status(200).json({ ok: true });
        return;
      }

      if (body.accion === "borrar") {
        exigirRol(usuario, ROLES_BORRAN, "Solo superadmin o lider audiovisual pueden borrar de la Biblioteca.");
        if (!body.id) throw new ErrorAuth(400, "Falta id.");
        const meta = await driveGet<{ parents?: string[]; mimeType: string }>(
          `files/${encodeURIComponent(body.id)}?fields=parents,mimeType&supportsAllDrives=true`,
          token
        ).catch(() => {
          throw new ErrorAuth(404, "Archivo no encontrado en Drive.");
        });
        if (meta.mimeType === MIME_CARPETA) throw new ErrorAuth(400, "Desde la app solo se borran archivos, no carpetas.");
        const padre = meta.parents?.[0];
        if (!padre) throw new ErrorAuth(404, "Ese elemento no pertenece a la Biblioteca.");
        await rutaDentroDeRaiz(padre, token);
        const r = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(body.id)}?supportsAllDrives=true`,
          {
            method: "PATCH",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ trashed: true }),
          }
        );
        if (!r.ok) throw new ErrorAuth(r.status === 403 ? 403 : 502, "Drive no dejo mandar el archivo a la papelera.");
        res.status(200).json({ ok: true });
        return;
      }

      throw new ErrorAuth(400, "Accion no valida.");
    }

    res.status(405).json({ error: "Metodo no permitido." });
  });
}
