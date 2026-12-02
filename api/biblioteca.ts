import type { VercelRequest, VercelResponse } from "@vercel/node";
import { manejarApi, cuerpoJson } from "./_shared/http.js";
import { requerirUsuario, type UsuarioFila } from "./_shared/authz.js";
import { ErrorAuth } from "./_shared/session.js";
import { tokenPropietarioDrive, driveGet, escaparQ, TODAS_LAS_UNIDADES } from "./_shared/driveOwner.js";

/**
 * Biblioteca de material por division (Arpilla, Cuerda, Rafia...). Fuente unica: una carpeta de
 * Drive (`BIBLIOTECA_DRIVE_FOLDER_ID`) que la app ordena sola:
 *
 *   <raiz>/02 CUERDA/Videos|Fotos|Diseños|Documentos/...
 *
 * Todo pasa por la cuenta central (OAuth del dueño, scope drive completo). La raiz tiene que
 * estar compartida como EDITOR con esa cuenta (listar + subir) y como LECTOR con la cuenta de
 * servicio (la usan /api/drive-video y /api/drive-thumbnail para ver y descargar).
 *
 * Toda carpeta/archivo que se pide se valida contra la raiz (subiendo por `parents`) — sin eso
 * cualquier usuario podria listar o borrar cualquier cosa del Drive de la cuenta central.
 *
 * GET  ?accion=divisiones                  -> divisiones + tipos (crea carpetas faltantes)
 * GET  ?accion=listar&carpeta=ID[&pagina=] -> contenido de una carpeta + ruta (breadcrumb)
 * GET  ?accion=buscar&q=texto              -> archivos por nombre en toda la biblioteca
 * POST {accion:"carpetaTipo", division, tipo} -> id de carpeta destino para subir
 * POST {accion:"borrar", id}               -> manda a papelera (solo superadmin / lider)
 */

const DIVISIONES = [
  { clave: "arpilla", numero: "01", nombre: "Arpilla" },
  { clave: "cuerda", numero: "02", nombre: "Cuerda" },
  { clave: "rafia", numero: "03", nombre: "Rafia" },
  { clave: "empaque-flexible", numero: "04", nombre: "Empaque Flexible" },
  { clave: "saco", numero: "05", nombre: "Saco" },
  { clave: "stretch-film", numero: "06", nombre: "Stretch Film" },
  { clave: "esquinero", numero: "07", nombre: "Esquinero" },
  { clave: "naturizable", numero: "08", nombre: "Naturizable" },
  { clave: "bolsas", numero: "09", nombre: "Bolsas" },
  { clave: "acolchado", numero: "10", nombre: "Acolchado" },
] as const;

const TIPOS = [
  { clave: "videos", nombre: "Videos" },
  { clave: "fotos", nombre: "Fotos" },
  { clave: "disenos", nombre: "Diseños" },
  { clave: "documentos", nombre: "Documentos" },
] as const;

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

