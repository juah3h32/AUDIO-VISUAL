import type { VercelRequest, VercelResponse } from "@vercel/node";
import { db, parseJsonArray, parseBool } from "../_shared/turso.js";
import { requerirUsuario, puedeAsignarEntregables, esSuperadmin, esLiderAudiovisual, esAprobadorDepartamental, esGestorRequisiciones, esRevisorAcotado, SQL_PROYECTOS_DEL_REVISOR, type UsuarioFila } from "../_shared/authz.js";
import { manejarApi, cuerpoJson } from "../_shared/http.js";
import { ErrorAuth } from "../_shared/session.js";
import { nuevoId } from "../_shared/ids.js";

const COLUMNAS: Record<string, string> = {
  proyectoId: "proyecto_id", marcaId: "marca_id", nombre: "nombre", prioridad: "prioridad", tipo: "tipo", formato: "formato",
  orientacionVideo: "orientacion_video", resolucion: "resolucion", duracion: "duracion",
  responsableId: "responsable_id", fechaCompromiso: "fecha_compromiso", version: "version", estado: "estado",
  urlRevision: "url_revision", urlFinal: "url_final", orientacionVideoAlt: "orientacion_video_alt",
  urlRevisionAlt: "url_revision_alt", urlFinalAlt: "url_final_alt", carpetaFotosUrl: "carpeta_fotos_url",
  guionId: "guion_id", dialogoTexto: "dialogo_texto", aprobadorId: "aprobador_id", creadoEn: "creado_en",
  fechaEnviado: "fecha_enviado", fechaEntregado: "fecha_entregado",
  fechaAprobado: "fecha_aprobado", urlPaginaWeb: "url_pagina_web", esDemo: "es_demo",
  sinGuion: "sin_guion", indicaciones: "indicaciones",
  descartadoEn: "descartado_en", motivoDescarte: "motivo_descarte",
};
/** Lectura de entregables + `fecha_correcciones`: la observacion mas reciente de quien revisa
 * (solo superadmin/community/aprobador comentan). Sirve para ubicar una correccion en la semana
 * en que se PIDIO, no en la de su fecha de entrega original. Usa idx_entregables_comentarios_entregable. */
const SELECT_ENTREGABLES = `SELECT e.*, (SELECT MAX(c.creado_en) FROM entregables_comentarios c WHERE c.entregable_id = e.id) AS fecha_correcciones FROM entregables e`;

const COLUMNAS_JSON: Record<string, string> = {
  fotos: "fotos",
  fotosParaBorrar: "fotos_para_borrar",
  materialesApoyo: "materiales_apoyo",
  archivosDiseno: "archivos_diseno",
  fotosSinFondo: "fotos_sin_fondo",
  portadas: "portadas",
  guionPdf: "guion_pdf",
  checklist: "checklist",
  revisoresIds: "revisores_ids",
};

/** `destino_catalogo` = {division, producto?}: las fotos de este entregable van a
 * Catálogo/<division>/<producto> de la Biblioteca. Se limpia aqui (no se confia en el cliente). */
function limpiarDestinoCatalogo(valor: unknown): string | null {
  if (!valor || typeof valor !== "object") return null;
  const v = valor as { division?: unknown; producto?: unknown };
  if (typeof v.division !== "string" || !/^[\w-]{10,100}$/.test(v.division)) return null;
  const producto =
    typeof v.producto === "string"
      ? v.producto.replace(/[\u0000-\u001f\u007f/\\]/g, " ").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 60).trim()
      : "";
  return JSON.stringify({ division: v.division, ...(producto ? { producto } : {}) });
}

function parseDestinoCatalogo(valor: unknown): { division: string; producto?: string } | undefined {
  if (typeof valor !== "string" || !valor) return undefined;
  try {
    const p = JSON.parse(valor);
    return p && typeof p.division === "string" ? p : undefined;
  } catch {
    return undefined;
  }
}

