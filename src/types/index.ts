// Tipos de dominio AV CONTROL — ver context.md y brief original para detalle completo.

export type Role =
  | "superadmin"
  | "lider_audiovisual"
  | "colaborador_audiovisual"
  | "solicitante"
  | "aprobador_departamental"
  | "community";

/** Permiso especial independiente del rol. Ver SECURITY.md. */
export interface GestorRequisicionesPermisos {
  activo: boolean;
  crearEnNombreDeTerceros: boolean;
  editarDespuesDeEnviar: boolean;
  adjuntarArchivos: boolean;
  verRequisicionesDeOtros: boolean;
  verInfoSolicitante: boolean;
  verInfoProyectoVinculado: boolean;
  verFechasYEstadosProduccion: boolean;
  notificacionesCorreo: boolean;
  notificacionesSistema: boolean;
}

export interface Usuario {
  id: string;
  nombre: string;
  correo: string;
  rol: Role;
  puesto?: string;
  especialidades?: string[];
  avatarUrl?: string;
  gestorRequisiciones?: GestorRequisicionesPermisos;
  activo: boolean;
  desactivadoEn?: string;
  creadoEn: string;
}

export type EstadoRequisicion =
  | "borrador"
  | "enviada"
  | "en_evaluacion"
  | "aprobada"
  | "rechazada"
  | "requiere_informacion"
  | "en_planeacion";

export type CategoriaContenido =
  | "video_institucional"
  | "video_industrial"
  | "video_producto"
  | "fotografia"
  | "fotografia_producto"
  | "fotografia_industrial"
  | "cobertura_evento"
  | "diseno_grafico"
  | "animacion_2d_3d"
  | "motion_graphics"
  | "contenido_redes_sociales"
  | "entrevistas"
  | "capacitacion"
  | "pagina_web"
  | "otros";

export type Prioridad = "baja" | "media" | "alta" | "critica";

export interface Requisicion {
  id: string;
  folio: string;
  titulo: string;
  departamentoSolicitante: string;
  nombreSolicitante: string;
  solicitanteId: string;
  responsableVentaId?: string;
  responsableVentaCorreo?: string;
  tipoContenido: CategoriaContenido;
  objetivo: string;
  descripcion: string;
  publicoObjetivo?: string;
  formatoSolicitado?: string;
  cantidadEntregables: number;
  fechaRequerida: string;
  prioridad: Prioridad;
  referenciasVisuales?: string[];
  archivosAdjuntos?: string[];
  ubicacion?: string;
  necesitaGrabacion: boolean;
  observaciones?: string;
  estado: EstadoRequisicion;
  liderAudiovisualCorreo?: string;
  aprobadoPor?: string;
  aprobadoEn?: string;
  proyectosVinculados?: string[];
  creadoEn: string;
  actualizadoEn: string;
}

export type EtapaProyecto =
  | "planeacion"
  | "preproduccion"
  | "produccion"
  | "ingesta_respaldo"
  | "edicion"
  | "animacion_acabados"
  | "revision"
  | "correcciones"
  | "aprobado"
  | "entregado"
  | "cerrado";

export interface Proyecto {
  id: string;
  folio: string;
  nombre: string;
  requisicionesVinculadas: string[];
  /** Marca/cliente al que pertenece este proyecto — para consultar su manual de identidad.
   * Admite `null` solo al actualizar (ver ProyectosPage.tsx), para poder quitar la marca ya
   * asignada en vez de solo poder asignar una. */
  marcaId?: string | null;
  /** Sin valor para proyectos recurrentes sin un dueño fijo (ej. "Videos de redes semanales"). */
  responsablePrincipalId?: string;
  colaboradoresIds: string[];
  departamentoSolicitante: string;
  prioridad: Prioridad;
  /** Sin valor para proyectos recurrentes — no tienen un inicio/fin de ciclo unico, se repiten cada semana. */
  fechaInicio?: string;
  fechaCompromiso?: string;
  etapaActual: EtapaProyecto;
  etapasOmitidas?: EtapaProyecto[];
  porcentajeAvance: number;
  /** Community/gestores que revisan este proyecto (responsables de correcciones). Un revisor
   * solo ve entregables/guiones de proyectos donde esta en esta lista (filtro en servidor). */
  revisoresIds?: string[];
  creadoEn: string;
  actualizadoEn: string;
}

export type EstadoTarea = "pendiente" | "en_proceso" | "completada" | "bloqueada";

export interface Tarea {
  id: string;
  proyectoId: string;
  titulo: string;
  descripcion?: string;
  asignadoA: string;
  estado: EstadoTarea;
  fechaLimite?: string;
  pesoEtapa?: number;
}