function nombreCarpetaDivision(d: (typeof DIVISIONES)[number]): string {
  return `${d.numero} ${d.nombre.toUpperCase()}`;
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

/** carpetaId por division — se llena una vez por instancia de la funcion. */
let cacheDivisiones: { raiz: string; ids: Record<string, string> } | null = null;

async function idsDivisiones(token: string): Promise<Record<string, string>> {
  const raiz = raizId();
  if (cacheDivisiones?.raiz === raiz) return cacheDivisiones.ids;
  const ids: Record<string, string> = {};
  // En serie, no en paralelo: con dos busquedas simultaneas sobre una raiz vacia se crearian
  // carpetas duplicadas con el mismo nombre.
  for (const d of DIVISIONES) {
    ids[d.clave] = await obtenerOCrearCarpeta(nombreCarpetaDivision(d), raiz, token);
  }
  cacheDivisiones = { raiz, ids };
  return ids;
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

/** Todas las carpetas bajo la raiz (BFS) -> clave de division a la que pertenecen. */
let cacheArbol: { vence: number; carpetas: Map<string, string> } | null = null;
const MAX_CARPETAS = 400;

async function arbolCarpetas(token: string): Promise<Map<string, string>> {
  if (cacheArbol && cacheArbol.vence > Date.now()) return cacheArbol.carpetas;
  const ids = await idsDivisiones(token);
  // Solo divisiones + "AV Control" (entregables), NO toda la raiz: la raiz puede ser una carpeta
  // grande del equipo (ej. "05 PRODUCCIÓN") con cientos de subcarpetas ajenas a la biblioteca.
  // "" = fuera de division.
  const carpetas = new Map<string, string>(Object.entries(ids).map(([clave, id]) => [id, clave]));
  const proyectos = await buscarCarpeta("AV Control", raizId(), token);
  if (proyectos) carpetas.set(proyectos, "");
  let nivel: string[] = [...carpetas.keys()];
  while (nivel.length && carpetas.size < MAX_CARPETAS) {
    const siguiente: string[] = [];
    for (let i = 0; i < nivel.length; i += 30) {
      const lote = nivel.slice(i, i + 30);
      const padres = lote.map((p) => `'${escaparQ(p)}' in parents`).join(" or ");
      let pagina: string | undefined;
      do {
        const q = encodeURIComponent(`mimeType='${MIME_CARPETA}' and trashed=false and (${padres})`);
        const data = await driveGet<{ files?: { id: string; parents?: string[] }[]; nextPageToken?: string }>(
          `files?q=${q}&fields=nextPageToken,files(id,parents)&pageSize=1000&${TODAS_LAS_UNIDADES}${
            pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""
          }`,
          token
        );
        for (const f of data.files ?? []) {
          if (carpetas.has(f.id)) continue;
          const padre = f.parents?.[0] ?? "";
          if (!carpetas.has(padre)) continue;
          carpetas.set(f.id, carpetas.get(padre) ?? "");
          siguiente.push(f.id);
        }
        pagina = data.nextPageToken;
      } while (pagina);
    }
    nivel = siguiente;
  }
  cacheArbol = { vence: Date.now() + 2 * 60 * 1000, carpetas };
  return carpetas;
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
        const ids = await idsDivisiones(token);
        const raiz = raizId();
        // Solo buscar, no crear: la crea la primera subida de un entregable.
        const proyectosId = await buscarCarpeta("AV Control", raiz, token);
        res.status(200).json({
          proyectosId,
          raizId: raiz,
          raizUrl: `https://drive.google.com/drive/folders/${raiz}`,
          puedeSubir: ROLES_SUBEN.has(usuario.rol),
          puedeBorrar: ROLES_BORRAN.has(usuario.rol),
          tipos: TIPOS,
          divisiones: DIVISIONES.map((d) => ({ ...d, carpetaId: ids[d.clave] })),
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
        const carpetas = await arbolCarpetas(token);
        const ids = [...carpetas.keys()];
        const resultados: ReturnType<typeof aSalida>[] = [];
        for (let i = 0; i < ids.length && resultados.length < 100; i += 30) {
          const padres = ids.slice(i, i + 30).map((p) => `'${escaparQ(p)}' in parents`).join(" or ");
          const q = encodeURIComponent(
            `name contains '${escaparQ(texto)}' and trashed=false and mimeType!='${MIME_CARPETA}' and (${padres})`
          );
          const data = await driveGet<{ files?: ArchivoDrive[] }>(
            `files?q=${q}&fields=files(${CAMPOS_ARCHIVO})&pageSize=100&${TODAS_LAS_UNIDADES}`,
            token
          );
          for (const f of data.files ?? []) resultados.push(aSalida(f, carpetas.get(f.parents?.[0] ?? "") || undefined));
        }
        res.status(200).json({ items: resultados.slice(0, 100), truncado: carpetas.size >= MAX_CARPETAS });
        return;
      }

      throw new ErrorAuth(400, "Accion no valida.");
    }

    if (req.method === "POST") {
      const body = cuerpoJson<{ accion?: string; division?: string; tipo?: string; id?: string }>(req);

      if (body.accion === "carpetaTipo") {
        exigirRol(usuario, ROLES_SUBEN, "Tu rol no puede subir material a la Biblioteca.");
        const division = DIVISIONES.find((d) => d.clave === body.division);
        const tipo = TIPOS.find((t) => t.clave === body.tipo);
        if (!division || !tipo) throw new ErrorAuth(400, "Division o tipo no valido.");
        const ids = await idsDivisiones(token);
        const carpetaId = await obtenerOCrearCarpeta(tipo.nombre, ids[division.clave], token);
        cacheArbol = null;
        res.status(200).json({ carpetaId });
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