/** `guion_pdf` guarda UN objeto ({id,nombre,url,fileId}), no un string suelto. */
function parseGuionPdf(valor: unknown): { id: string; nombre: string; url: string; fileId?: string } | undefined {
  if (typeof valor !== "string" || !valor) return undefined;
  try {
    const parsed = JSON.parse(valor);
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** `ultima_actividad` guarda UN objeto ({tipo,porId,en}) — mismo patron que `guion_pdf`. */
function parseUltimaActividad(
  valor: unknown
): { tipo: "nuevo" | "correccion" | "actualizacion"; porId: string; en: string } | undefined {
  if (typeof valor !== "string" || !valor) return undefined;
  try {
    const parsed = JSON.parse(valor);
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** `materiales_apoyo` guarda objetos ({id,nombre,url,fileId,esCarpeta}), no strings sueltos como
 * `fotos` — `parseJsonArray` (tipada a string[]) no sirve aqui. */
function parseMaterialesApoyo(
  valor: unknown
): { id: string; nombre: string; url: string; fileId?: string; esCarpeta?: boolean; tipo?: string }[] | undefined {
  if (typeof valor !== "string" || !valor) return undefined;
  try {
    const parsed = JSON.parse(valor);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

type ArchivoDisenoFila = { id: string; nombre: string; url: string; fileId?: string; subtipo: "editable" | "pdf_final" | "logo" };

/** Mismo patron que `parseMaterialesApoyo` — objetos etiquetados, no strings sueltos. */
function parseArchivosDiseno(valor: unknown): ArchivoDisenoFila[] | undefined {
  if (typeof valor !== "string" || !valor) return undefined;
  try {
    const parsed = JSON.parse(valor);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

type ChecklistItemFila = { id: string; texto: string; hecho: boolean };

/** Mismo patron que `parseMaterialesApoyo` — objetos etiquetados, no strings sueltos. */
function parseChecklist(valor: unknown): ChecklistItemFila[] | undefined {
  if (typeof valor !== "string" || !valor) return undefined;
  try {
    const parsed = JSON.parse(valor);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** El responsable solo puede marcar/desmarcar `hecho` de items YA EXISTENTES — nunca agregar,
 * redactar ni borrar (ver comentario de `checklist` en puedeActualizar). */
function checklistEsSoloToggle(actual: ChecklistItemFila[], nuevo: unknown): boolean {
  if (!Array.isArray(nuevo) || nuevo.length !== actual.length) return false;
  return actual.every((item, i) => {
    const n = nuevo[i];
    return n && typeof n === "object" && n.id === item.id && n.texto === item.texto;
  });
}

function filaAEntregable(f: Record<string, unknown>) {
  return {
    id: String(f.id),
    proyectoId: f.proyecto_id ? String(f.proyecto_id) : undefined,
    marcaId: f.marca_id ? String(f.marca_id) : undefined,
    nombre: String(f.nombre),
    prioridad: f.prioridad ? String(f.prioridad) : undefined,
    tipo: String(f.tipo),
    formato: f.formato ? String(f.formato) : undefined,
    orientacionVideo: f.orientacion_video ? String(f.orientacion_video) : undefined,
    resolucion: f.resolucion ? String(f.resolucion) : undefined,
    duracion: f.duracion ? String(f.duracion) : undefined,
    responsableId: String(f.responsable_id),
    fechaCompromiso: String(f.fecha_compromiso),
    version: String(f.version),
    estado: String(f.estado),
    urlRevision: f.url_revision ? String(f.url_revision) : undefined,
    urlFinal: f.url_final ? String(f.url_final) : undefined,
    orientacionVideoAlt: f.orientacion_video_alt ? String(f.orientacion_video_alt) : undefined,
    urlRevisionAlt: f.url_revision_alt ? String(f.url_revision_alt) : undefined,
    urlFinalAlt: f.url_final_alt ? String(f.url_final_alt) : undefined,
    fotos: f.fotos ? parseJsonArray(f.fotos) : undefined,
    carpetaFotosUrl: f.carpeta_fotos_url ? String(f.carpeta_fotos_url) : undefined,
    fotosParaBorrar: f.fotos_para_borrar ? parseJsonArray(f.fotos_para_borrar) : undefined,
    fotosSinFondo: f.fotos_sin_fondo ? parseJsonArray(f.fotos_sin_fondo) : undefined,
    portadas: f.portadas ? parseJsonArray(f.portadas) : undefined,
    guionId: f.guion_id ? String(f.guion_id) : undefined,
    dialogoTexto: f.dialogo_texto ? String(f.dialogo_texto) : undefined,
    materialesApoyo: parseMaterialesApoyo(f.materiales_apoyo),
    guionPdf: parseGuionPdf(f.guion_pdf),
    destinoCatalogo: parseDestinoCatalogo(f.destino_catalogo),
    urlPaginaWeb: f.url_pagina_web ? String(f.url_pagina_web) : undefined,
    archivosDiseno: parseArchivosDiseno(f.archivos_diseno),
    checklist: parseChecklist(f.checklist),
    sinGuion: parseBool(f.sin_guion),
    indicaciones: f.indicaciones ? String(f.indicaciones) : undefined,
    aprobadorId: f.aprobador_id ? String(f.aprobador_id) : undefined,
    creadoEn: String(f.creado_en),
    fechaEnviado: f.fecha_enviado ? String(f.fecha_enviado) : undefined,
    fechaEntregado: f.fecha_entregado ? String(f.fecha_entregado) : undefined,
    fechaAprobado: f.fecha_aprobado ? String(f.fecha_aprobado) : undefined,
    esDemo: parseBool(f.es_demo),
    ultimaActividad: parseUltimaActividad(f.ultima_actividad),
    revisoresIds: f.revisores_ids ? parseJsonArray(f.revisores_ids) : [],
    descartadoEn: f.descartado_en ? String(f.descartado_en) : undefined,
    motivoDescarte: f.motivo_descarte ? String(f.motivo_descarte) : undefined,
    fechaCorrecciones:
      String(f.estado) === "correcciones" && f.fecha_correcciones ? String(f.fecha_correcciones) : undefined,
  };
}

function filaAComentario(f: Record<string, unknown>) {
  return {
    id: String(f.id),
    autorId: String(f.autor_id),
    autorNombre: String(f.autor_nombre),
    texto: String(f.texto),
    momento: f.momento ? String(f.momento) : undefined,
    fotosRef: parseFotosRef(f.fotos_ref),
    creadoEn: String(f.creado_en),
    corregido: parseBool(f.corregido),
  };
}

/** URLs de las fotos a las que se amarra una observacion de fotografia (JSON). Sin valor =
 * observacion vieja, solo con "Foto N" en `momento`. */
function parseFotosRef(v: unknown): string[] | undefined {
  if (typeof v !== "string" || !v) return undefined;
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : undefined;
  } catch {
    return undefined;
  }
}

/** Identidad de una foto: fileId de Drive (el mismo archivo puede llegar con distinto formato
 * de link) o la URL tal cual. Mismo criterio que `claveFoto` del cliente. */
function claveFoto(url: string): string {
  const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : url;
}

function limpiarFotosRef(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const limpio = v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length < 2048).slice(0, 500);
  return limpio.length > 0 ? limpio : null;
}

/** Portado 1:1 de la regla `entregables.update` de firestore.rules. */
function puedeActualizar(
  usuario: UsuarioFila,
  actual: { estado: string; responsableId: string; checklist: ChecklistItemFila[] },
  cambios: Record<string, unknown>
): boolean {
  // La prioridad (urgencia) la define quien asigna el trabajo — ni el responsable ni community
  // (que solo aprueba) pueden cambiarla, aunque si puedan editar otros campos del mismo PATCH.
  if ("prioridad" in cambios && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) return false;
  // La fecha de entrega tambien: si algo se atraviesa, quien asigna la recorre (el responsable no
  // puede moverse su propio plazo). Solo formato YYYY-MM-DD.
  if ("fechaCompromiso" in cambios) {
    if (!esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) return false;
    if (typeof cambios.fechaCompromiso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(cambios.fechaCompromiso)) return false;
  }
  // Marcar/quitar "prueba de edicion" (esDemo) es solo de superadmin — ni lider ni community
  // (que de otro modo editan todo lo demas via el shortcut de abajo) lo deciden.
  if ("esDemo" in cambios && !esSuperadmin(usuario)) return false;
  // sinGuion/indicaciones las define quien asigna el trabajo — igual que prioridad, ni el
  // responsable ni community las tocan.
  if ("sinGuion" in cambios && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) return false;
  // A donde van las fotos (Catálogo/division/producto) lo decide quien asigna.
  if ("destinoCatalogo" in cambios && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) return false;
  if ("indicaciones" in cambios && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) return false;
  // Quien revisa lo decide superadmin/lider — community no puede agregarse ni quitarse.
  if ("revisoresIds" in cambios && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) return false;
  // Descartar (ya no se subira / se cancela) o reactivar: solo superadmin/lider.
  if (("descartadoEn" in cambios || "motivoDescarte" in cambios) && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) return false;
  // El checklist lo arma quien asigna el trabajo (agregar/redactar/borrar items) — igual que
  // puedeAsignarEntregables. El responsable (o cualquier otro rol de abajo) solo puede marcar/
  // desmarcar `hecho` de items que ya existian, nunca tocar la lista en si.
  if ("checklist" in cambios && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) {
    if (!checklistEsSoloToggle(actual.checklist, cambios.checklist)) return false;
  }
  if (esSuperadmin(usuario) || esGestorRequisiciones(usuario)) return true;
  // Aprobador departamental: autoriza (aprobado / correcciones / entregado), nada mas — no
  // edita material, nombre ni urls de revision.
  if (esAprobadorDepartamental(usuario)) {
    const permitidos = new Set(["estado", "aprobadorId", "urlFinal", "urlFinalAlt", "fechaAprobado", "fechaEntregado"]);
    const estadosOk = ["aprobado", "correcciones", "entregado"];
    return (
      Object.keys(cambios).every((k) => permitidos.has(k)) &&
      (!("estado" in cambios) || estadosOk.includes(String(cambios.estado)))
    );
  }
  const nuevoEstado = typeof cambios.estado === "string" ? cambios.estado : actual.estado;
  if (esLiderAudiovisual(usuario)) return nuevoEstado === actual.estado;
  const esResponsable = usuario.id === actual.responsableId;
  const rolValido = ["superadmin", "lider_audiovisual", "colaborador_audiovisual"].includes(usuario.rol);
  return esResponsable && rolValido && nuevoEstado !== "aprobado";
}

/** Condicion SQL (3 args = uid): propio, revisor del proyecto, o revisor puesto en el entregable. */
const SQL_ENTREGABLE_DEL_REVISOR = `(responsable_id = ? OR proyecto_id IN (${SQL_PROYECTOS_DEL_REVISOR}) OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(revisores_ids) THEN revisores_ids ELSE '[]' END) r WHERE r.value = ?))`;

/** Revisor acotado: solo entregables de proyectos donde esta asignado (o propios). 404 si no
 * existe, 403 si no le toca — aplica a leer, comentar, aprobar y marcar corregido. */
async function exigirAccesoRevisor(usuario: UsuarioFila, entregableId: string): Promise<void> {
  const r = await db().execute({
    sql: `SELECT (${SQL_ENTREGABLE_DEL_REVISOR}) AS ok FROM entregables WHERE id = ?`,
    args: [usuario.id, usuario.id, usuario.id, entregableId],
  });
  const fila = r.rows[0];
  if (!fila) throw new ErrorAuth(404, "Entregable no encontrado.");
  if (Number(fila.ok) !== 1) throw new ErrorAuth(403, "No estas asignado como revisor de este proyecto.");
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await manejarApi(req, res, async () => {
    const usuario = await requerirUsuario(req);
    const id = req.query.id ? String(req.query.id) : null;
    const sub = req.query.sub ? String(req.query.sub) : null;
    if (id && esRevisorAcotado(usuario)) await exigirAccesoRevisor(usuario, id);

    // --- Comentarios ---
    if (sub === "comentarios") {
      if (!id) throw new ErrorAuth(400, "Falta el id del entregable.");

      if (req.method === "GET") {
        const filas = await db().execute({
          sql: "SELECT * FROM entregables_comentarios WHERE entregable_id = ? ORDER BY creado_en ASC",
          args: [id],
        });
        res.status(200).json(filas.rows.map((f) => filaAComentario(f as Record<string, unknown>)));
        return;
      }

      if (req.method === "POST") {
        if (!esSuperadmin(usuario) && !esGestorRequisiciones(usuario) && !esAprobadorDepartamental(usuario)) {
          throw new ErrorAuth(403, "No tienes permiso para comentar este entregable.");
        }
        const body = cuerpoJson<{ autorId: string; autorNombre: string; texto: string; momento?: string; fotosRef?: unknown }>(req);
        const fotosRef = limpiarFotosRef(body.fotosRef);
        await db().execute({
          sql: "INSERT INTO entregables_comentarios (id, entregable_id, autor_id, autor_nombre, texto, momento, creado_en, corregido, fotos_ref) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)",
          // autor = quien tiene la sesion (no lo que mande el navegador): de eso depende quien
          // puede borrar el comentario despues (ver DELETE).
          args: [nuevoId(), id, usuario.id, body.autorNombre, body.texto, body.momento ?? null, new Date().toISOString(), fotosRef ? JSON.stringify(fotosRef) : null],
        });
        res.status(201).json({ ok: true });
        return;
      }

      // Borrar UN comentario: solo quien lo escribio (se equivoco) o superadmin.
      if (req.method === "DELETE") {
        const comentarioId = req.query.comentarioId ? String(req.query.comentarioId) : null;
        if (!comentarioId) throw new ErrorAuth(400, "Falta el id del comentario.");
        const r = await db().execute({
          sql: "SELECT autor_id FROM entregables_comentarios WHERE id = ? AND entregable_id = ?",
          args: [comentarioId, id],
        });
        const fila = r.rows[0];
        if (!fila) throw new ErrorAuth(404, "Comentario no encontrado.");
        if (!esSuperadmin(usuario) && String(fila.autor_id) !== usuario.id) {
          throw new ErrorAuth(403, "Solo quien escribio el comentario puede eliminarlo.");
        }
        await db().execute({
          sql: "DELETE FROM entregables_comentarios WHERE id = ? AND entregable_id = ?",
          args: [comentarioId, id],
        });
        res.status(200).json({ ok: true });
        return;
      }

      if (req.method === "PATCH" && req.query.action === "marcar-corregidos") {
        const entregable = await db().execute({ sql: "SELECT responsable_id FROM entregables WHERE id = ?", args: [id] });
        const fila = entregable.rows[0];
        if (!fila) throw new ErrorAuth(404, "Entregable no encontrado.");
        const puede = esSuperadmin(usuario) || esGestorRequisiciones(usuario) || esLiderAudiovisual(usuario) || usuario.id === String(fila.responsable_id);
        if (!puede) throw new ErrorAuth(403, "No tienes permiso.");
        // `soloSinFoto`: al AGREGAR fotos a una galeria, solo cuentan como atendidas las
        // observaciones generales — las amarradas a una foto se corrigen al reemplazar ESA foto.
        const soloSinFoto = req.query.soloSinFoto === "1";
        await db().execute({
          sql: `UPDATE entregables_comentarios SET corregido = 1 WHERE entregable_id = ? AND corregido = 0${
            soloSinFoto ? " AND fotos_ref IS NULL AND (momento IS NULL OR momento NOT LIKE 'Foto%')" : ""
          }`,
          args: [id],
        });
        res.status(200).json({ ok: true });
        return;
      }

      // Re-amarrar observaciones de fotografia a fotos concretas: (a) fijar `fotosRef` en
      // observaciones viejas que solo tenian "Foto N" (antes de borrar/reordenar, para que el
      // numero no se corra), (b) al subir la correccion de una foto, pasar sus observaciones de
      // la URL vieja a la nueva y marcarlas corregidas (solo esas, no todas).
      if (req.method === "PATCH" && req.query.action === "anclar-fotos") {
        const entregable = await db().execute({ sql: "SELECT responsable_id FROM entregables WHERE id = ?", args: [id] });
        const fila = entregable.rows[0];
        if (!fila) throw new ErrorAuth(404, "Entregable no encontrado.");
        const puede = esSuperadmin(usuario) || esGestorRequisiciones(usuario) || esLiderAudiovisual(usuario) || usuario.id === String(fila.responsable_id);
        if (!puede) throw new ErrorAuth(403, "No tienes permiso.");
        const body = cuerpoJson<{
          anclas?: { comentarioId: string; fotosRef: unknown }[];
          reemplazo?: { de: string; a: string };
        }>(req);
        const filas = await db().execute({
          sql: "SELECT id, fotos_ref FROM entregables_comentarios WHERE entregable_id = ?",
          args: [id],
        });
        const anclas = new Map<string, string[]>();
        for (const a of (body.anclas ?? []).slice(0, 500)) {
          const refs = limpiarFotosRef(a?.fotosRef);
          if (a?.comentarioId && refs) anclas.set(String(a.comentarioId), refs);
        }
        const rp = body.reemplazo;
        const reemplazo =
          rp && typeof rp.de === "string" && typeof rp.a === "string" && rp.de && rp.a && rp.a.length < 2048 ? rp : null;
        const stmts: { sql: string; args: (string | number)[] }[] = [];
        for (const f of filas.rows) {
          const row = f as Record<string, unknown>;
          const comentarioId = String(row.id);
          const actuales = parseFotosRef(row.fotos_ref);
          // Un ancla solo se fija si la observacion todavia no tenia — nunca pisa una existente.
          let refs = actuales ?? anclas.get(comentarioId);
          if (!refs) continue;
          let corregir = false;
          const claveDe = reemplazo ? claveFoto(reemplazo.de) : null;
          if (reemplazo && refs.some((r) => claveFoto(r) === claveDe)) {
            // Solo se marca corregida si ESA era su unica foto — una observacion sobre 3 fotos
            // no queda corregida por arreglar 1. Comparacion por fileId, no por string exacto.
            corregir = refs.length === 1;
            refs = refs.map((r) => (claveFoto(r) === claveDe ? reemplazo.a : r));
          } else if (actuales) {
            continue;
          }
          stmts.push({
            sql: `UPDATE entregables_comentarios SET fotos_ref = ?${corregir ? ", corregido = 1" : ""} WHERE id = ? AND entregable_id = ?`,
            args: [JSON.stringify(refs), comentarioId, id],
          });
        }
        if (stmts.length > 0) await db().batch(stmts, "write");
        res.status(200).json({ ok: true, actualizados: stmts.length });
        return;
      }

      res.status(405).json({ error: "Metodo no soportado." });
      return;
    }

    // --- Entregables ---
    if (req.method === "GET" && id) {
      const fila = await db().execute({ sql: `${SELECT_ENTREGABLES} WHERE e.id = ?`, args: [id] });
      if (!fila.rows[0]) throw new ErrorAuth(404, "Entregable no encontrado.");
      const entregable = filaAEntregable(fila.rows[0] as Record<string, unknown>);
      // Mismo filtro que la lista de abajo: un colaborador_audiovisual solo ve lo suyo. Antes
      // esta rama (buscar por id) no comparaba nada — cualquiera con sesion valida podia leer
      // el entregable COMPLETO de otra persona (incluido el fileId de Drive en urlFinal/urlRevision)
      // con solo conocer su id.
      // Aprobador departamental: ve todo lo que se sube (solo lectura; no edita ni aprueba).
      const veTodo = esSuperadmin(usuario) || esLiderAudiovisual(usuario) || esAprobadorDepartamental(usuario) || esGestorRequisiciones(usuario);
      if (!veTodo && entregable.responsableId !== usuario.id) {
        throw new ErrorAuth(403, "No tienes permiso para ver este entregable.");
      }
      // "Prueba de edicion" (esDemo) es solo para superadmin/community — ni lider ni el propio
      // responsable (aunque sea el suyo) la ven, para no confundirla con la entrega real.
      const puedeVerDemo = esSuperadmin(usuario) || esGestorRequisiciones(usuario);
      if (entregable.esDemo && !puedeVerDemo) {
        throw new ErrorAuth(403, "No tienes permiso para ver este entregable.");
      }
      res.status(200).json(entregable);
      return;
    }

    if (req.method === "GET") {
      // Un colaborador_audiovisual solo ve SUS propios entregables asignados — antes la lista
      // completa (todo el equipo) se mandaba sin filtrar y el Kanban de Entregables mostraba el
      // trabajo de todos. Lider/superadmin/community (gestor de requisiciones) si ven todo: son
      // quienes asignan o aprueban el trabajo de todo el equipo.
      // Aprobador departamental: ve todo lo que se sube (solo lectura; no edita ni aprueba).
      const veTodo = esSuperadmin(usuario) || esLiderAudiovisual(usuario) || esAprobadorDepartamental(usuario) || esGestorRequisiciones(usuario);
      // Community/gestor: solo proyectos donde el superadmin/lider lo asigno como revisor.
      // Descartados (ya no se subiran) no salen en ninguna lista, metrica ni pendiente. Solo
      // superadmin/lider los piden aparte (?descartados=1) para revisarlos o reactivarlos.
      const soloDescartados = req.query.descartados === "1";
      if (soloDescartados && !esSuperadmin(usuario) && !esLiderAudiovisual(usuario)) {
        throw new ErrorAuth(403, "No tienes permiso para ver descartados.");
      }
      const condDescarte = soloDescartados ? "descartado_en IS NOT NULL" : "descartado_en IS NULL";
      const filas = esRevisorAcotado(usuario)
        ? await db().execute({
            sql: `${SELECT_ENTREGABLES} WHERE ${SQL_ENTREGABLE_DEL_REVISOR} AND ${condDescarte}`,
            args: [usuario.id, usuario.id, usuario.id],
          })
        : veTodo
        ? await db().execute(`${SELECT_ENTREGABLES} WHERE ${condDescarte}`)
        : await db().execute({ sql: `${SELECT_ENTREGABLES} WHERE responsable_id = ? AND ${condDescarte}`, args: [usuario.id] });
      // "Prueba de edicion" (esDemo) solo la ven superadmin/community — ni lider (aunque "vea
      // todo") ni el responsable (aunque sea su propio entregable), para no confundirla con la
      // entrega real entre varios intentos parecidos.
      const puedeVerDemo = esSuperadmin(usuario) || esGestorRequisiciones(usuario);
      const entregables = filas.rows
        .map((f) => filaAEntregable(f as Record<string, unknown>))
        .filter((e) => !e.esDemo || puedeVerDemo);
      res.status(200).json(entregables);
      return;
    }

    if (req.method === "POST") {
      if (!puedeAsignarEntregables(usuario)) throw new ErrorAuth(403, "No tienes permiso para crear entregables.");
      const body = cuerpoJson<Record<string, unknown> & {
        opciones?: { estadoFinal: "aprobado" | "entregado"; fecha: string; urlFinal: string; aprobadorId: string };
      }>(req);
      const { opciones, ...data } = body;
      const nuevoEntregableId = nuevoId();
      const ahora = opciones?.fecha ?? new Date().toISOString();

      await db().execute({
        sql: `INSERT INTO entregables (id, proyecto_id, marca_id, nombre, prioridad, tipo, formato, orientacion_video, resolucion,
                duracion, responsable_id, fecha_compromiso, version, estado, url_final, guion_id, aprobador_id,
                creado_en, fecha_aprobado, fecha_entregado, url_pagina_web, revisores_ids, destino_catalogo)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'v1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          nuevoEntregableId, data.proyectoId ?? null, data.marcaId ?? null, data.nombre, data.prioridad ?? "media",
          data.tipo, data.formato ?? null,
          data.orientacionVideo ?? null, data.resolucion ?? null, data.duracion ?? null, data.responsableId,
          data.fechaCompromiso, opciones ? opciones.estadoFinal : "pendiente", opciones?.urlFinal ?? null,
          data.guionId ?? null, opciones?.aprobadorId ?? null, ahora,
          opciones ? opciones.fecha : null, opciones?.estadoFinal === "entregado" ? opciones.fecha : null,
          data.urlPaginaWeb ?? null,
          Array.isArray(data.revisoresIds) && data.revisoresIds.length > 0
            ? JSON.stringify([...new Set((data.revisoresIds as unknown[]).filter((x): x is string => typeof x === "string"))].slice(0, 20))
            : null,
          limpiarDestinoCatalogo(data.destinoCatalogo),
        ] as any[],
      });
      const fila = await db().execute({ sql: "SELECT * FROM entregables WHERE id = ?", args: [nuevoEntregableId] });
      res.status(201).json(filaAEntregable(fila.rows[0] as Record<string, unknown>));
      return;
    }

    if (!id) throw new ErrorAuth(400, "Falta el id del entregable.");

    if (req.method === "PATCH") {
      const actualRes = await db().execute({
        sql: "SELECT estado, responsable_id, tipo, archivos_diseno, checklist FROM entregables WHERE id = ?",
        args: [id],
      });
      const actual = actualRes.rows[0];
      if (!actual) throw new ErrorAuth(404, "Entregable no encontrado.");
      const body = cuerpoJson<Record<string, unknown>>(req);
      const actualParaPermiso = {
        estado: String(actual.estado),
        responsableId: String(actual.responsable_id),
        checklist: parseChecklist(actual.checklist) ?? [],
      };
      if (!puedeActualizar(usuario, actualParaPermiso, body)) {
        throw new ErrorAuth(403, "No tienes permiso para editar este entregable.");
      }

      // Un diseño no puede aprobarse/entregarse sin el editable Y el PDF final cargados — evita
      // que se publique/cierre un trabajo a medias por olvido. Si este mismo PATCH ya trae
      // `archivosDiseno` actualizado (ej. se subio el ultimo archivo y se aprueba de un jalon) se
      // revisa ESE valor, no el viejo de la base.
      const nuevoEstado = typeof body.estado === "string" ? body.estado : undefined;
      if (String(actual.tipo) === "diseno_grafico" && (nuevoEstado === "aprobado" || nuevoEstado === "entregado")) {
        const archivos = Array.isArray(body.archivosDiseno)
          ? (body.archivosDiseno as ArchivoDisenoFila[])
          : (parseArchivosDiseno(actual.archivos_diseno) ?? []);
        const tieneEditable = archivos.some((a) => a?.subtipo === "editable");
        const tienePdf = archivos.some((a) => a?.subtipo === "pdf_final");
        if (!tieneEditable || !tienePdf) {
          throw new ErrorAuth(400, "Falta subir el editable y/o el PDF final antes de aprobar este diseño.");
        }
      }

      const campos: string[] = [];
      const args: any[] = [];
      for (const [campo, valor] of Object.entries(body)) {
        if (COLUMNAS[campo]) {
          campos.push(`${COLUMNAS[campo]} = ?`);
          // `es_demo` (y cualquier futura columna booleana) se guarda como 0/1 de SQLite, no el
          // `true`/`false` de JS tal cual.
          args.push(typeof valor === "boolean" ? (valor ? 1 : 0) : (valor ?? null));
        } else if (campo === "guionPdf") {
          // Unico objeto JSON (no arreglo) entre las columnas JSON — valor falsy quita el PDF.
          campos.push("guion_pdf = ?");
          args.push(valor ? JSON.stringify(valor) : null);
        } else if (campo === "destinoCatalogo") {
          campos.push("destino_catalogo = ?");
          args.push(limpiarDestinoCatalogo(valor));
        } else if (campo === "ultimaActividad") {
          campos.push("ultima_actividad = ?");
          args.push(valor ? JSON.stringify(valor) : null);
        } else if (COLUMNAS_JSON[campo]) {
          campos.push(`${COLUMNAS_JSON[campo]} = ?`);
          args.push(valor && Array.isArray(valor) && valor.length > 0 ? JSON.stringify(valor) : null);
        }
      }
      if (campos.length === 0) {
        res.status(200).json({ ok: true });
        return;
      }
      args.push(id);
      await db().execute({ sql: `UPDATE entregables SET ${campos.join(", ")} WHERE id = ?`, args });
      res.status(200).json({ ok: true });
      return;
    }

    if (req.method === "DELETE") {
      if (!puedeAsignarEntregables(usuario)) throw new ErrorAuth(403, "No tienes permiso para eliminar entregables.");
      await db().execute({ sql: "DELETE FROM entregables_comentarios WHERE entregable_id = ?", args: [id] });
      await db().execute({ sql: "DELETE FROM entregables WHERE id = ?", args: [id] });
      res.status(204).end();
      return;
    }

    res.status(405).json({ error: "Metodo no soportado." });
  });
}