export type EstadoGuion = "borrador" | "en_revision" | "correcciones" | "aprobado";

export interface Guion {
  id: string;
  folio: string;
  /** Sin valor para contenido recurrente sin proyecto formal (ej. guion semanal de redes). */
  proyectoId?: string;
  titulo: string;
  /** Para la vista previa con diseño de marca — que debe lograr este guion. */
  objetivo: string;
  contenido: string;
  responsableId: string;
  /** Gestor de requisiciones autorizado a aprobar (heredado de la requisicion vinculada al proyecto). */
  gestorResponsableId?: string;
  estado: EstadoGuion;
  aprobadorId?: string;
  creadoEn: string;
}

export type EstadoEntregable =
  | "pendiente"
  | "en_proceso"
  | "en_revision"
  | "correcciones"
  | "aprobado"
  | "entregado";

/** Clasifica un `MaterialApoyo` para que el responsable vea la lista agrupada en vez de un
 * monton de archivos sueltos sin orden. Sin valor (material historico de antes de este campo)
 * se agrupa junto con "material". */
export type TipoMaterialApoyo = "logo" | "material" | "referencia" | "otro";

/** Archivo de apoyo (footage crudo, brief, fotos de referencia...) que el lider sube a Drive para
 * que el responsable del entregable lo descargue — NO es el material final (eso es
 * urlRevision/urlFinal/fotos), es insumo para producirlo. */
export interface MaterialApoyo {
  id: string;
  nombre: string;
  url: string;
  fileId?: string;
  /** true cuando `url`/`id` apuntan a una CARPETA de Drive (ej. toda una sesion de fotos de
   * referencia), no a un solo archivo — no hay nada que "descargar" via el proxy de archivo, se
   * abre directo en Drive con el link guardado. */
  esCarpeta?: boolean;
  tipo?: TipoMaterialApoyo;
}

/** Subtipo de un archivo de diseño final — distinto de `MaterialApoyo` (eso es insumo/referencia,
 * esto SI es parte del entregable). Un entregable de diseño puede necesitar las 3 versiones del
 * mismo trabajo a la vez (el editable para retocar despues, el PDF para mandar a imprenta/revisar,
 * el logo/export suelto para usar en otro lado) — por eso es una lista etiquetada y no un solo
 * campo de archivo como en video. */
export type ArchivoDisenoSubtipo = "editable" | "pdf_final" | "logo";

export interface ArchivoDiseno {
  id: string;
  nombre: string;
  url: string;
  fileId?: string;
  subtipo: ArchivoDisenoSubtipo;
}

export interface ChecklistItem {
  id: string;
  texto: string;
  hecho: boolean;
}

