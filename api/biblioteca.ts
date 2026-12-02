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
        res.status(200).json({
          proyectosId: proyectos?.id ?? null,
          raizId: raiz,
          raizUrl: `https://drive.google.com/drive/folders/${raiz}`,
          puedeSubir: ROLES_SUBEN.has(usuario.rol),
          puedeBorrar: ROLES_BORRAN.has(usuario.rol),
          tipos: TIPOS,
          temas: TEMAS,
          divisiones: todas
            .filter((c) => c.id !== proyectos?.id)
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
        anio?: number;
        mes?: number;
        id?: string;
      }>(req);

      if (body.accion === "carpetaTipo") {
        exigirRol(usuario, ROLES_SUBEN, "Tu rol no puede subir material a la Biblioteca.");
        cacheRaiz = null;
        const division = (await carpetasRaiz(token)).find((c) => c.id === body.division);
        const tipo = TIPOS.find((t) => t.clave === body.tipo);
        if (!division || !tipo) throw new ErrorAuth(400, "Carpeta o tipo no valido.");
        let carpetaId = await obtenerOCrearCarpeta(tipo.nombre, division.id, token);
        if (tipo.estados) {
          const estado = tipo.estados.find((e) => e.clave === body.estado);
          if (!estado) throw new ErrorAuth(400, "Elige RAW o Editado.");
          carpetaId = await obtenerOCrearCarpeta(estado.nombre, carpetaId, token);
          if (body.tema) {
            const tema = TEMAS.find((t) => t.clave === body.tema);
            if (!tema) throw new ErrorAuth(400, "Tema no valido.");
            carpetaId = await obtenerOCrearCarpeta(tema.nombre, carpetaId, token);
          }
        }
        if (body.anio !== undefined || body.mes !== undefined) {
          const anio = Number(body.anio);
          const mes = Number(body.mes);
          const actual = new Date().getFullYear();
          if (!Number.isInteger(anio) || anio < 2000 || anio > actual + 1 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
            throw new ErrorAuth(400, "Año o mes no valido.");
          }
          carpetaId = await obtenerOCrearCarpeta(String(anio), carpetaId, token);
          carpetaId = await obtenerOCrearCarpeta(`${String(mes).padStart(2, "0")} ${MESES[mes - 1]}`, carpetaId, token);
        }
        cacheArbol = null;
        res.status(200).json({ carpetaId });
        return;
      }

      if (body.accion === "crearEstructura") {
        exigirRol(usuario, ROLES_BORRAN, "Solo superadmin o lider audiovisual pueden crear la estructura.");
        cacheRaiz = null;
        const division = (await carpetasRaiz(token)).find((c) => c.id === body.division);
        if (!division || division.nombre === CARPETA_PROYECTOS) throw new ErrorAuth(400, "Carpeta no valida.");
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