export interface Entregable {
  id: string;
  /** Sin valor cuando el lider lo crea directo, sin requisicion/proyecto previo (ej. un cambio
   * de pagina web que le asignaron de palabra). */
  proyectoId?: string;
  /** Marca/cliente de este entregable — normalmente heredada del proyecto, pero util cuando
   * el entregable se crea sin proyecto (ver `proyectoId`). */
  marcaId?: string;
  nombre: string;
  /** Para que colaborador/lider sepan que atender primero cuando hay varias tareas encima — solo
   * superadmin/lider la asignan o la cambian (ver puedeAsignarEntregables). Sin valor = "media"
   * (entregables historicos de antes de este campo). */
  prioridad?: Prioridad;
  /** Revisores puestos directo en el entregable (sobre todo si no tiene proyecto). Se suman
   * a los revisores del proyecto. */
  revisoresIds?: string[];
  tipo: CategoriaContenido;
  formato?: string;
  /** Orientacion del video — se guarda al subirlo para abrir el visor sin parpadeo. */
  orientacionVideo?: "vertical" | "horizontal";
  resolucion?: string;
  duracion?: string;
  responsableId: string;
  fechaCompromiso: string;
  version: string;
  estado: EstadoEntregable;
  urlRevision?: string;
  urlFinal?: string;
  /** Segunda version del MISMO entregable en la otra orientacion (ej. "Saco" se grabo vertical
   * Y horizontal) — no es un entregable aparte, es la misma pieza en otro formato. Opcional:
   * la inmensa mayoria de entregables solo tiene la version principal de arriba. */
  orientacionVideoAlt?: "vertical" | "horizontal";
  urlRevisionAlt?: string;
  urlFinalAlt?: string;
  /** Galeria ordenada de fotos para categorias de fotografia — el orden del arreglo ES el orden
   * de la galeria (reordenar reescribe el arreglo completo). `urlRevision`/`urlFinal` siempre
   * reflejan `fotos[0]` como portada, para que miniaturas/metricas que ya leen esos campos sigan
   * funcionando igual que con un video, sin tener que tocarlas una por una. */
  fotos?: string[];
  /** Carpeta de Drive donde viven TODAS las fotos de la sesion (no solo la portada) — para un
   * link que abra la galeria completa en Drive de un jalon, en vez de una por una. */
  carpetaFotosUrl?: string;
  /** Fotos de `fotos` marcadas para borrar (triage rapido antes de confirmar) — no se eliminan
   * solas al marcarlas, esperan a que alguien confirme con el boton "Eliminar N marcadas". */
  fotosParaBorrar?: string[];
  /** Version SIN FONDO (PNG transparente) de alguna(s) foto(s) de `fotos` — galeria aparte, no
   * reemplaza a la foto con fondo (de producto suelen pedirse las dos: la normal para catalogo,
   * la transparente para usar encima de otro diseño/fondo). Sin relacion de indice con `fotos`
   * (no es "la foto 1 sin fondo"), solo material adicional disponible cuando haga falta. */
  fotosSinFondo?: string[];
  /** Portadas (miniatura/thumbnail) del video para redes — imagenes aparte que sube superadmin o
   * quien edita, y Community descarga al publicar. No cambian estado ni el video. */
  portadas?: string[];
  /** Fotos de producto para catalogo: se guardan en Biblioteca/Catálogo/<division>/<producto>
   * (division = id de su carpeta en la Biblioteca). Sin esto, van a AV Control/<proyecto>. */
  destinoCatalogo?: { division: string; producto?: string };
  /** Guion (dialogo/subtitulos) ya APROBADO del que sale este video — para poder copiar texto
   * del guion directo desde el dialogo de revision, sin tener que ir a buscarlo a la pestaña de
   * Guiones. Solo tiene sentido en video (no en fotografia/diseño, que no llevan dialogo). */
  guionId?: string;
  /** Dialogo pegado directo en el entregable, SIN pasar por el modulo Guiones ni su flujo de
   * aprobacion — para cuando a quien sube el video se lo entregan ya hecho (o lo genera con IA)
   * y no existe (ni va a existir) un Guion formal que vincular. Independiente de `guionId`. */
  dialogoTexto?: string;
  /** Marca manual de superadmin/lider: este entregable no lleva guion (ver puedeAsignarEntregables)
   * — apaga los bloques de "dialogo pegado"/"guion PDF" en el dialogo en vez de mostrarle al
   * responsable botones vacios de algo que nunca va a existir para este video en particular. */
  sinGuion?: boolean;
  /** Indicaciones de como debe quedar este entregable (estilo, encuadre, referencias) que
   * superadmin/lider escriben al armarlo — el responsable las ve al abrir el entregable, sin
   * poder editarlas (ver puedeAsignarEntregables). Independiente de `dialogoTexto` (eso es el
   * guion/dialogo a decir, esto es como se debe VER/producir). */
  indicaciones?: string;
  materialesApoyo?: MaterialApoyo[];
  /** PDF del guion/dialogos de este video, subido directo (no via el modulo Guiones) — un solo
   * boton "Ver PDF" en vez de mezclarlo con Material de apoyo (que puede traer cualquier cosa). */
  guionPdf?: MaterialApoyo;
  /** Marca esta tarjeta como prueba de edicion (no la entrega real) — solo superadmin la pone.
   * Oculta para el responsable/colaborador; visible solo para superadmin y community (quien
   * aprueba), para no confundirla con la version real entre varios intentos parecidos. */
  esDemo?: boolean;
  /** ISO. Superadmin/lider lo descarto (ya no se subira): sale de listas, pendientes y metricas.
   * Se puede reactivar (vuelve tal cual estaba). */
  descartadoEn?: string;
  motivoDescarte?: string;
  /** Solo aplica a `tipo: "pagina_web"` — el link de la pagina que cambio, para que quien revisa
   * pueda entrar a verla en vivo ademas de ver la captura. */
  urlPaginaWeb?: string;
  /** Solo aplica a `tipo: "diseno_grafico"` — archivos finales etiquetados (editable/PDF/logo),
   * ver `ArchivoDiseno`. Independiente de `urlFinal`/`urlRevision` (esos siguen siendo la vista
   * previa principal que se ve en el visor). */
  archivosDiseno?: ArchivoDiseno[];
  /** Subtareas que superadmin/lider definen al armar el entregable (ver puedeAsignarEntregables)
   * — el responsable asignado las marca/desmarca segun avanza, pero no puede agregar, redactar
   * ni borrar ningun item (eso lo vuelve a validar el backend, ver puedeActualizar() en
   * api/db/entregables.ts). Sin valor = sin checklist, no es obligatorio en ningun tipo. */
  checklist?: ChecklistItem[];
  aprobadorId?: string;
  creadoEn: string;
  /** Cuando se subio el material POR PRIMERA VEZ (envio a revision). Es la fecha que cuenta para
   * "a tiempo / tarde": las correcciones posteriores no la mueven. */
  fechaEnviado?: string;
  /** Cuando `estado` paso a "entregado" — para agrupar entregas por mes en la grafica del lider. */
  fechaEntregado?: string;
  /** Cuando `estado` paso a "aprobado" — una vez aprobado ya cuenta como cumplido en las
   * graficas, aunque todavia no se marque "entregado" (publicado). */
  fechaAprobado?: string;
  /** Ultima subida de material "principal" (no version alterna ni ingesta historica) — para
   * mostrar en el Kanban quien la hizo y de que tipo fue, sin tener que esperar a la notificacion
   * (que se marca leida y desaparece). Se calcula en RevisarEntregableDialog.tsx comparando
   * contra el estado/fechaEnviado de ANTES del cambio. */
  ultimaActividad?: UltimaActividadEntregable;
  /** Solo en estado "correcciones": cuando se pidieron (ultima observacion de quien revisa).
   * Lo calcula el servidor al leer; no se guarda. */
  fechaCorrecciones?: string;
}

export type TipoUltimaActividad = "nuevo" | "correccion" | "actualizacion";

export interface UltimaActividadEntregable {
  tipo: TipoUltimaActividad;
  porId: string;
  en: string;
}

export type TipoActividadSalida =
  | "levantamiento_contenido"
  | "grabacion_proceso_industrial"
  | "fotografia_maquinaria"
  | "fotografia_producto"
  | "entrevista"
  | "recorrido_reconocimiento"
  | "grabacion_dron"
  | "cobertura_evento"
  | "grabacion_institucional"
  | "visita_tecnica";

export type EstadoAutorizacionSalida = "pendiente" | "autorizada" | "rechazada";

/** Catalogo reutilizable de plantas/locaciones — se elige en NuevaSalidaDialog.tsx en vez de
 * escribir nombre y direccion a mano cada vez. */
export interface Planta {
  id: string;
  nombre: string;
  direccion?: string;
  contactoPlanta?: string;
  telefonoContacto?: string;
  creadoEn: string;
}

export interface SalidaGrabacion {
  id: string;
  folio: string;
  nombreJornada: string;
  proyectosRelacionados: string[];
  tipoActividad: TipoActividadSalida;
  planta: string;
  direccion?: string;
  contactoPlanta?: string;
  telefonoContacto?: string;
  fecha: string;
  horaSalida: string;
  horaEstimadaLlegada: string;
  horaInicioGrabacion?: string;
  horaEstimadaFinalizacion?: string;
  horaRegreso?: string;
  personalAsignado: string[];
  responsableProduccionId: string;
  equipoRequerido: string[];
  transporte?: string;
  estadoAutorizacion: EstadoAutorizacionSalida;
  observaciones?: string;
  /** Nombre(s) del/los modelo(s)/talento que salio en camara ese dia — texto libre (no hay
   * catalogo de modelos, son personas externas, no usuarios del sistema). Para poder consultar
   * despues con quien se grabo/fotografio sin tener que revisar el material entregado. */
  modelos?: string;
  creadoEn: string;
}

export type TipoRegistroGrabacion = "grabacion" | "fotografia";

/** Bitacora manual, SOLO visible/capturable por superadmin — a diferencia de `SalidaGrabacion`
 * (que registra la LOGISTICA de una jornada completa: planta, horarios, personal, autorizacion),
 * esto es nomas un conteo rapido de cuantos videos/sesiones se grabaron un dia, sin tener que
 * crear una salida formal para cada uno (ej. grabaciones cortas en oficina, sin desplazamiento). */
export interface RegistroGrabacion {
  id: string;
  fecha: string;
  cantidad: number;
  tipo: TipoRegistroGrabacion;
  nota?: string;
  creadoPorId: string;
  creadoEn: string;
  /** Vencimiento del codigo de activacion (72 h). El codigo en si solo se ve al crearlo. */
  codigoExpira?: string;
}

export type EstadoToma =
  | "pendiente"
  | "en_proceso"
  | "realizada"
  | "requiere_repeticion"
  | "cancelada";

export interface Toma {
  id: string;
  salidaId: string;
  numero: number;
  areaOMaquinaria: string;
  descripcion: string;
  tipoDePlano?: string;
  movimientoCamara?: string;
  equipoNecesario?: string;
  prioridad: Prioridad;
  responsableId?: string;
  estado: EstadoToma;
  observaciones?: string;
}

export type EstadoEquipo = "disponible" | "en_uso" | "mantenimiento" | "baja";

export interface EquipoAV {
  id: string;
  codigoInterno: string;
  nombre: string;
  categoria: string;
  marca?: string;
  modelo?: string;
  numeroSerie?: string;
  estado: EstadoEquipo;
  responsableId?: string;
  ubicacion?: string;
  disponibilidad: boolean;
  ultimoMantenimiento?: string;
  proximoMantenimiento?: string;
}

export interface Colaborador {
  id: string;
  /** true = sale de una cuenta en "usuarios" (id = uid). false/ausente = alta manual en
   * "colaboradores" (externo sin login). Define en que coleccion se guardan sus especialidades. */
  tieneCuenta?: boolean;
  nombre: string;
  puesto: string;
  especialidades: string[];
  disponibilidad: "disponible" | "en_produccion" | "ausente";
  proyectosAsignados: string[];
  tareasPendientes: number;
  cargaEstimada: number;
  cargaReal: number;
}

export interface Notificacion {
  id: string;
  paraUsuarioId: string;
  texto: string;
  entregableId?: string;
  guionId?: string;
  leida: boolean;
  creadoEn: string;
}

export interface Invitacion {
  correo: string;
  nombre: string;
  rol: Role;
  gestorRequisiciones?: GestorRequisicionesPermisos;
  creadoPorId: string;
  creadoEn: string;
}

export interface KpiDashboard {
  requisicionesRecibidas: number;
  requisicionesPendientesAprobacion: number;
  proyectosActivos: number;
  proyectosEnPostproduccion: number;
  entregablesFinalizados: number;
  entregasAtrasadas: number;
  porcentajeCumplimiento: number;
  salidasProgramadas: number;
  colaboradoresDisponibles: number;
  proyectosQueRequierenAtencion: number;
}

/** Grupos de trabajo para medir KPIs (varias categorias de entregable cuentan como "videos"). */
export type GrupoKpi = "videos" | "fotografia" | "diseno" | "animacion" | "web";

/** Lo que el lider define para cada integrante (y para si mismo) en "Estructura y KPI". */
export interface MetaColaborador {
  /** = id del usuario/colaborador. */
  id: string;
  /** De que se encarga, en palabras (ej. "Edicion de video y redes sociales"). */
  responsabilidad: string;
  /** Meta SEMANAL por grupo (ej. { videos: 3 } = editar 3 videos por semana). */
  metasSemanales: Partial<Record<GrupoKpi, number>>;
  /** Proyectos de los que esta persona es responsable. */
  proyectosACargo: string[];
  actualizadoEn?: string;
}

export type TipoAssetMarca = "logo" | "tipografia" | "pdf" | "otro";

export interface AssetMarca {
  id: string;
  tipo: TipoAssetMarca;
  nombre: string;
  url: string;
  /** id del archivo en Drive — para poder reemplazarlo o borrarlo despues sin perder el resto. */
  fileId?: string;
}

/** Manual de identidad de una marca/cliente — logos, colores, tipografias y assets descargables
 * para que el equipo produzca contenido sin desviarse de la identidad visual del cliente. */
export interface Marca {
  id: string;
  nombre: string;
  descripcion?: string;
  /** Paleta en hex, ej "#C1EB1F" — en el orden que se quiere mostrar (principal primero). */
  colores: string[];
  /** Nombre libre de la tipografia principal (ej. "Montserrat", "Helvetica Neue Bold") — solo
   * texto, no se sube ningun archivo de fuente. */
  tipografia?: string;
  assets: AssetMarca[];
  /** id (dentro de `assets`) de la tipografia que manda — la que se usa en el nombre de la
   * marca y la que el equipo debe preferir para titulos. Sin esto se asumia que era siempre
   * la primera subida, que no necesariamente es la principal. Las demas tipografias de
   * `assets` son secundarias por eliminacion (no hace falta marcarlas una a una). */
  tipografiaPrincipalId?: string;
  /** Link al manual de identidad completo en PDF (Drive), si existe. */
  manualUrl?: string;
  creadoEn: string;
  actualizadoEn: string;
}
