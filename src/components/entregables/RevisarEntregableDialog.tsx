import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { BotonDescargar } from "@/components/BotonDescargar";
import { carpetaDestino, listarCarpeta } from "@/services/bibliotecaService";
import { VincularCarpetaDialog } from "@/components/entregables/VincularCarpetaDialog";
import { ZonaArrastre, eventoDeArchivos } from "@/components/ZonaArrastre";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowLeftCircle,
  ArrowRightCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Image as ImageIcon,
  Link2,
  ListChecks,
  Loader2,
  MessageSquarePlus,
  Monitor,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  SendHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
  FolderInput,
  Folder,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useUploadQueue } from "@/context/UploadQueueContext";
import { puedeAprobarEntregables, puedeAsignarEntregables, puedeSubirVideos, esGestorRequisiciones, gestorTienePermiso } from "@/lib/roles";
import {
  useActualizarArchivosDiseno,
  useActualizarChecklist,
  useActualizarDialogoTexto,
  useActualizarGuionPdf,
  useActualizarIndicaciones,
  useActualizarMaterialesApoyo,
  useActualizarPrioridad,
  useCambiarFechaCompromiso,
  useAdjuntarMaterialHistorico,
  useAgregarComentario,
  useAgregarVersionAlterna,
  useAnclarFotosComentarios,
  useAprobarEntregable,
  useAsignarProyectoEntregable,
  useComentarios,
  useEnviarARevision,
  useEtiquetarOrientacion,
  useEtiquetarOrientacionAlt,
  useActualizarCarpetaFotos,
  useGuardarFotos,
  useGuardarFotosSinFondo,
  useGuardarPortadas,
  useMarcarComentariosCorregidos,
  useEliminarComentario,
  useMarcarDemo,
  useMarcarFotosParaBorrar,
  useMarcarEntregado,
  useMarcarSinGuion,
  useReasignarResponsableEntregable,
  useAsignarRevisoresEntregable,
  useRenombrarEntregable,
  useSolicitarCorrecciones,
  useVincularGuionEntregable,
} from "@/hooks/useEntregables";
import { useGuiones } from "@/hooks/useGuiones";
import { useMarcas } from "@/hooks/useMarcas";
import { useProyectos } from "@/hooks/useProyectos";
import { SelectorRevisores } from "@/components/proyectos/SelectorRevisores";
import { useUsuarios } from "@/hooks/useCatalogos";
import { VistaPreviaGuion } from "@/components/guiones/VistaPreviaGuion";
import { DialogoFormateado } from "@/components/guiones/DialogoFormateado";
import { crearNotificacion } from "@/services/notificacionesService";
import { driveUrlAPreview, type ComentarioEntregable } from "@/services/entregablesService";
import {
  subirArchivoCentralizado,
  enParalelo,
  errorCancelada,
  esCancelada,
  extraerFileIdDrive,
  extraerCarpetaIdDrive,
  moverABasuraDrive,
} from "@/services/driveService";
import {
  DriveVideoPlayer,
  type DriveVideoPlayerHandle,
  type MotivoErrorDrive,
} from "@/components/entregables/DriveVideoPlayer";
import { MiniaturaVideo } from "@/components/entregables/MiniaturaVideo";
import { mensajeErrorAuth } from "@/lib/authErrors";
import { cn, formatFecha } from "@/lib/utils";
import { DatePicker } from "@/components/ui/date-picker";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  ESTADO_ENTREGABLE_BADGE,
  esCategoriaFotografia,
  etiquetaEstadoEntregable,
  CATEGORIA_CONTENIDO_LABELS,
  DISENO_SUBTIPO_LABELS,
  MATERIAL_APOYO_TIPO_LABELS,
  PRIORIDAD_LABELS,
  PRIORIDAD_BADGE,
  ULTIMA_ACTIVIDAD_BADGE,
  ULTIMA_ACTIVIDAD_LABELS,
} from "@/lib/labels";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ArchivoDiseno, ArchivoDisenoSubtipo, Entregable, Prioridad, TipoMaterialApoyo, TipoUltimaActividad, UltimaActividadEntregable } from "@/types";

const SIN_PROYECTO_VALOR = "sin-proyecto";

function iniciales(nombre: string) {
  return nombre.split(" ").slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

/** "0:45" o "1:05" -> segundos. `null` si no es un minuto de video reconocible (ej. el "Foto 3"
 * de una galeria de fotos) — para ordenar las observaciones por minuto y poder saltar el video
 * ahi con un clic. */
/** Cuenta de la empresa (correo @grupo-ortiz.com): su avatar es el logo "go" en circulo naranja. */
function esCorreoGrupoOrtiz(correo?: string): boolean {
  return Boolean(correo && /@grupo-ortiz\.com$/i.test(correo.trim()));
}

function LogoGoAvatar({ className, nombre }: { className?: string; nombre: string }) {
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center rounded-full bg-[#F26C0F]", className)}
      title={`${nombre} · Grupo Ortiz`}
    >
      <img src="/logo-go-blanco.png" alt="Grupo Ortiz" className="h-[62%] w-[62%] object-contain" />
    </span>
  );
}

/** Fotos que suben a la vez (como Drive): elegir 200 de un jalon funciona; mandarlas TODAS al
 * mismo tiempo solo hace que el navegador las forme en fila y se caigan por tiempo. */
const FOTOS_EN_PARALELO = 6;

/** Observaciones de un clic en video — los cortes son lo que mas se pide. "Quitar toma" se junto con "Cambiar toma": en la practica las dos piden otra toma. */
const OBSERVACIONES_RAPIDAS_VIDEO = ["Cambiar toma", "Recortar toma", "Corte brusco", "Quitar texto"];

function parsearMomento(momento: string): number | null {
  const m = momento.match(/^(\d+):(\d{1,2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Identidad estable de una foto: su fileId de Drive (el mismo archivo puede venir con distinto
 * formato de link), o la URL tal cual si no se reconoce. */
function claveFoto(url: string): string {
  return extraerFileIdDrive(url) ?? url;
}

/** Indices (0-based) en `galeria` de las fotos a las que aplica una observacion. Con `fotosRef`
 * se buscan por identidad — el numero que se muestra se calcula EN VIVO, asi que borrar,
 * reordenar o reemplazar fotos ya no deja la observacion apuntando a otra foto (bug: se
 * guardaba solo "Foto 3" y al borrar la 2 pasaba a señalar a la que antes era la 4).
 * Observaciones viejas (sin `fotosRef`): numero escrito en `momento`, como antes. */
function indicesFotosComentario(
  c: Pick<ComentarioEntregable, "momento" | "fotosRef">,
  galeria: string[],
  claves: string[] = galeria.map(claveFoto)
): number[] {
  if (c.fotosRef && c.fotosRef.length > 0) {
    return c.fotosRef
      .map((r) => claves.indexOf(claveFoto(r)))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b);
  }
  if (!c.momento) return [];
  const numeros = c.momento.match(/\d+/g)?.map(Number) ?? [];
  return numeros.map((n) => n - 1).filter((i) => i >= 0 && i < galeria.length);
}

function etiquetaFotos(indices: number[]): string {
  const numeros = indices.map((i) => i + 1);
  return numeros.length === 1 ? `Foto ${numeros[0]}` : `Fotos ${numeros.join(", ")}`;
}

/** Clasifica la subida que esta por pasar, comparando contra el estado/fechaEnviado de ANTES
 * del cambio (por eso recibe `entregable`, no el valor ya actualizado) — mismo criterio que ya
 * se usaba para el texto de la notificacion ("agrego" vs "actualizo"), pero persistido en
 * `ultimaActividad` para que se vea en el Kanban sin depender de la notificacion. */
function calcularUltimaActividad(entregable: Entregable, actorId: string): UltimaActividadEntregable {
  const tipo: TipoUltimaActividad = !entregable.fechaEnviado
    ? "nuevo"
    : entregable.estado === "correcciones"
      ? "correccion"
      : "actualizacion";
  return { tipo, porId: actorId, en: new Date().toISOString() };
}

const MENSAJE_ERROR_PLAYER: Record<MotivoErrorDrive, string> = {
  sin_acceso: "La carpeta de Drive con este video no esta compartida con la cuenta de servicio.",
  no_encontrado: "Este archivo ya no existe en Drive (fue borrado o movido).",
  desconocido: "Visor de respaldo: no detecta el minuto solo.",
};

export function RevisarEntregableDialog({
  entregable,
  open,
  onOpenChange,
  nombreResponsable,
  nombreProyecto,
  nombreAprobador,
}: {
  entregable: Entregable | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nombreResponsable: string;
  nombreProyecto?: string;
  nombreAprobador?: string;
}) {
  const { usuario } = useAuth();
  const { iniciarTarea, actualizarProgreso, marcarLista, marcarError, senalDe, cancelarTarea } = useUploadQueue();
  /** Tarea de la subida de fotos en curso: "Detener" tambien corta lo que va a medias. */
  const tareaFotosRef = useRef<string | null>(null);
  const { data: usuarios = [] } = useUsuarios();
  const { data: proyectos = [] } = useProyectos();
  const { data: guiones = [] } = useGuiones();
  const { data: marcas = [] } = useMarcas();
  const asignarProyecto = useAsignarProyectoEntregable();
  const reasignarResponsable = useReasignarResponsableEntregable();
  const asignarRevisores = useAsignarRevisoresEntregable();
  const [revisoresLocal, setRevisoresLocal] = useState<string[] | null>(null);
  // Aprobado/entregado: se esconden los botones VACIOS de preparacion (guion, material, tareas).
  const [verPreparacion, setVerPreparacion] = useState(false);
  // Valor optimista hasta que llegue el entregable actualizado del servidor.
  const revisoresServidor = (entregable?.revisoresIds ?? []).join(",");
  useEffect(() => setRevisoresLocal(null), [revisoresServidor, entregable?.id]);
  const vincularGuion = useVincularGuionEntregable();
  const [mostrandoGuion, setMostrandoGuion] = useState(false);
  const [guionCopiado, setGuionCopiado] = useState(false);
  const marcarSinGuion = useMarcarSinGuion();
  // Indicaciones de como debe quedar el entregable (estilo/encuadre/referencias) — distinto del
  // guion/dialogo de arriba, ver comentario en `Entregable.indicaciones`, types/index.ts.
  const actualizarIndicaciones = useActualizarIndicaciones();
  const [editandoIndicaciones, setEditandoIndicaciones] = useState(false);
  const [indicacionesBorrador, setIndicacionesBorrador] = useState("");
  // Dialogo pegado directo (sin pasar por el modulo Guiones) — para cuando a quien sube el video
  // se lo entregan ya hecho o lo genera con IA y no hay (ni va a haber) un Guion formal.
  const actualizarDialogo = useActualizarDialogoTexto();
  const [editandoDialogo, setEditandoDialogo] = useState(false);
  const [dialogoBorrador, setDialogoBorrador] = useState("");
  const [mostrandoDialogo, setMostrandoDialogo] = useState(false);
  const [dialogoCopiado, setDialogoCopiado] = useState(false);
  // Material de apoyo (footage crudo, brief, fotos de referencia...) que el lider sube a Drive
  // para que el responsable lo descargue — NO es el material final del entregable.
  const actualizarMateriales = useActualizarMaterialesApoyo();
  const actualizarPrioridad = useActualizarPrioridad();
  const cambiarFecha = useCambiarFechaCompromiso();
  const marcarDemo = useMarcarDemo();
  const [subiendoApoyo, setSubiendoApoyo] = useState(false);
  // Con que etiqueta se agrega el PROXIMO material de apoyo (subido, pegado como link, o logo de
  // marca) — ver MATERIAL_APOYO_TIPO_LABELS. El responsable ve la lista ya agrupada por esto.
  const [tipoApoyoSeleccionado, setTipoApoyoSeleccionado] = useState<TipoMaterialApoyo>("material");
  const inputApoyoRef = useRef<HTMLInputElement>(null);
  // Guion en PDF — separado de Material de apoyo (que puede traer cualquier cosa): un solo
  // boton "Ver PDF" dedicado a los dialogos, sin mezclar.
  const actualizarGuionPdf = useActualizarGuionPdf();
  const [subiendoGuionPdf, setSubiendoGuionPdf] = useState(false);
  const inputGuionPdfRef = useRef<HTMLInputElement>(null);
  const [errorGuionPdf, setErrorGuionPdf] = useState<string | null>(null);
  const [pegandoLinkApoyo, setPegandoLinkApoyo] = useState(false);
  const [linkApoyoBorrador, setLinkApoyoBorrador] = useState("");
  const [errorLinkApoyo, setErrorLinkApoyo] = useState<string | null>(null);
  // Checklist: items los arma superadmin/lider (ver puedeAsignarEntregables), el responsable
  // solo los marca/desmarca — ver onToggleItemChecklist mas abajo.
  const actualizarChecklist = useActualizarChecklist();
  const [nuevoItemChecklist, setNuevoItemChecklist] = useState("");
  const [comentario, setComentario] = useState("");
  const [momento, setMomento] = useState("");
  // Reabrir un entregable ya aprobado (se les paso algo) — regresa a "correcciones" para que el
  // responsable vuelva a ver la opcion de cargar (ver puedeEditarMaterial mas abajo, que excluye
  // justo el estado "aprobado").
  const [reabriendo, setReabriendo] = useState(false);
  const [notaReabrir, setNotaReabrir] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [progreso, setProgreso] = useState(0);
  const [errorSubida, setErrorSubida] = useState<string | null>(null);
  const [errorPlayerPropio, setErrorPlayerPropio] = useState<MotivoErrorDrive | null>(null);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [carpetaCopiada, setCarpetaCopiada] = useState(false);
  const [resolviendoCarpeta, setResolviendoCarpeta] = useState(false);
  const [errorCarpeta, setErrorCarpeta] = useState<string | null>(null);
  const [orientacion, setOrientacion] = useState<"vertical" | "horizontal" | null>(null);
  const [ratioReal, setRatioReal] = useState<number | null>(null);
  const [orientacionSubida, setOrientacionSubida] = useState<"vertical" | "horizontal">("horizontal");
  // Que version se esta viendo/reproduciendo — "principal" es la de siempre (urlRevision/
  // urlFinal). "alt" es la version adicional en la otra orientacion (ver agregarVersionAlterna).
  const [slotActivo, setSlotActivo] = useState<"principal" | "alt">("principal");
  const inputAltRef = useRef<HTMLInputElement>(null);
  const [subiendoAlt, setSubiendoAlt] = useState(false);
  const [progresoAlt, setProgresoAlt] = useState(0);
  const [errorSubidaAlt, setErrorSubidaAlt] = useState<string | null>(null);
  const [editandoNombre, setEditandoNombre] = useState(false);
  const [nombreEditado, setNombreEditado] = useState("");
  const inputArchivoRef = useRef<HTMLInputElement>(null);
  // Archivos finales de DISEÑO, etiquetados (editable/PDF final/logo) — independiente del slot
  // principal de arriba (ese sigue siendo la vista previa). Un ref de archivo por subtipo; solo
  // uno sube a la vez (`subiendoSubtipo` guarda CUAL para deshabilitar los otros 2 mientras tanto).
  const inputEditableRef = useRef<HTMLInputElement>(null);
  const inputPdfRef = useRef<HTMLInputElement>(null);
  const inputLogoRef = useRef<HTMLInputElement>(null);
  const [subiendoSubtipo, setSubiendoSubtipo] = useState<ArchivoDisenoSubtipo | null>(null);
  const [errorDiseno, setErrorDiseno] = useState<string | null>(null);
  const actualizarArchivosDiseno = useActualizarArchivosDiseno();
  // Para saltar al minuto exacto de una observacion con un clic (ver bloqueObservaciones).
  const videoPlayerRef = useRef<DriveVideoPlayerHandle>(null);
  const renombrar = useRenombrarEntregable();
  const agregarVersionAlterna = useAgregarVersionAlterna();
  const etiquetarOrientacionAlt = useEtiquetarOrientacionAlt();

  useEffect(() => {
    // Nuevo entregable o se reabrio el dialogo: siempre arranca viendo la version principal.
    setSlotActivo("principal");
    setEditandoNombre(false);
    setFotosComentando([]);
    setFotoAmpliadaIndex(null);
    setReabriendo(false);
    setNotaReabrir("");
  }, [entregable?.id, open]);

  useEffect(() => {
    // `slotActivo` tambien dispara el reset: cambiar de pestaña (vertical/horizontal) es, para
    // el reproductor, un video distinto — sin esto se quedaba con el error/ratio del que se
    // estaba viendo antes. Si el reproductor propio fallo una vez (ej. un hipo de red al pedir
    // el video a Drive), sin esto se quedaba en modo "link" para siempre en esa sesion, aunque
    // el motivo haya sido pasajero. Reabrir el dialogo (o cambiar de pestaña) le da otra oportunidad.
    setErrorPlayerPropio(null);
    setRatioReal(null);
    // Si ya quedo etiquetado al subirlo, se usa de una vez — sin esperar a que cargue el video (sin parpadeo).
    setOrientacion((slotActivo === "alt" ? entregable?.orientacionVideoAlt : entregable?.orientacionVideo) ?? null);
  }, [entregable?.id, entregable?.orientacionVideo, entregable?.orientacionVideoAlt, slotActivo, open]);

  const { data: comentarios = [] } = useComentarios(entregable?.id ?? "");
  const agregarComentario = useAgregarComentario(entregable?.id ?? "");
  const marcarComentariosCorregidos = useMarcarComentariosCorregidos(entregable?.id ?? "");
  const eliminarComentario = useEliminarComentario(entregable?.id ?? "");
  /** Quien escribio el comentario (se equivoco) o superadmin pueden borrarlo — el servidor lo
   * vuelve a validar. */
  const correoDe = (uid: string) => usuarios.find((u) => u.id === uid)?.correo;
  const puedeBorrarComentario = (c: { autorId: string }) =>
    Boolean(usuario) && (c.autorId === usuario!.id || usuario!.rol === "superadmin");
  // Confirmacion en modal centrado (no window.confirm): muestra que comentario se va a borrar.
  const [comentarioABorrar, setComentarioABorrar] = useState<{ id: string; texto: string } | null>(null);
  const [errorBorrarComentario, setErrorBorrarComentario] = useState<string | null>(null);
  const onEliminarComentario = (c: { id: string; texto: string }) => {
    setErrorBorrarComentario(null);
    setComentarioABorrar({ id: c.id, texto: c.texto });
  };
  const confirmarEliminarComentario = async () => {
    if (!comentarioABorrar) return;
    try {
      await eliminarComentario.mutateAsync(comentarioABorrar.id);
      setComentarioABorrar(null);
    } catch (e) {
      setErrorBorrarComentario(e instanceof Error ? e.message : "No se pudo eliminar el comentario.");
    }
  };
  // Cambio de fecha de entrega: confirmacion en modal centrado (antes window.confirm).
  const [fechaPropuesta, setFechaPropuesta] = useState<string | null>(null);
  // Dialogo "Vincular fotos que ya estan en Drive" (superadmin). Aqui arriba, antes del
  // `return null` temprano: un hook despues de ese return rompe React (error #310).
  const [vincularAbierto, setVincularAbierto] = useState(false);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  // Dejar presionada una foto (~0.5 s) la marca para quitar y entra a "Editar fotos", como en la
  // galeria del celular. `tocadoLargoRef` evita que el clic que sigue al soltar abra la foto.
  const temporizadorPresionRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tocadoLargoRef = useRef(false);
  // Superadmin: nombre/ruta de la carpeta ligada al entregable ("Drive" lleva ahi), para ver cual
  // es y poder desvincularla si se eligio por error. Aqui arriba: hooks antes del return temprano.
  const [confirmarDesvincular, setConfirmarDesvincular] = useState(false);
  const idCarpetaLigada = entregable?.carpetaFotosUrl ? extraerCarpetaIdDrive(entregable.carpetaFotosUrl) : null;
  const carpetaLigada = useQuery({
    queryKey: ["biblioteca", "ruta-carpeta", idCarpetaLigada],
    queryFn: () => listarCarpeta(idCarpetaLigada!),
    enabled: Boolean(open && idCarpetaLigada && usuario?.rol === "superadmin"),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const [errorFecha, setErrorFecha] = useState<string | null>(null);
  const confirmarCambioFecha = async () => {
    if (!entregable || !fechaPropuesta) return;
    try {
      await cambiarFecha.mutateAsync({ id: entregable.id, fechaCompromiso: fechaPropuesta });
      setFechaPropuesta(null);
    } catch (e) {
      setErrorFecha(e instanceof Error ? e.message : "No se pudo cambiar la fecha.");
    }
  };
  const anclarFotos = useAnclarFotosComentarios(entregable?.id ?? "");
  // Controles de ordenar/borrar fotos ocultos por defecto — antes cada miniatura cargaba 7
  // botones a la vez y tapaban la foto que se estaba revisando.
  const [modoEditarGaleria, setModoEditarGaleria] = useState(false);
  // "Subir correccion" de UNA foto: reemplaza esa foto en su mismo lugar y sus observaciones la
  // siguen (antes la correccion se agregaba al final como foto nueva, sin relacion con la vieja).
  const inputReemplazoRef = useRef<HTMLInputElement>(null);
  const [fotoAReemplazar, setFotoAReemplazar] = useState<string | null>(null);
  const [reemplazandoFoto, setReemplazandoFoto] = useState(false);
  const marcarFotosParaBorrar = useMarcarFotosParaBorrar();
  const enviarARevision = useEnviarARevision();
  const adjuntarMaterialHistorico = useAdjuntarMaterialHistorico();
  const aprobar = useAprobarEntregable();
  const solicitarCorrecciones = useSolicitarCorrecciones();
  const marcarEntregado = useMarcarEntregado();
  const etiquetarOrientacion = useEtiquetarOrientacion();
  // Galeria de fotos — hooks declarados aqui arriba (antes del `return null`) para no violar
  // las reglas de hooks: todo lo de abajo depende de `entregable`/`usuario` ya existir.
  const inputFotosRef = useRef<HTMLInputElement>(null);
  const [subiendoFotos, setSubiendoFotos] = useState(false);
  const [progresoFotos, setProgresoFotos] = useState<{ actual: number; total: number; pct: number } | null>(null);
  const [errorFotos, setErrorFotos] = useState<string | null>(null);
  const guardarFotos = useGuardarFotos();
  // Galeria APARTE de versiones sin fondo (PNG transparente) — ver `fotosSinFondo` en types.
  const inputSinFondoRef = useRef<HTMLInputElement>(null);
  const [subiendoSinFondo, setSubiendoSinFondo] = useState(false);
  const [errorSinFondo, setErrorSinFondo] = useState<string | null>(null);
  const guardarFotosSinFondo = useGuardarFotosSinFondo();
  // Portadas del video (miniatura para redes) — las sube superadmin/quien edita, Community las baja.
  const inputPortadasRef = useRef<HTMLInputElement>(null);
  const [subiendoPortadas, setSubiendoPortadas] = useState(false);
  const [errorPortadas, setErrorPortadas] = useState<string | null>(null);
  const guardarPortadas = useGuardarPortadas();
  // Se detiene DESPUES de que termine de subir la foto en curso (no a la mitad) — evita dejar un
  // archivo a medio subir en Drive.
  const cancelarFotosRef = useRef(false);
  const actualizarCarpetaFotos = useActualizarCarpetaFotos();
  // Sobre cuales fotos de la galeria es la observacion que se esta escribiendo (indices en
  // `galeriaFotos`, puede ser mas de una) — reemplaza al campo "minuto" de video, que no tiene
  // sentido en una foto. Tocar el icono de una foto la agrega/quita de la seleccion — asi una
  // misma observacion ("estas 3 salen movidas") se amarra a varias de una vez.
  const [fotosComentando, setFotosComentando] = useState<number[]>([]);
  // Vista previa ampliada dentro del mismo dialogo (indice en `galeriaFotos`) — antes tocar una
  // foto mandaba a una pestaña nueva de Drive, sacando a la persona del flujo de revision.
  const [fotoAmpliadaIndex, setFotoAmpliadaIndex] = useState<number | null>(null);
  // Comentario que se esta escribiendo DENTRO de la vista ampliada — separado de `comentario`
  // (el de la columna de Observaciones) para que escribir en uno no pise lo que se tenia
  // empezado en el otro si la persona abre/cierra la vista ampliada a medias.
  const [comentarioLightbox, setComentarioLightbox] = useState("");
  // Antes el <img> de la vista ampliada se insertaba sin alto reservado — hasta que el navegador
  // terminaba de bajar los bytes reales (no solo pedirlos), su caja media ~0px, asi que el
  // dialogo abria colapsado a solo el panel de comentarios de abajo (la imagen "todavia no
  // salia"). Con esto se reserva un alto minimo desde el primer render y se tapa el <img> con un
  // spinner hasta que `onLoad` confirma que si hay algo que mostrar.
  const [fotoAmpliadaCargando, setFotoAmpliadaCargando] = useState(true);

  useEffect(() => {
    // Cambiar de foto en la vista ampliada (flechas) es, para el composer de ahi, una foto
    // distinta — sin esto, un borrador sin enviar en la foto 3 se arrastraba a la foto 4. Y la
    // CARGA es otra foto nueva — sin resetear esto, una foto ya cargada antes se quedaba tapada
    // por el spinner (nunca vuelve a disparar `onLoad` si el navegador la sirve del cache sin
    // red real de por medio en algunos casos) o, al reves, se mostraba la imagen VIEJA mientras
    // cargaba la nueva.
    setComentarioLightbox("");
    setFotoAmpliadaCargando(true);
  }, [fotoAmpliadaIndex]);

  // Total de fotos calculado ANTES del `return null` de abajo (con encadenado opcional, por si
  // `entregable` todavia no llega) para poder usarlo como dependencia de este efecto — las
  // reglas de hooks exigen que todos los hooks se declaren antes de cualquier return condicional.
  const totalFotosParaTeclado = entregable?.fotos?.length ?? (entregable?.urlRevision || entregable?.urlFinal ? 1 : 0);

  // Fuente de verdad local para alternar/reordenar fotos SIN esperar a que la mutacion resuelva y
  // re-renderice con el dato fresco del servidor — dos clicks rapidos (ej. marcar la foto 1 para
  // borrar y luego la foto 2 antes de que la primera mutacion invalide la query, ~200-500ms de
  // red) calculaban su `actual`/`reordenadas` contra el MISMO arreglo de `entregable`
  // desactualizado, perdiendo el primer click. El ref se actualiza SINCRONO en cada toque (no
  // solo cuando llega la respuesta del servidor), asi el segundo click ya ve lo que decidio el
  // primero; el efecto solo resincroniza cuando el dato de verdad cambia desde afuera (otra
  // pestaña, u otro usuario revisando la misma galeria).
  const fotosParaBorrarRef = useRef<string[]>(entregable?.fotosParaBorrar ?? []);
  const galeriaFotosRef = useRef<string[]>(
    entregable?.fotos ?? (entregable?.urlRevision || entregable?.urlFinal ? [entregable.urlRevision || entregable.urlFinal!] : [])
  );
  // Copia en estado para PINTAR las marcas al instante (antes la miniatura esperaba la ida y vuelta
  // al servidor). Mientras haya escrituras de marcas en vuelo no se resincroniza desde el servidor,
  // asi marcar varias rapido no parpadea.
  const [marcadasVista, setMarcadasVista] = useState<string[]>(entregable?.fotosParaBorrar ?? []);
  const escriturasMarcasRef = useRef(0);
  useEffect(() => {
    if (escriturasMarcasRef.current > 0) return;
    fotosParaBorrarRef.current = entregable?.fotosParaBorrar ?? [];
    setMarcadasVista(entregable?.fotosParaBorrar ?? []);
  }, [entregable?.fotosParaBorrar]);
  useEffect(() => {
    galeriaFotosRef.current =
      entregable?.fotos ?? (entregable?.urlRevision || entregable?.urlFinal ? [entregable.urlRevision || entregable.urlFinal!] : []);
  }, [entregable?.fotos, entregable?.urlRevision, entregable?.urlFinal]);
  // La seleccion para comentar guarda POSICIONES — si la galeria cambia de orden/tamaño, se
  // limpia para no amarrar la observacion a la foto equivocada. Clave por contenido (no por
  // referencia del arreglo, que cambia en cada polling aunque las fotos sean las mismas).
  const claveGaleria = (entregable?.fotos ?? []).join("|");
  useEffect(() => {
    setFotosComentando([]);
  }, [claveGaleria]);
  // Vista ampliada: se sigue a la FOTO (URL), no a la posicion. Si otra persona borra/mueve
  // fotos mientras esta abierta, el indice se recalcula; si la foto ya no esta, se cierra —
  // antes el indice quedaba fijo y la observacion se guardaba en la foto que cayo en ese lugar.
  const urlAmpliadaRef = useRef<string | null>(null);
  useEffect(() => {
    const galeria = galeriaFotosRef.current;
    const url = urlAmpliadaRef.current;
    if (fotoAmpliadaIndex == null || !url) return;
    if (galeria[fotoAmpliadaIndex] === url) return;
    const nuevo = galeria.indexOf(url);
    setFotoAmpliadaIndex(nuevo >= 0 ? nuevo : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveGaleria]);
  useEffect(() => {
    urlAmpliadaRef.current = fotoAmpliadaIndex != null ? galeriaFotosRef.current[fotoAmpliadaIndex] ?? null : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fotoAmpliadaIndex]);

  useEffect(() => {
    // Flechas del teclado para moverse entre fotos en la vista ampliada, sin tener que buscar
    // los botones con el mouse. Solo mientras esa vista este abierta, y SOLO si el foco no esta
    // en un campo de texto (si no, escribir un comentario y mover el cursor con las flechas
    // cambiaria de foto por accidente).
    if (fotoAmpliadaIndex == null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") {
        setFotoAmpliadaIndex((i) => (i != null && i > 0 ? i - 1 : i));
      } else if (e.key === "ArrowRight") {
        setFotoAmpliadaIndex((i) => (i != null && i < totalFotosParaTeclado - 1 ? i + 1 : i));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fotoAmpliadaIndex, totalFotosParaTeclado]);

  if (!entregable || !usuario) return null;

  const esResponsable = entregable.responsableId === usuario.id;
  const esAprobador = puedeAprobarEntregables(usuario);
  // Completar un historico ya cerrado (ej. carga masiva sin link real) — superadmin adjunta el
  // archivo SIN reabrirlo a revision ni tocar su estado, a diferencia del flujo normal donde
  // subir manda de vuelta a revision.
  const completandoHistorico =
    usuario.rol === "superadmin" && (entregable.estado === "aprobado" || entregable.estado === "entregado");
  /** Material extra cambiado (version alterna, sin fondo) = vuelve a "En revision" con autor/fecha,
   * para que superadmin/community lo vean arriba. El servidor no deja al lider cambiar estado:
   * en ese caso se omite. Si falla, el archivo ya quedo subido — solo se registra el error. */
  const regresarARevisionPorCambio = async () => {
    if (usuario.rol === "lider_audiovisual" && entregable.estado !== "en_revision") return;
    try {
      await enviarARevision.mutateAsync({
        id: entregable.id,
        urlRevision: (entregable.urlRevision ?? entregable.urlFinal)!,
        ultimaActividad: calcularUltimaActividad(entregable, usuario.id),
      });
    } catch (err) {
      console.error("No se pudo regresar a revision:", err);
    }
  };
  // Ya no hay nada que corregir — las observaciones de correcciones pasadas ya no aportan,
  // se reemplazan por la info de que ya quedo aprobado/entregado.
  const yaResuelto = entregable.estado === "aprobado" || entregable.estado === "entregado";
  // Botones para AGREGAR preparacion (indicaciones, guion, PDF, material, tareas): superadmin/lider,
  // y en un trabajo ya aprobado/entregado solo si lo pide ("Agregar guion, material o tareas").
  // Lo que ya existe se sigue mostrando siempre.
  const editarPrep = puedeAsignarEntregables(usuario) && (!yaResuelto || verPreparacion);
  // Solo quien aprueba (community/superadmin) comenta — el colaborador (responsable) solo VE
  // las observaciones que le dejan y sube el video de nuevo si piden cambios, no comenta su
  // propio material. Mismo criterio que ya se aplico en guiones (puedeComentarGuion).
  const puedeComentar = esAprobador;
  // La version ALTERNA es la misma pieza en la otra orientacion (ej. "Saco" vertical Y
  // horizontal) — no un entregable aparte. `slotActivo` decide cual de las dos se esta viendo.
  const linkPrincipal = entregable.urlRevision || entregable.urlFinal;
  const linkAlt = entregable.urlRevisionAlt || entregable.urlFinalAlt;
  const tieneAlt = Boolean(linkAlt);
  const verAlt = slotActivo === "alt" && tieneAlt;
  const linkActual = verAlt ? linkAlt : linkPrincipal;
  const preview = linkActual ? driveUrlAPreview(linkActual) : null;
  const fileIdActual = linkActual ? extraerFileIdDrive(linkActual) : null;
  // Diseño grafico (imagen, PSD, AI, PDF...) no es un video — el reproductor propio
  // (DriveVideoPlayer) asume duracion/orientacion de video y no aplica aqui. Para este tipo se
  // usa directo el iframe de vista previa de Drive (si hay link) — Drive previsualiza imagenes,
  // PDFs y la mayoria de formatos de diseño sin necesitar un visor a la medida.
  const esDiseno = entregable.tipo === "diseno_grafico";
  // Cambios en pagina web: el "material" es UNA captura de pantalla (imagen), igual que diseño
  // en mecanica de subida/visor — nunca video, nunca galeria. Lleva ademas el link de la pagina
  // (`entregable.urlPaginaWeb`), mostrado aparte (ver mas abajo).
  const esPaginaWeb = entregable.tipo === "pagina_web";
  // Fotografia (generica, producto o industrial) usa galeria ordenada de imagenes, no un solo
  // archivo de video — nada de orientacion horizontal/vertical ni reproductor de video aplica
  // aqui (ver bloqueGaleriaFotos mas abajo, que reemplaza a bloqueVideo para este tipo).
  const esFoto = esCategoriaFotografia(entregable.tipo);
  // Diseño y pagina web comparten la misma mecanica de "una sola imagen, sin video, sin
  // orientacion, sin version alterna" — se agrupan aqui para no repetir `esDiseno || esPaginaWeb`
  // en cada condicion mecanica de abajo. El TEXTO (etiquetas, titulos) si distingue cada uno.
  const esImagenUnica = esDiseno || esPaginaWeb;
  // Para notificaciones/mensajes genericos — "tu video" no tiene sentido en un entregable que es
  // una foto, un diseño o un cambio de pagina web.
  const sustantivoMaterial = esFoto ? "fotografia" : esDiseno ? "diseño" : esPaginaWeb ? "captura" : "video";
  // En video, las observaciones se leen mejor en el orden en que pasan EN el video, no en el
  // orden en que se escribieron — las sin minuto reconocible (o las de una galeria de fotos,
  // "Foto 3") se quedan al final, sin reordenar entre ellas.
  const comentariosOrdenados = esFoto
    ? comentarios
    : [...comentarios].sort((a, b) => {
        const ta = a.momento ? parsearMomento(a.momento) : null;
        const tb = b.momento ? parsearMomento(b.momento) : null;
        if (ta == null && tb == null) return 0;
        if (ta == null) return 1;
        if (tb == null) return -1;
        return ta - tb;
      });
  // Compatibilidad con entregables de fotografia creados ANTES de que existiera `fotos` (o
  // cargados como historico con un solo archivo): se muestran como galeria de una sola foto en
  // vez de quedar vacios.
  const galeriaFotos = entregable.fotos ?? (linkPrincipal ? [linkPrincipal] : []);
  // Fotos de cada observacion, calculado UNA vez por render (galerias de cientos de fotos).
  const clavesGaleria = galeriaFotos.map(claveFoto);
  const fotosPorComentario = new Map(
    comentarios.map((c) => [c.id, indicesFotosComentario(c, galeriaFotos, clavesGaleria)] as const)
  );
  const fotosDe = (c: ComentarioEntregable) => fotosPorComentario.get(c.id) ?? [];
  // El reproductor propio pide el video a `/api/drive-video` con una cuenta de servicio fija,
  // autenticado con la cookie de sesion — no hace falta ningun token aparte.
  const usaPlayerPropio = Boolean(fileIdActual && !errorPlayerPropio && !esImagenUnica && !esFoto);
  const modoVisor: "player" | "preview" | "link" | "vacio" = usaPlayerPropio
    ? "player"
    : preview
      ? "preview"
      : linkActual
        ? "link"
        : "vacio";
  // Solo se abre el layout ancho a dos columnas cuando de verdad hay un video/foto que ver.
  // Para un link suelto, un estado vacio o el aviso de conectar Drive, un dialogo angosto se lee mejor.
  const layoutLado = modoVisor === "player" || modoVisor === "preview" || esFoto;

  /**
   * Respeta `notificacionesSistema` del gestor de requisiciones: si el lider se lo apago, no se
   * le crea la notificacion dentro del sistema. Para cualquier otro rol (y mientras la lista de
   * usuarios aun no carga) no hay restriccion y se notifica igual que siempre.
   */
  const notificarA = (paraUsuarioId: string, texto: string) => {
    const destinatario = usuarios.find((u) => u.id === paraUsuarioId);
    if (!gestorTienePermiso(destinatario, "notificacionesSistema")) return;
    crearNotificacion({ paraUsuarioId, texto, entregableId: entregable.id });
  };

  /** Avisa a quien aprueba (community) que hay material nuevo o actualizado para revisar —
   * no se sabe de antemano quien vera el dialogo, asi que se manda a todos los que podrian
   * aprobar (mismo criterio que el boton Aprobar: `esGestorRequisiciones`/superadmin). */
  const notificarRevisores = (texto: string) => {
    // Community/gestor solo si esta asignado como revisor del proyecto (mismo filtro que el servidor).
    const revisoresProyecto = [
      ...(proyectos.find((p) => p.id === entregable.proyectoId)?.revisoresIds ?? []),
      ...(entregable.revisoresIds ?? []),
    ];
    usuarios
      .filter(
        (u) =>
          u.activo &&
          u.id !== usuario.id &&
          (u.rol === "superadmin" ||
            u.rol === "aprobador_departamental" ||
            (esGestorRequisiciones(u) && (u.rol === "lider_audiovisual" || revisoresProyecto.includes(u.id))))
      )
      .forEach((u) => notificarA(u.id, texto));
  };

  const onSeleccionarArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    // Este boton es siempre para la version PRINCIPAL, sin importar cual pestaña (vertical/
    // horizontal) se este viendo en ese momento — la version alterna tiene su propio boton
    // (ver onSeleccionarArchivoAlt).
    const yaHabiaVideo = Boolean(linkPrincipal);
    setErrorSubida(null);
    setSubiendo(true);
    setProgreso(0);
    // Tarea en la cola GLOBAL (ver UploadQueueContext) — sigue corriendo y mostrando su progreso
    // aunque la persona cierre este dialogo antes de que termine.
    const tareaId = iniciarTarea(
      `${esDiseno ? "Diseño" : esPaginaWeb ? "Captura" : "Video"}: ${entregable.nombre}`
    );
    try {
      const fileIdExistente = linkPrincipal ? extraerFileIdDrive(linkPrincipal) ?? undefined : undefined;
      const subido = await subirArchivoCentralizado(file, {
        signal: senalDe(tareaId),
        nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre}`,
        nombreCarpeta: nombreProyecto ?? "Sin proyecto",
        subcarpeta: esDiseno ? "Diseños" : esPaginaWeb ? "Capturas de pagina" : "Videos",
        fileIdExistente,
        onProgress: (pct) => {
          setProgreso(pct);
          actualizarProgreso(tareaId, pct);
        },
      });
      // Si la orientacion ya se sabia (correccion/reemplazo de un video previo) se mantiene esa
      // — solo se usa lo elegido a mano cuando es la primera subida.
      const orientacionAEnviar = entregable.orientacionVideo ?? orientacionSubida;
      if (completandoHistorico) {
        await adjuntarMaterialHistorico.mutateAsync({
          id: entregable.id,
          urlFinal: subido.previewUrl,
          ...(esImagenUnica ? {} : { orientacionVideo: orientacionAEnviar }),
        });
      } else {
        await enviarARevision.mutateAsync({
          id: entregable.id,
          urlRevision: subido.previewUrl,
          ...(esImagenUnica ? {} : { orientacionVideo: orientacionAEnviar }),
          ultimaActividad: calcularUltimaActividad(entregable, usuario.id),
        });
        // Quien sube ya corrigio lo que se le pidio — las observaciones pendientes quedan
        // marcadas "corregido" para que el aprobador vea de una cuales ya se atendieron al
        // volver a revisar (no significa que el aprobador ya este de acuerdo, solo que del lado
        // del responsable ya quedaron atendidas). Con `await` + catch propio en vez de
        // "mutate()" sin mas: antes, si esto fallaba (ej. permiso), quedaba en silencio total —
        // el video si quedaba subido pero nadie se enteraba de que esto no se marco.
        if (yaHabiaVideo) {
          try {
            await marcarComentariosCorregidos.mutateAsync();
          } catch (err) {
            console.error("No se pudieron marcar las observaciones como corregidas:", err);
          }
        }
        notificarRevisores(
          `${nombreResponsable} ${yaHabiaVideo ? "actualizo" : "agrego"} el video de "${entregable.nombre}".`
        );
      }
      setSlotActivo("principal");
      marcarLista(tareaId);
    } catch (err) {
      const mensaje = mensajeErrorAuth(err);
      setErrorSubida(mensaje);
      marcarError(tareaId, mensaje);
    } finally {
      setSubiendo(false);
    }
  };

  // Archivos finales de DISEÑO etiquetados — independiente del slot principal (ese sigue siendo
  // la vista previa). Subir un subtipo que ya existia REEMPLAZA ese archivo (mismo fileId de
  // Drive), no acumula copias — igual que el slot principal de video.
  const ACCEPT_POR_SUBTIPO: Record<ArchivoDisenoSubtipo, string> = {
    editable: ".ai,.psd,.fig,.sketch,.eps,.svg",
    pdf_final: ".pdf",
    logo: ".svg,.png,.ai,.eps",
  };

  const onSeleccionarArchivoDiseno = (subtipo: ArchivoDisenoSubtipo) => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorDiseno(null);
    setSubiendoSubtipo(subtipo);
    const tareaId = iniciarTarea(`${DISENO_SUBTIPO_LABELS[subtipo]}: ${entregable.nombre}`);
    try {
      const existente = (entregable.archivosDiseno ?? []).find((a) => a.subtipo === subtipo);
      const subido = await subirArchivoCentralizado(file, {
        signal: senalDe(tareaId),
        nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} - ${DISENO_SUBTIPO_LABELS[subtipo]}`,
        nombreCarpeta: nombreProyecto ?? "Sin proyecto",
        subcarpeta: "Diseños",
        fileIdExistente: existente?.fileId,
        onProgress: (pct) => actualizarProgreso(tareaId, pct),
      });
      const sinEsteSubtipo = (entregable.archivosDiseno ?? []).filter((a) => a.subtipo !== subtipo);
      const nuevo: ArchivoDiseno = { id: subido.id, nombre: file.name, url: subido.viewUrl, fileId: subido.id, subtipo };
      await actualizarArchivosDiseno.mutateAsync({ id: entregable.id, archivosDiseno: [...sinEsteSubtipo, nuevo] });
      // Si nadie subio nada arriba en "Subir diseño a Drive" (vista previa principal), este
      // archivo final YA ES el material — sin esto, alguien cargaba los tres archivos finales
      // y el entregable se quedaba "Pendiente" para siempre, porque el estado nunca se movia.
      // Cualquier cambio (no solo el primero) regresa a revision con fecha/autor del cambio —
      // antes reemplazar un archivo final dejaba el estado igual y nadie se enteraba.
      if (!completandoHistorico && !(usuario.rol === "lider_audiovisual" && entregable.estado !== "en_revision")) {
        await enviarARevision.mutateAsync({
          id: entregable.id,
          urlRevision: entregable.urlRevision ?? entregable.urlFinal ?? subido.previewUrl,
          ultimaActividad: calcularUltimaActividad(entregable, usuario.id),
        });
        notificarRevisores(`${nombreResponsable} agrego el diseño de "${entregable.nombre}".`);
      }
      marcarLista(tareaId);
    } catch (err) {
      const mensaje = mensajeErrorAuth(err);
      setErrorDiseno(mensaje);
      marcarError(tareaId, mensaje);
    } finally {
      setSubiendoSubtipo(null);
    }
  };

  const onEliminarArchivoDiseno = async (subtipo: ArchivoDisenoSubtipo) => {
    const archivo = (entregable.archivosDiseno ?? []).find((a) => a.subtipo === subtipo);
    if (!archivo) return;
    if (archivo.fileId) {
      try {
        await moverABasuraDrive(archivo.fileId);
      } catch {
        // Si falla borrar en Drive, igual se quita de la lista — no bloquea al usuario por un
        // problema de Drive, puede volver a subir encima despues.
      }
    }
    await actualizarArchivosDiseno.mutateAsync({
      id: entregable.id,
      archivosDiseno: (entregable.archivosDiseno ?? []).filter((a) => a.subtipo !== subtipo),
    });
  };

  // Version ALTERNA: la misma pieza en la otra orientacion (ej. "Saco" vertical Y horizontal).
  // No manda a revision ni toca `estado` — la version principal ya sigue su propio flujo, esta
  // solo agrega el archivo adicional. Siempre se ofrece la orientacion contraria a la principal
  // por default (para eso existe este boton), pero no se fuerza si el usuario prefiere otra.
  const orientacionAltSugerida: "vertical" | "horizontal" =
    entregable.orientacionVideo === "vertical" ? "horizontal" : "vertical";

  const onSeleccionarArchivoAlt = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorSubidaAlt(null);
    setSubiendoAlt(true);
    setProgresoAlt(0);
    const tareaId = iniciarTarea(`Video (${orientacionAltSugerida}): ${entregable.nombre}`);
    try {
      const fileIdExistente = linkAlt ? extraerFileIdDrive(linkAlt) ?? undefined : undefined;
      const subido = await subirArchivoCentralizado(file, {
        signal: senalDe(tareaId),
        nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} (${orientacionAltSugerida})`,
        nombreCarpeta: nombreProyecto ?? "Sin proyecto",
        subcarpeta: "Videos",
        fileIdExistente,
        onProgress: (pct) => {
          setProgresoAlt(pct);
          actualizarProgreso(tareaId, pct);
        },
      });
      await agregarVersionAlterna.mutateAsync({
        id: entregable.id,
        url: subido.previewUrl,
        orientacionVideoAlt: entregable.orientacionVideoAlt ?? orientacionAltSugerida,
        comoHistorico: completandoHistorico,
      });
      // Version alterna nueva/reemplazada = cambio: regresa a revision para llevar control.
      if (!completandoHistorico && (entregable.urlRevision || entregable.urlFinal)) {
        await regresarARevisionPorCambio();
      }
      setSlotActivo("alt");
      marcarLista(tareaId);
      if (!completandoHistorico) {
        notificarRevisores(
          `${nombreResponsable} agrego la version ${orientacionAltSugerida} de "${entregable.nombre}".`
        );
      }
    } catch (err) {
      const mensaje = mensajeErrorAuth(err);
      setErrorSubidaAlt(mensaje);
      marcarError(tareaId, mensaje);
    } finally {
      setSubiendoAlt(false);
    }
  };

  // Galeria de fotos: subir siempre AGREGA archivos nuevos al final (nunca reemplaza uno
  // existente, a diferencia del video) — una sesion de fotos crece, no se "corrige" reemplazando
  // la misma foto. Reordenar/quitar reescriben el arreglo completo via guardarFotos.
  const onSeleccionarFotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (archivos.length === 0) return;

    // Carpeta YA conocida (de una subida anterior, o del backfill de "Obtener link") — subir
    // directo ahi evita que una foto mas quede en una carpeta distinta si el proyecto se
    // renombro o se borro desde entonces (`nombreProyecto` resolveria otra cosa, ej.
    // "Proyecto eliminado"). Sin esto, "todas dentro" se rompia con el tiempo.
    const carpetaIdConocida = entregable.carpetaFotosUrl ? extraerCarpetaIdDrive(entregable.carpetaFotosUrl) : null;

    cancelarFotosRef.current = false;
    setErrorFotos(null);
    setSubiendoFotos(true);
    const tareaId = iniciarTarea(
      `${archivos.length > 1 ? `${archivos.length} fotos` : "Foto"}: ${entregable.nombre}`
    );
    tareaFotosRef.current = tareaId;
    const senal = senalDe(tareaId);
    try {
      let carpetaUrl: string | undefined;
      // Antes: una por una, y cada foto volvia a buscar la carpeta en Drive y a compartirla
      // (100 fotos = cientos de llamadas en fila). Ahora la primera resuelve la carpeta (si no se
      // conocia) y las demas suben de FOTOS_EN_PARALELO a la vez directo a esa carpeta.
      let carpetaId = carpetaIdConocida ?? undefined;
      // Fotografia de producto con destino de Catálogo: todas a Catálogo/<division>/<producto>
      // (la carpeta se resuelve UNA vez aqui; despues queda en carpetaFotosUrl).
      if (!carpetaId && entregable.destinoCatalogo) {
        carpetaId = await carpetaDestino({
          division: entregable.destinoCatalogo.division,
          catalogo: true,
          producto: entregable.destinoCatalogo.producto,
        });
        carpetaUrl = `https://drive.google.com/drive/folders/${carpetaId}`;
      }
      const pcts = new Array<number>(archivos.length).fill(0);
      let terminadas = 0;
      const reportar = () => {
        const total = pcts.reduce((a, b) => a + b, 0) / archivos.length;
        setProgresoFotos({ actual: terminadas, total: archivos.length, pct: Math.round(total) });
        actualizarProgreso(tareaId, Math.round(total), { hechos: terminadas, total: archivos.length });
      };
      const subirUna = async (file: File, i: number) => {
        if (cancelarFotosRef.current) throw errorCancelada();
        const subida = await subirArchivoCentralizado(file, {
          nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} (foto ${galeriaFotos.length + i + 1})`,
          nombreCarpeta: nombreProyecto ?? "Sin proyecto",
          subcarpeta: "Fotografias",
          carpetaIdDestino: carpetaId,
          signal: senal,
          onProgress: (pct) => {
            pcts[i] = pct;
            reportar();
          },
        });
        carpetaUrl ??= subida.carpetaUrl;
        carpetaId ??= subida.carpetaId;
        pcts[i] = 100;
        terminadas++;
        reportar();
        return subida.previewUrl;
      };
      const resultados: (string | undefined)[] = new Array(archivos.length);
      let errorSubida: unknown;
      let desde = 0;
      // Sin carpeta conocida: de una en una hasta que alguna la resuelva (si la primera falla,
      // no se tira todo el lote); en paralelo crearian carpetas repetidas.
      while (!carpetaId && desde < archivos.length && !senal?.aborted && !cancelarFotosRef.current) {
        try {
          resultados[desde] = await subirUna(archivos[desde], desde);
        } catch (e) {
          errorSubida ??= e;
          if (esCancelada(e)) break;
        }
        desde++;
      }
      if (!esCancelada(errorSubida) && desde < archivos.length) {
        const r = await enParalelo(archivos.slice(desde), FOTOS_EN_PARALELO, (f, j) => subirUna(f, desde + j), {
          continuarSiFalla: true,
        });
        r.resultados.forEach((u, j) => (resultados[desde + j] = u));
        errorSubida ??= r.error;
      }
      // En el orden en que se eligieron (aunque terminen en otro orden).
      const nuevas = resultados.filter((u): u is string => Boolean(u));
      const cancelada = cancelarFotosRef.current || esCancelada(errorSubida) || Boolean(senal?.aborted);
      if (errorSubida !== undefined && !cancelada && nuevas.length === 0) throw errorSubida;
      if (nuevas.length > 0) {
        await guardarFotos.mutateAsync({
          id: entregable.id,
          fotos: [...galeriaFotos, ...nuevas],
          comoHistorico: completandoHistorico,
          // Una vez que el entregable ya tiene carpeta conocida, no hace falta pisarla cada vez.
          carpetaFotosUrl: entregable.carpetaFotosUrl ?? carpetaUrl,
          ...(completandoHistorico ? {} : { ultimaActividad: calcularUltimaActividad(entregable, usuario.id) }),
        });
        if (!completandoHistorico) {
          if (galeriaFotos.length > 0) {
            try {
              // Fotos NUEVAS no corrigen observaciones de fotos existentes — esas se corrigen
              // con "Subir correccion" sobre la foto en cuestion (onReemplazarFoto).
              await marcarComentariosCorregidos.mutateAsync(true);
            } catch (err) {
              console.error("No se pudieron marcar las observaciones como corregidas:", err);
            }
          }
          notificarRevisores(
            `${nombreResponsable} agrego ${nuevas.length > 1 ? `${nuevas.length} fotos` : "una foto"} a "${entregable.nombre}".`
          );
        }
      }
      if (nuevas.length < archivos.length) {
        setErrorFotos(
          cancelada
            ? `Detenido: se subieron ${nuevas.length} de ${archivos.length} fotos.`
            : `Se subieron ${nuevas.length} de ${archivos.length} fotos. ${mensajeErrorAuth(errorSubida)}`
        );
      }
      if (cancelada) cancelarTarea(tareaId);
      else if (nuevas.length < archivos.length) marcarError(tareaId, `Faltaron ${archivos.length - nuevas.length} fotos.`);
      else marcarLista(tareaId);
    } catch (err) {
      const mensaje = mensajeErrorAuth(err);
      setErrorFotos(mensaje);
      marcarError(tareaId, mensaje);
    } finally {
      setSubiendoFotos(false);
      setProgresoFotos(null);
    }
  };

  // Superadmin: fotos que ya estaban en una carpeta de la Biblioteca (subidas a mano) se
  // vinculan tal cual a la galeria, sin volver a subirlas. Cuenta igual que subirlas.
  const onVincularCarpeta = async ({ fileIds, carpetaId, reemplazar }: { fileIds: string[]; carpetaId: string; reemplazar: boolean }) => {
    const base = reemplazar ? [] : galeriaFotos;
    const nuevas = fileIds.map((id) => `https://drive.google.com/file/d/${id}/preview`).filter((u) => !base.includes(u));
    if (nuevas.length === 0 && !reemplazar) throw new Error("Esas fotos ya están en la galería.");
    await guardarFotos.mutateAsync({
      id: entregable.id,
      fotos: [...base, ...nuevas],
      comoHistorico: completandoHistorico,
      carpetaFotosUrl: `https://drive.google.com/drive/folders/${carpetaId}`,
      ...(completandoHistorico ? {} : { ultimaActividad: calcularUltimaActividad(entregable, usuario.id) }),
    });
    if (!completandoHistorico) {
      notificarRevisores(`Se vincularon ${nuevas.length} fotos ya subidas a "${entregable.nombre}".`);
    }
  };

  const onDetenerSubidaFotos = () => {
    cancelarFotosRef.current = true;
    if (tareaFotosRef.current) cancelarTarea(tareaFotosRef.current);
  };

  // Galeria aparte de versiones SIN FONDO (PNG transparente) — no toca `fotos`/portada/estado,
  // es material adicional. Solo PNG: un JPG no puede tener transparencia real, aceptarlo
  // igual confundiria (se veria "sin fondo" pero con fondo blanco solido adentro del archivo).
  const onSeleccionarFotosSinFondo = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (archivos.length === 0) return;

    setErrorSinFondo(null);
    setSubiendoSinFondo(true);
    const tareaId = iniciarTarea(
      `${archivos.length > 1 ? `${archivos.length} fotos sin fondo` : "Foto sin fondo"}: ${entregable.nombre}`
    );
    try {
      const nuevas: string[] = [];
      for (let i = 0; i < archivos.length; i++) {
        const subida = await subirArchivoCentralizado(archivos[i], {
          signal: senalDe(tareaId),
          nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} (sin fondo ${(entregable.fotosSinFondo?.length ?? 0) + nuevas.length + 1})`,
          nombreCarpeta: nombreProyecto ?? "Sin proyecto",
          subcarpeta: "Fotografias sin fondo",
          onProgress: (pct) => actualizarProgreso(tareaId, Math.round(((i + pct / 100) / archivos.length) * 100)),
        });
        nuevas.push(subida.previewUrl);
      }
      await guardarFotosSinFondo.mutateAsync({
        id: entregable.id,
        fotosSinFondo: [...(entregable.fotosSinFondo ?? []), ...nuevas],
      });
      if (!completandoHistorico && (entregable.urlRevision || entregable.urlFinal)) {
        await regresarARevisionPorCambio();
      }
      marcarLista(tareaId);
    } catch (err) {
      const mensaje = mensajeErrorAuth(err);
      setErrorSinFondo(mensaje);
      marcarError(tareaId, mensaje);
    } finally {
      setSubiendoSinFondo(false);
    }
  };

  const onSeleccionarPortadas = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (archivos.length === 0) return;
    setErrorPortadas(null);
    setSubiendoPortadas(true);
    const tareaId = iniciarTarea(`${archivos.length > 1 ? `${archivos.length} portadas` : "Portada"}: ${entregable.nombre}`);
    const base = entregable.portadas?.length ?? 0;
    try {
      const nuevas: string[] = [];
      for (let i = 0; i < archivos.length; i++) {
        const subida = await subirArchivoCentralizado(archivos[i], {
          signal: senalDe(tareaId),
          nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} (portada ${base + i + 1})`,
          nombreCarpeta: nombreProyecto ?? "Sin proyecto",
          subcarpeta: "Portadas",
          onProgress: (pct) =>
            actualizarProgreso(tareaId, Math.round(((i + pct / 100) / archivos.length) * 100), {
              hechos: i,
              total: archivos.length,
            }),
        });
        nuevas.push(subida.previewUrl);
      }
      await guardarPortadas.mutateAsync({ id: entregable.id, portadas: [...(entregable.portadas ?? []), ...nuevas] });
      marcarLista(tareaId);
    } catch (err) {
      if (esCancelada(err)) return;
      const mensaje = mensajeErrorAuth(err);
      setErrorPortadas(mensaje);
      marcarError(tareaId, mensaje);
    } finally {
      setSubiendoPortadas(false);
    }
  };

  const onEliminarPortada = async (url: string) => {
    await guardarPortadas.mutateAsync({
      id: entregable.id,
      portadas: (entregable.portadas ?? []).filter((f) => f !== url),
    });
  };

  const onEliminarFotoSinFondo = async (url: string) => {
    await guardarFotosSinFondo.mutateAsync({
      id: entregable.id,
      fotosSinFondo: (entregable.fotosSinFondo ?? []).filter((f) => f !== url),
    });
  };

  // "Cambios en pagina web" no sube ningun archivo — el material ES la pagina en vivo
  // (`entregable.urlPaginaWeb`, capturado desde que se creo el entregable). Mandar a revision
  // aqui solo significa "ya hice los cambios ahi, avisale a Community" — se reusa el mismo
  // urlRevision/estado de siempre para que Aprobar/Marcar entregado sigan funcionando igual,
  // solo que en vez de un archivo de Drive, `urlRevision` guarda el link real de la pagina.
  const onEnviarPaginaWeb = async () => {
    if (!entregable.urlPaginaWeb) return;
    const yaHabiaEnvio = Boolean(linkPrincipal);
    setErrorSubida(null);
    setSubiendo(true);
    try {
      await enviarARevision.mutateAsync({
        id: entregable.id,
        urlRevision: entregable.urlPaginaWeb,
        ultimaActividad: calcularUltimaActividad(entregable, usuario.id),
      });
      if (yaHabiaEnvio) {
        try {
          await marcarComentariosCorregidos.mutateAsync();
        } catch (err) {
          console.error("No se pudieron marcar las observaciones como corregidas:", err);
        }
      }
      notificarRevisores(
        `${nombreResponsable} ${yaHabiaEnvio ? "actualizo" : "mando a revisar"} los cambios de la página "${entregable.nombre}".`
      );
    } catch (err) {
      setErrorSubida(mensajeErrorAuth(err));
    } finally {
      setSubiendo(false);
    }
  };

  /** Observaciones viejas (solo "Foto N" en `momento`): se amarran a la foto que HOY ocupa ese
   * numero, ANTES de cambiar el orden de la galeria — si no, al borrar/mover se correrian. */
  const anclasLegacy = (galeria: string[]) =>
    comentarios
      .filter((c) => !c.fotosRef?.length && c.momento && /^Fotos? /.test(c.momento))
      .map((c) => ({ comentarioId: c.id, fotosRef: indicesFotosComentario(c, galeria).map((i) => galeria[i]) }))
      .filter((a) => a.fotosRef.length > 0);

  const fijarAnclasLegacy = async (galeria: string[]) => {
    const anclas = anclasLegacy(galeria);
    if (anclas.length === 0) return;
    try {
      await anclarFotos.mutateAsync({ anclas });
    } catch (err) {
      console.error("No se pudieron amarrar las observaciones a sus fotos:", err);
    }
  };

  const onEliminarFoto = async (url: string) => {
    setErrorFotos(null);
    await fijarAnclasLegacy(galeriaFotosRef.current);
    // Mismo criterio que onMoverFoto/onEliminarFotosMarcadas: calcular contra `galeriaFotosRef`
    // (no contra `galeriaFotos`, que viene del `entregable` de este render) y actualizar el ref
    // de inmediato — sin esto, borrar dos fotos distintas de un jalon (antes de que la primera
    // mutacion invalide la query y re-renderice, ~200-500ms de red) calculaba ambas contra el
    // MISMO arreglo desactualizado, y la segunda escritura pisaba a la primera (solo una foto
    // terminaba borrada de verdad en el servidor).
    const nuevaGaleria = galeriaFotosRef.current.filter((f) => f !== url);
    galeriaFotosRef.current = nuevaGaleria;
    guardarFotos.mutate({
      id: entregable.id,
      fotos: nuevaGaleria,
      comoHistorico: completandoHistorico,
    });
    // La galeria ya se actualiza arriba sin esperar a Drive — "ya no la quiero" se refleja de
    // inmediato aqui. Borrar el archivo de verdad es best-effort: si falla (ej. foto de antes de
    // centralizar, sin permiso de edicion), se avisa pero la foto de todos modos ya desaparecio
    // de la galeria.
    const fileId = extraerFileIdDrive(url);
    if (fileId) {
      try {
        await moverABasuraDrive(fileId);
      } catch (err) {
        setErrorFotos(
          `La foto se quito de la galeria, pero no se pudo borrar en Drive: ${
            err instanceof Error ? err.message : "error desconocido"
          }`
        );
      }
    }
  };

  // Triage rapido: marcar una foto para borrar NO la borra todavia — solo la deja señalada (ring
  // rojo + opacidad baja en la miniatura) para revisar la sesion completa de un jalon y confirmar
  // el borrado masivo al final (ver onEliminarFotosMarcadas), en vez de decidir foto por foto.
  const fotosParaBorrar = marcadasVista;
  const fijarMarcas = (nuevo: string[]) => {
    fotosParaBorrarRef.current = nuevo;
    setMarcadasVista(nuevo);
    escriturasMarcasRef.current++;
    marcarFotosParaBorrar.mutate(
      { id: entregable.id, fotosParaBorrar: nuevo },
      { onSettled: () => { escriturasMarcasRef.current = Math.max(0, escriturasMarcasRef.current - 1); } }
    );
  };
  const onAlternarParaBorrar = (url: string, marcar: boolean) => {
    const actual = fotosParaBorrarRef.current;
    fijarMarcas(marcar ? [...new Set([...actual, url])] : actual.filter((u) => u !== url));
  };

  // Confirmacion centrada antes de quitar las marcadas: "solo quitar del entregable" (no toca
  // Drive — para fotos vinculadas por error desde una carpeta propia) o "quitar y borrar en Drive".
  const onMarcarTodasParaBorrar = (marcar: boolean) => {
    fijarMarcas(marcar ? [...galeriaFotosRef.current] : []);
  };

  const onEliminarFotosMarcadas = async (borrarEnDrive: boolean) => {
    const marcadas = fotosParaBorrarRef.current;
    if (marcadas.length === 0) return;
    setErrorFotos(null);
    await fijarAnclasLegacy(galeriaFotosRef.current);
    // Una sola escritura con el arreglo YA filtrado — si se llamara onEliminarFoto() una vez por
    // cada marcada, cada llamada calcularia su `fotos.filter` contra el MISMO arreglo original
    // (closure sin refrescar entre llamadas) y solo sobreviviria el ultimo intento, perdiendo las
    // demas.
    const nuevaGaleria = galeriaFotosRef.current.filter((f) => !marcadas.includes(f));
    galeriaFotosRef.current = nuevaGaleria;
    fotosParaBorrarRef.current = [];
    setMarcadasVista([]);
    await guardarFotos.mutateAsync({
      id: entregable.id,
      fotos: nuevaGaleria,
      comoHistorico: completandoHistorico,
    });
    marcarFotosParaBorrar.mutate({ id: entregable.id, fotosParaBorrar: [] });
    // La carpeta ligada se recalcula con las fotos que quedan (ej. se quitaron las de una carpeta
    // vinculada por error: "Drive" vuelve a llevar a la de las fotos buenas). Sin fotos, se quita.
    if (nuevaGaleria.length === 0) {
      if (entregable.carpetaFotosUrl) actualizarCarpetaFotos.mutate({ id: entregable.id, carpetaFotosUrl: "" });
    } else {
      void onObtenerCarpeta();
    }
    if (!borrarEnDrive) return;
    let protegidas = 0;
    for (const url of marcadas) {
      const fileId = extraerFileIdDrive(url);
      if (fileId) {
        try {
          await moverABasuraDrive(fileId);
        } catch (err) {
          // best-effort — la foto ya se quito de la galeria de todos modos. Las de la Biblioteca
          // el servidor se niega a borrarlas (se cuentan para avisar).
          if (err instanceof Error && err.message.includes("Biblioteca")) protegidas++;
        }
      }
    }
    if (protegidas > 0) {
      setErrorFotos(`${protegidas} foto(s) eran de una carpeta de la Biblioteca: se quitaron del entregable pero no se borraron de Drive.`);
    }
  };

  const onMoverFoto = (indice: number, direccion: -1 | 1) => {
    const destino = indice + direccion;
    const actual = galeriaFotosRef.current;
    if (destino < 0 || destino >= actual.length) return;
    const reordenadas = [...actual];
    [reordenadas[indice], reordenadas[destino]] = [reordenadas[destino], reordenadas[indice]];
    galeriaFotosRef.current = reordenadas;
    void fijarAnclasLegacy(actual);
    guardarFotos.mutate({ id: entregable.id, fotos: reordenadas, comoHistorico: completandoHistorico });
  };

  /** Subir la correccion de UNA foto: la nueva ocupa el MISMO lugar de la galeria, sus
   * observaciones pasan a la nueva (marcadas "Corregido" si solo eran de esa foto) y la vieja
   * va a la papelera de Drive (recuperable 30 dias). */
  const onReemplazarFoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    const vieja = fotoAReemplazar;
    setFotoAReemplazar(null);
    if (!archivo || !vieja) return;
    const indice = galeriaFotosRef.current.indexOf(vieja);
    if (indice < 0) {
      setErrorFotos("Esa foto ya no esta en la galeria.");
      return;
    }
    const carpetaIdConocida = entregable.carpetaFotosUrl ? extraerCarpetaIdDrive(entregable.carpetaFotosUrl) : null;
    setErrorFotos(null);
    setReemplazandoFoto(true);
    const tareaId = iniciarTarea(`Correccion foto ${indice + 1}: ${entregable.nombre}`);
    try {
      const subida = await subirArchivoCentralizado(archivo, {
        signal: senalDe(tareaId),
        nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} (foto ${indice + 1} correccion)`,
        nombreCarpeta: nombreProyecto ?? "Sin proyecto",
        subcarpeta: "Fotografias",
        carpetaIdDestino: carpetaIdConocida ?? undefined,
        onProgress: (pct) => actualizarProgreso(tareaId, pct),
      });
      const nueva = subida.previewUrl;
      // Anclas legacy contra la galeria de ANTES del cambio, y en la misma llamada el paso de
      // vieja -> nueva (el servidor aplica las anclas primero).
      const anclas = anclasLegacy(galeriaFotosRef.current);
      const nuevaGaleria = galeriaFotosRef.current.map((u) => (u === vieja ? nueva : u));
      galeriaFotosRef.current = nuevaGaleria;
      fotosParaBorrarRef.current = fotosParaBorrarRef.current.filter((u) => u !== vieja);
      setMarcadasVista(fotosParaBorrarRef.current);
      await guardarFotos.mutateAsync({
        id: entregable.id,
        fotos: nuevaGaleria,
        comoHistorico: completandoHistorico,
        carpetaFotosUrl: entregable.carpetaFotosUrl ?? subida.carpetaUrl,
        ...(completandoHistorico ? {} : { ultimaActividad: calcularUltimaActividad(entregable, usuario.id) }),
      });
      try {
        await anclarFotos.mutateAsync({ anclas, reemplazo: { de: vieja, a: nueva } });
      } catch (err) {
        console.error("No se pudieron pasar las observaciones a la foto nueva:", err);
      }
      if (!completandoHistorico) {
        notificarRevisores(`${nombreResponsable} subio la correccion de la foto ${indice + 1} de "${entregable.nombre}".`);
      }
      marcarLista(tareaId);
      const fileIdViejo = extraerFileIdDrive(vieja);
      if (fileIdViejo) {
        try {
          await moverABasuraDrive(fileIdViejo);
        } catch {
          // best-effort — la foto vieja ya salio de la galeria.
        }
      }
    } catch (err) {
      const mensaje = mensajeErrorAuth(err);
      setErrorFotos(mensaje);
      marcarError(tareaId, mensaje);
    } finally {
      setReemplazandoFoto(false);
    }
  };

  const pedirReemplazoFoto = (url: string) => {
    setFotoAReemplazar(url);
    inputReemplazoRef.current?.click();
  };

  // Backfill para galerias subidas ANTES de que `carpetaFotosUrl` existiera: pide la carpeta del
  // archivo via `/api/drive-folder` (cuenta de servicio, cualquiera con sesion puede leerla) y la
  // guarda.
  // Usa el ref (no `galeriaFotos` del render) para que funcione justo despues de quitar fotos.
  const onObtenerCarpeta = async () => {
    const primera = galeriaFotosRef.current[0];
    const primerFileId = primera ? extraerFileIdDrive(primera) : null;
    if (!primerFileId) return;
    setErrorCarpeta(null);
    setResolviendoCarpeta(true);
    try {
      const res = await fetch(`/api/drive-folder?id=${encodeURIComponent(primerFileId)}`, { credentials: "include" });
      const data = (await res.json()) as { carpetaId?: string; carpetaUrl?: string; error?: string };
      if (!res.ok || !data.carpetaId || !data.carpetaUrl) {
        throw new Error(data.error || "No se pudo obtener la carpeta.");
      }
      await actualizarCarpetaFotos.mutateAsync({ id: entregable.id, carpetaFotosUrl: data.carpetaUrl });
    } catch (err) {
      setErrorCarpeta(err instanceof Error ? err.message : "No se pudo obtener la carpeta.");
    } finally {
      setResolviendoCarpeta(false);
    }
  };

  // El backend ya bloquea esto (ver api/db/entregables.ts) — aqui es solo para no dejar clicar
  // un boton que de todos modos va a fallar, con el mensaje de que falta exactamente.
  const disenoIncompleto =
    esDiseno &&
    !(
      entregable.archivosDiseno?.some((a) => a.subtipo === "editable") &&
      entregable.archivosDiseno?.some((a) => a.subtipo === "pdf_final")
    );

  const onAprobar = async () => {
    // Siempre aprueba la PRINCIPAL sin importar que pestaña se este viendo — "Aprobar" decide
    // sobre el entregable completo, no sobre una version puntual. Si la alterna tenia una
    // revision pendiente (urlRevisionAlt sin promover a final), se aprueba junto con ella.
    if (!linkPrincipal) return;
    await aprobar.mutateAsync({
      id: entregable.id,
      aprobadorId: usuario.id,
      urlFinal: linkPrincipal,
      ...(entregable.urlRevisionAlt ? { urlFinalAlt: entregable.urlRevisionAlt } : {}),
    });
    notificarA(entregable.responsableId, `Tu ${sustantivoMaterial} "${entregable.nombre}" fue aprobado.`);
  };

  // Antes se podia pedir cambios sin haber escrito ninguna observacion — el responsable recibia
  // "revisa las observaciones" y no habia ninguna que revisar. Si hay texto sin enviar en el
  // cuadro de comentario, se guarda primero (para no perderlo); el boton en si queda deshabilitado
  // si no hay NADA que explicar (ver el `disabled` en el JSX de abajo).
  /** Observaciones que siguen sin marcarse como corregidas. */
  const obsPendientes = comentarios.filter((c) => !c.corregido).length;
  const onSolicitarCorrecciones = async () => {
    // Si ya estaba "en revision", onComentar() de abajo YA manda a correcciones y notifica solo
    // (ver ese comentario) — no repetirlo aqui, o se manda la misma notificacion dos veces.
    const yaLoHaceOnComentar = entregable.estado === "en_revision";
    if (comentario.trim()) {
      await onComentar();
      if (yaLoHaceOnComentar) return;
    }
    await solicitarCorrecciones.mutateAsync(entregable.id);
    notificarA(
      entregable.responsableId,
      `Pidieron cambios en tu ${sustantivoMaterial} "${entregable.nombre}". Revisa las observaciones.`
    );
  };

  const onMarcarEntregado = async () => {
    await marcarEntregado.mutateAsync(entregable.id);
    notificarA(entregable.responsableId, `Tu ${sustantivoMaterial} "${entregable.nombre}" ya quedo entregado.`);
  };

  const onReabrir = async () => {
    if (notaReabrir.trim()) {
      await agregarComentario.mutateAsync({ autorId: usuario.id, autorNombre: usuario.nombre, texto: notaReabrir.trim() });
    }
    await solicitarCorrecciones.mutateAsync(entregable.id);
    notificarA(
      entregable.responsableId,
      `Reabrieron tu ${sustantivoMaterial} "${entregable.nombre}" para corregir algo. Revisa las observaciones.`
    );
    setNotaReabrir("");
    setReabriendo(false);
  };

  const onCopiarGuion = async () => {
    if (!guionVinculado) return;
    await navigator.clipboard.writeText(guionVinculado.contenido);
    setGuionCopiado(true);
    setTimeout(() => setGuionCopiado(false), 1500);
  };

  const onCopiarDialogo = async () => {
    if (!entregable.dialogoTexto) return;
    await navigator.clipboard.writeText(entregable.dialogoTexto);
    setDialogoCopiado(true);
    setTimeout(() => setDialogoCopiado(false), 1500);
  };

  const onGuardarDialogo = async () => {
    await actualizarDialogo.mutateAsync({ id: entregable.id, dialogoTexto: dialogoBorrador.trim() || null });
    setEditandoDialogo(false);
  };

  const onGuardarIndicaciones = async () => {
    await actualizarIndicaciones.mutateAsync({ id: entregable.id, indicaciones: indicacionesBorrador.trim() || null });
    setEditandoIndicaciones(false);
  };

  const onSubirMaterialApoyo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setSubiendoApoyo(true);
    try {
      const subido = await subirArchivoCentralizado(file, {
        nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} - Apoyo`,
        nombreCarpeta: nombreProyecto ?? "Sin proyecto",
        subcarpeta: "Material de apoyo",
      });
      const nuevaLista = [
        ...(entregable.materialesApoyo ?? []),
        { id: subido.id, nombre: file.name, url: subido.viewUrl, fileId: subido.id, tipo: tipoApoyoSeleccionado },
      ];
      await actualizarMateriales.mutateAsync({ id: entregable.id, materialesApoyo: nuevaLista });
    } catch (err) {
      setErrorSubida(mensajeErrorAuth(err));
    } finally {
      setSubiendoApoyo(false);
    }
  };

  const onEliminarMaterialApoyo = (materialId: string) => {
    const nuevaLista = (entregable.materialesApoyo ?? []).filter((m) => m.id !== materialId);
    actualizarMateriales.mutate({ id: entregable.id, materialesApoyo: nuevaLista });
  };

  // Reusa un logo que ya esta en Marcas (nombre/url/fileId) como material de apoyo, sin subirlo
  // de nuevo — ver `logosDisponibles` mas arriba. Cualquier marca del catalogo, no solo la de
  // este entregable (la mayoria de entregables no trae marca asignada todavia).
  const onUsarLogoMarca = (assetId: string) => {
    const logo = logosDisponibles.find((l) => l.asset.id === assetId)?.asset;
    if (!logo || (entregable.materialesApoyo ?? []).some((m) => m.id === logo.id)) return;
    const nuevaLista = [
      ...(entregable.materialesApoyo ?? []),
      { id: logo.id, nombre: logo.nombre, url: logo.url, fileId: logo.fileId, tipo: "logo" as const },
    ];
    actualizarMateriales.mutate({ id: entregable.id, materialesApoyo: nuevaLista });
  };

  const onAgregarItemChecklist = () => {
    const texto = nuevoItemChecklist.trim();
    if (!texto) return;
    const nuevaLista = [...(entregable.checklist ?? []), { id: crypto.randomUUID(), texto, hecho: false }];
    actualizarChecklist.mutate({ id: entregable.id, checklist: nuevaLista });
    setNuevoItemChecklist("");
  };

  const onEliminarItemChecklist = (itemId: string) => {
    const nuevaLista = (entregable.checklist ?? []).filter((i) => i.id !== itemId);
    actualizarChecklist.mutate({ id: entregable.id, checklist: nuevaLista });
  };

  // Unico control que el responsable (sin ser lider/superadmin) tiene permiso de tocar — el
  // backend vuelve a validar que solo cambie `hecho`, ver checklistEsSoloToggle en api/db/entregables.ts.
  const onToggleItemChecklist = (itemId: string) => {
    const nuevaLista = (entregable.checklist ?? []).map((i) => (i.id === itemId ? { ...i, hecho: !i.hecho } : i));
    actualizarChecklist.mutate({ id: entregable.id, checklist: nuevaLista });
  };

  const onSubirGuionPdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorGuionPdf(null);
    setSubiendoGuionPdf(true);
    try {
      const subido = await subirArchivoCentralizado(file, {
        nombre: `${nombreProyecto ?? "Sin proyecto"} - ${entregable.nombre} - Guion`,
        nombreCarpeta: nombreProyecto ?? "Sin proyecto",
        subcarpeta: "Guion",
      });
      await actualizarGuionPdf.mutateAsync({
        id: entregable.id,
        guionPdf: { id: subido.id, nombre: file.name, url: subido.viewUrl, fileId: subido.id },
      });
    } catch (err) {
      setErrorGuionPdf(mensajeErrorAuth(err));
    } finally {
      setSubiendoGuionPdf(false);
    }
  };

  const onEliminarGuionPdf = () => {
    actualizarGuionPdf.mutate({ id: entregable.id, guionPdf: null });
  };

  // Pegar un link de Drive que ya existe (no se sube ni se mueve nada — el archivo/carpeta se
  // queda donde ya estaba, solo se guarda la referencia). Puede ser un archivo suelto
  // (drive.google.com/file/d/...) o una carpeta completa (drive.google.com/drive/folders/...) —
  // ambos son links validos de "material de apoyo" (ej. toda una sesion de fotos de referencia).
  const onAgregarLinkApoyo = async () => {
    const link = linkApoyoBorrador.trim();
    if (!link) return;
    const fileId = extraerFileIdDrive(link);
    const carpetaId = fileId ? null : extraerCarpetaIdDrive(link);
    if (!fileId && !carpetaId) {
      setErrorLinkApoyo("No se reconoce ese link como un archivo o carpeta de Drive.");
      return;
    }
    setErrorLinkApoyo(null);
    const id = fileId ?? carpetaId!;
    const nuevaLista = [
      ...(entregable.materialesApoyo ?? []),
      {
        id,
        nombre: carpetaId ? `Carpeta de Drive (${id.slice(0, 8)}...)` : `Link de Drive (${id.slice(0, 8)}...)`,
        url: link,
        fileId: fileId ?? undefined,
        esCarpeta: Boolean(carpetaId),
        tipo: tipoApoyoSeleccionado,
      },
    ];
    await actualizarMateriales.mutateAsync({ id: entregable.id, materialesApoyo: nuevaLista });
    setLinkApoyoBorrador("");
    setPegandoLinkApoyo(false);
  };

  const onEmpezarRenombrar = () => {
    setNombreEditado(entregable.nombre);
    setEditandoNombre(true);
  };

  const onGuardarNombre = () => {
    const limpio = nombreEditado.trim();
    if (limpio && limpio !== entregable.nombre) {
      renombrar.mutate({ id: entregable.id, nombre: limpio });
    }
    setEditandoNombre(false);
  };

  // En video `momento` es un minuto escrito a mano ("0:45"). En una foto no hay minuto — lo que
  // identifica a cual observacion se refiere es el (o los) NUMERO(S) de foto, elegidos tocando
  // el icono de comentario en la galeria (`fotosComentando`, ver bloqueGaleriaFotos) — una misma
  // observacion puede amarrarse a varias fotos de un jalon.
  const numerosFotoComentando = [...fotosComentando].sort((a, b) => a - b).map((i) => i + 1);
  const momentoAEnviar = esFoto
    ? numerosFotoComentando.length > 0
      ? numerosFotoComentando.length === 1
        ? `Foto ${numerosFotoComentando[0]}`
        : `Fotos ${numerosFotoComentando.join(", ")}`
      : ""
    : momento.trim();

  const onComentar = async (textoRapido?: string) => {
    const texto = (textoRapido ?? comentario).trim();
    // Enter dos veces rapido (o Enter + clic) mandaba la misma observacion duplicada.
    if (!texto || agregarComentario.isPending) return;
    const fotosRef = esFoto
      ? [...fotosComentando].sort((a, b) => a - b).map((i) => galeriaFotos[i]).filter(Boolean)
      : [];
    await agregarComentario.mutateAsync({
      autorId: usuario.id,
      autorNombre: usuario.nombre,
      texto,
      ...(momentoAEnviar ? { momento: momentoAEnviar } : {}),
      ...(fotosRef.length > 0 ? { fotosRef } : {}),
    });
    // Observacion rapida (barra sobre el video): no borra lo que se estaba escribiendo ni el
    // minuto, para poder marcar varias cosas en el mismo cuadro.
    if (textoRapido === undefined) {
      setComentario("");
      setMomento("");
    }
    setFotosComentando([]);

    // Bug reportado: quien aprueba dejaba la observacion pero el entregable se quedaba "en
    // revision" para siempre porque hacia falta un SEGUNDO clic aparte en "Solicitar cambios"
    // que se olvidaba (vertical, horizontal, foto o pagina web — pasaba igual en cualquiera).
    // Dejar una observacion mientras se revisa YA ES pedir un cambio, asi que ahora lo hace de
    // una vez — sin ese segundo paso manual.
    if (esAprobador && entregable.estado === "en_revision") {
      await solicitarCorrecciones.mutateAsync(entregable.id);
      notificarA(
        entregable.responsableId,
        `Pidieron cambios en tu ${sustantivoMaterial} "${entregable.nombre}". Revisa las observaciones.`
      );
    } else if (!esResponsable) {
      notificarA(
        entregable.responsableId,
        `${usuario.nombre} dejo una observacion en "${entregable.nombre}"${
          momentoAEnviar ? ` (${esFoto ? momentoAEnviar : `min ${momentoAEnviar}`})` : ""
        }`
      );
    }
  };

  /** Comentar DESDE la vista ampliada (ver bloque del lightbox mas abajo) — siempre amarrado a
   * la foto que se esta viendo ahi, sin depender de la seleccion de `fotosComentando` de la
   * galeria (son dos composers independientes). */
  const onComentarLightbox = async () => {
    if (!comentarioLightbox.trim() || fotoAmpliadaIndex == null || agregarComentario.isPending) return;
    const momento = `Foto ${fotoAmpliadaIndex + 1}`;
    const urlFoto = galeriaFotos[fotoAmpliadaIndex];
    await agregarComentario.mutateAsync({
      autorId: usuario.id,
      autorNombre: usuario.nombre,
      texto: comentarioLightbox,
      momento,
      ...(urlFoto ? { fotosRef: [urlFoto] } : {}),
    });
    setComentarioLightbox("");
    // Mismo criterio que onComentar() — ver ese comentario para el porque.
    if (esAprobador && entregable.estado === "en_revision") {
      await solicitarCorrecciones.mutateAsync(entregable.id);
      notificarA(
        entregable.responsableId,
        `Pidieron cambios en tu ${sustantivoMaterial} "${entregable.nombre}". Revisa las observaciones.`
      );
    } else if (!esResponsable) {
      notificarA(entregable.responsableId, `${usuario.nombre} dejo una observacion en "${entregable.nombre}" (${momento})`);
    }
  };

  /** Deteccion automatica real (del video, no de la etiqueta). Si no coincide con lo
   * guardado, lo corrige y lo guarda — asi solo hace falta detectar bien una vez. */
  const onOrientacionDetectada = (o: "vertical" | "horizontal") => {
    setOrientacion(o);
    if (verAlt) {
      if (entregable.orientacionVideoAlt !== o) {
        etiquetarOrientacionAlt.mutate({ id: entregable.id, orientacionVideoAlt: o });
      }
    } else if (entregable.orientacionVideo !== o) {
      etiquetarOrientacion.mutate({ id: entregable.id, orientacionVideo: o });
    }
  };

  // Si el video aun no carga, se usa la proporcion de referencia de su orientacion etiquetada
  // para no dar un salto al cargar.
  const ratioVisor = ratioReal ?? (orientacion === "vertical" ? 9 / 16 : 16 / 9);

  // El superadmin puede subir/reemplazar el material de CUALQUIER entregable, sin importar
  // quien sea el responsable ni si ya esta aprobado — lo necesita para completar historicos
  // cargados sin link real de video (el responsable registrado puede ni ser una cuenta real).
  // Para el resto, sigue igual: solo el propio responsable, y solo antes de quedar aprobado.
  // `lider_audiovisual` queda fuera aunque sea el responsable: el backend (puedeActualizar en
  // api/db/entregables.ts) nunca deja que un lider cambie `estado` via PATCH, ni siquiera en un
  // entregable propio — subir aqui siempre terminaria en 403 DESPUES de ya haber subido el
  // archivo entero a Drive. Un lider asignado como responsable (si, se puede, ver
  // NuevoEntregableDialog) delega la subida a un colaborador en vez de subirla el mismo.
  const puedeEditarMaterial =
    usuario.rol === "superadmin" ||
    (esResponsable && usuario.rol !== "lider_audiovisual" && entregable.estado !== "aprobado");
  // Vincular el guion (dialogo) ya aprobado del que sale este video — solo aplica a video (una
  // foto o un diseño grafico no llevan dialogo). Cambiar el vinculo es mas permisivo que editar
  // el material en si (es solo una referencia, no el archivo): tanto quien sube el video como
  // quien lo aprueba pueden ajustarlo.
  const puedeVincularGuion = !esFoto && !esImagenUnica && (puedeEditarMaterial || puedeComentar);
  // `===` ya cubre el caso huerfano (ambos `undefined` son iguales): un entregable sin proyecto
  // solo debe ofrecer guiones TAMBIEN huerfanos, no "cualquier guion aprobado de cualquier
  // proyecto" (lo que pasaba con `!entregable.proyectoId || ...`, que colapsaba a `true`).
  const guionesAprobadosDelProyecto = guiones.filter(
    (g) => g.estado === "aprobado" && g.proyectoId === entregable.proyectoId
  );
  const guionVinculado = entregable.guionId ? guiones.find((g) => g.id === entregable.guionId) : undefined;
  // Logos ya guardados en Marcas (de CUALQUIER marca del catalogo, no solo la de este
  // entregable — la mayoria de entregables no trae marca asignada) — para poder usarlos como
  // material de apoyo sin tener que volver a subirlos (ver onUsarLogoMarca).
  const logosDisponibles = marcas.flatMap((marca) =>
    marca.assets.filter((a) => a.tipo === "logo").map((asset) => ({ marcaNombre: marca.nombre, asset }))
  );
  // La version alterna solo aplica a video (un diseño grafico o una foto no tienen
  // "orientacion") y solo tiene sentido ofrecerla cuando ya existe la principal — primero se sube esa.
  const puedeAgregarAlt =
    puedeEditarMaterial && puedeSubirVideos(usuario) && !esImagenUnica && !esFoto && Boolean(linkPrincipal);

  const selectorDeVersion = (tieneAlt || puedeAgregarAlt) && !esImagenUnica && !esFoto && (
    <div className="flex shrink-0 items-center gap-1.5">
      {([
        { slot: "principal" as const, orientacion: entregable.orientacionVideo, disponible: Boolean(linkPrincipal) },
        { slot: "alt" as const, orientacion: entregable.orientacionVideoAlt, disponible: tieneAlt },
      ] as const)
        .filter((v) => v.disponible)
        .map((v) => {
          const Icono = v.orientacion === "vertical" ? Smartphone : Monitor;
          const activo = slotActivo === v.slot;
          return (
            <button
              key={v.slot}
              type="button"
              onClick={() => setSlotActivo(v.slot)}
              className={cn(
                "flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium capitalize transition-colors",
                activo
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-bg-secondary"
              )}
            >
              <Icono className="h-3 w-3" />
              {v.orientacion ?? "video"}
            </button>
          );
        })}
      {puedeAgregarAlt && !tieneAlt && (
        <>
          <input ref={inputAltRef} type="file" accept="video/*" className="hidden" onChange={onSeleccionarArchivoAlt} />
          <button
            type="button"
            onClick={() => inputAltRef.current?.click()}
            disabled={subiendoAlt}
            className="flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-bg-secondary"
            title={`Agregar tambien la version ${orientacionAltSugerida}`}
          >
            <Plus className="h-3 w-3" />
            {subiendoAlt ? `Subiendo... ${progresoAlt}%` : `Agregar ${orientacionAltSugerida}`}
          </button>
        </>
      )}
    </div>
  );

  // Bug: un video HORIZONTAL (ancho, caja naturalmente baja) dejaba espacio en blanco debajo —
  // `lg:items-stretch` en la fila estira esta columna a la altura de observaciones (casi siempre
  // mas alta), y adentro el header/video/footer de DriveVideoPlayer no llenan esa altura forzada
  // (aspect-ratio fija el alto del video, no hay de donde sacar mas para "estirarlo"). Un video
  // VERTICAL (angosto, caja naturalmente alta) no tenia este problema: ahi aspect-ratio deriva el
  // ANCHO a partir del alto ya estirado, asi que si llena el espacio sin que sobre nada. Fix:
  // la columna de un horizontal no se estira (`lg:self-start`), solo ocupa lo que su contenido
  // real necesita — igual que antes de saber la orientacion (metadata sin cargar) se asume
  // horizontal por default, mismo criterio que ya usa `ratioVisor` mas abajo.
  // Antes, "no se sabe todavia" caia a horizontal (orientacion === "vertical" es false si
  // orientacion es null) — un video vertical SIN `orientacionVideo` guardado (primera vez que se
  // abre, o dato historico sin ese campo) arrancaba en la columna angosta "self-start" de
  // horizontal y, al llegar la metadata real, saltaba a la caja grande de vertical: el dialogo
  // se veia chico-cargando y de golpe mucho mas grande ya cargado. Ahora "no se sabe todavia" cae
  // a vertical (solo se trata como horizontal con confirmacion real: metadata ya leida, o el
  // campo guardado dice explicitamente "horizontal") — mientras carga ya reserva el tamaño grande,
  // y si termina siendo horizontal la caja solo se ENCOGE una vez (nunca crece de golpe).
  const esVideoVertical = ratioReal != null ? ratioReal < 1 : orientacion !== "horizontal";
  // Video vertical en pantalla ancha: panel derecho en 2 columnas (ver bloqueObservaciones) y el
  // video con ancho propio, si no el flex lo encogia a una tira.
  const dividirPanel = layoutLado && !esFoto && modoVisor === "player" && esVideoVertical;
  // Barra de cortes rapidos. Con panel dividido (video vertical) va en la columna derecha, bajo
  // las portadas: asi el video queda arriba completo sin tener que bajar.
  const barraCortes = modoVisor === "player" && fileIdActual && puedeComentar && !yaResuelto && !esPaginaWeb && (
        // Barra de cortes ARRIBA del video: marcar mientras se ve, sin bajar al formulario de
        // observaciones. Usa el minuto que el reproductor va llenando solo (pausa = ese cuadro).
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-2 shadow-sm">
          <span
            className={cn(
              "mr-1 flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
              momento.trim() ? "bg-accent/10 text-text-primary" : "text-muted-foreground"
            )}
          >
            <Clock className="h-3.5 w-3.5" />
            {momento.trim() ? <>min {momento.trim()}</> : "Pausa el video para marcar"}
          </span>
          {OBSERVACIONES_RAPIDAS_VIDEO.map((t) => (
            <button
              key={t}
              type="button"
              disabled={!momento.trim() || agregarComentario.isPending}
              onClick={() => onComentar(t)}
              className="rounded-full border border-border bg-bg-secondary px-2.5 py-1 text-xs font-medium text-text-primary transition-colors hover:border-red-500 hover:bg-red-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border disabled:hover:bg-bg-secondary disabled:hover:text-text-primary"
              title={momento.trim() ? `Agregar "${t}" en min ${momento.trim()}` : "Primero reproduce o pausa el video"}
            >
              {t}
            </button>
          ))}
        </div>
      );
  const bloqueVideo = (
    <div
      className={cn(
        "space-y-3",
        // La columna ya NO calcula su ancho con una formula de vh adivinada (eso se desajustaba
        // en pantallas de otro tamaño/alto). Ahora `lg:items-stretch` en la fila le da una altura
        // real y definida (la que sobra del dialogo) — de ahi el video deriva su ancho solo con
        // aspect-ratio. Se adapta a cualquier pantalla porque usa el espacio real, no un numero fijo.
        // Un HORIZONTAL con `lg:self-start` (ver mas abajo) ya NO tiene esa altura real de donde
        // derivar su ancho (por eso no se estira) — sin un ancho explicito se quedaba encogido a
        // un minimo de 160px, chiquito de mas. Vertical si sigue derivando de la altura (se estira,
        // nunca tuvo este problema), asi que solo el horizontal necesita su propio ancho generoso.
        layoutLado && esVideoVertical && "w-full lg:w-auto lg:min-w-[160px]",
        // Ancho que cabe a lo alto del dialogo (9:16), tope 400px: el video entero sin scroll.
        dividirPanel && "xl:w-[min(400px,calc((85dvh-10rem)*0.5625))] xl:min-w-[260px] xl:shrink-0",
        layoutLado && !esVideoVertical && !esImagenUnica && "w-full lg:w-[70vw] lg:max-w-4xl",
        // `esImagenUnica` (diseño/pagina web) queda fuera: su caja de preview (imagen/PDF) si
        // quiere ocupar toda la altura disponible (lg:h-full sin aspect-ratio fijo) — este fix es
        // solo para video, que SI tiene una proporcion fija y por eso puede sobrarle espacio al
        // estirarlo de mas.
        layoutLado && !esImagenUnica && !esVideoVertical && "lg:self-start"
      )}
    >
      {selectorDeVersion}
      {errorSubidaAlt && <p className="text-xs text-destructive">{errorSubidaAlt}</p>}

      {/* "Cambios en pagina web" tiene su PROPIA vista — nada de reproductor de video ni visor de
          Drive (esto nunca vivio en Drive). "Ver como quedo" es abrir el link real de la pagina. */}
      {esPaginaWeb ? (
        <div className="flex w-full flex-col items-center gap-3">
          {fileIdActual ? (
            // Imagen directa (como la galeria de fotos), no el iframe generico de Drive
            // (`/preview`): ese trae su propia UI de zoom y deja franjas negras a los lados
            // cuando la captura no coincide con el ratio del visor — aqui la caja se ajusta al
            // tamaño real de la imagen en vez de forzar una proporcion fija.
            <div className="flex max-h-[60dvh] w-full items-center justify-center overflow-hidden rounded-lg lg:max-h-[70dvh] bg-bg-secondary ring-1 ring-black/10 dark:ring-white/10">
              <img
                src={`/api/drive-thumbnail?id=${encodeURIComponent(fileIdActual)}&size=1600`}
                alt="Captura de la página"
                className="max-h-[60dvh] w-auto max-w-full object-contain lg:max-h-[70dvh]"
              />
            </div>
          ) : (
            <div className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-bg-secondary p-8 text-center">
              <Globe className="h-9 w-9 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Sin captura todavía — sube una para que el cambio se vea aquí.</p>
            </div>
          )}
          {entregable.urlPaginaWeb ? (
            <a
              href={entregable.urlPaginaWeb}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90"
            >
              <ExternalLink className="h-4 w-4" /> Abrir página web
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">Este entregable no tiene un link de página asignado.</p>
          )}
        </div>
      ) : (
        <>
      {!dividirPanel && barraCortes}
      {modoVisor === "player" && fileIdActual && (
        <DriveVideoPlayer
          ref={videoPlayerRef}
          fileId={fileIdActual}
          version={entregable.ultimaActividad?.en ?? entregable.fechaEnviado}
          orientacion={orientacion}
          onMomentoPausa={setMomento}
          onError={setErrorPlayerPropio}
          onOrientacion={onOrientacionDetectada}
          onRatio={setRatioReal}
        />
      )}

      {modoVisor === "preview" && preview && (
        // `lg:h-full` solo para diseño: esa caja no tiene aspect-ratio fijo, quiere ocupar toda
        // la altura disponible. Para video, igual que en DriveVideoPlayer.tsx, nada de
        // flex-grow/altura forzada — el mismo bug de "se corta" que ya se arreglo ahi (la caja
        // dependia de flex-1 para su alto; sin una altura externa forzada de donde crecer,
        // colapsaba o se desbordaba del dialogo sin aviso) tambien vivia aqui, en el visor de
        // respaldo (modoVisor "preview"), sin que se hubiera tocado la primera vez.
        <div className={cn("flex w-full flex-col gap-2", esImagenUnica && "lg:h-full")}>
          {/* Si se llega aqui para un VIDEO es porque el reproductor propio ya diagnostico el
              motivo real del fallo (sin acceso, archivo borrado, u otra cosa) y no lo pudo
              reparar solo. Este es el visor de Drive de respaldo, y NO puede detectar el minuto
              al pausar (es un iframe de otro dominio). Para diseño grafico o pagina web este es
              el visor normal (no hay reproductor propio que reintentar), asi que no aplica el aviso. */}
          {!esImagenUnica && (
            <div className="flex w-full shrink-0 items-center justify-between gap-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 ring-1 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/30">
              <span>{MENSAJE_ERROR_PLAYER[errorPlayerPropio ?? "desconocido"]}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 shrink-0 px-2 text-[11px]"
                onClick={() => setErrorPlayerPropio(null)}
              >
                Reintentar reproductor propio
              </Button>
            </div>
          )}
          <div
            className={cn(
              "w-full overflow-hidden rounded-lg ring-1 ring-black/10 dark:ring-white/10",
              esImagenUnica
                ? "h-[55dvh] bg-white lg:h-full lg:w-[70vw] lg:max-w-2xl"
                : "min-h-[180px] max-h-[55dvh] bg-black lg:max-h-[70dvh] lg:max-w-4xl"
            )}
            style={esImagenUnica ? undefined : { aspectRatio: String(ratioVisor) }}
          >
            <iframe
              src={preview}
              className="h-full w-full"
              allow="autoplay; fullscreen"
              title={esDiseno ? "Vista previa del diseño" : "Vista previa del video"}
            />
          </div>
        </div>
      )}

      {modoVisor === "link" && linkActual && (
        <a
          href={linkActual}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-md border border-border bg-bg-secondary p-3 text-sm font-medium transition-colors hover:bg-border/60"
        >
          <ExternalLink className="h-4 w-4" /> {esDiseno ? "Abrir diseño en Drive" : "Abrir video en Drive"}
        </a>
      )}

      {modoVisor === "vacio" && (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
          {esDiseno ? "Sin diseño cargado todavia." : "Sin video cargado todavia."}
        </p>
      )}
      </>
      )}
    </div>
  );

  // Galeria ordenada: el numero en la esquina y el orden de la cuadricula SON el orden real
  // (el mismo que se guarda en `fotos`) — mover con las flechas o quitar una foto reescribe el
  // arreglo completo via onMoverFoto/onEliminarFoto.
  const totalConObservacionPendiente = galeriaFotos.filter((_, i) =>
    comentarios.some((c) => !c.corregido && fotosDe(c).includes(i))
  ).length;

  const bloqueGaleriaFotos = (
    <div
      className={cn(
        "flex flex-col gap-3",
        // Ancho EXPLICITO: el dialogo (`lg:w-fit`) se ajusta al contenido; sin esto el grid se
        // encoge a su min-content.
        layoutLado && "w-full lg:w-[min(1400px,78vw)]",
        // Alto tope propio = alto del dialogo (85dvh) menos encabezado. Antes la galeria tenia
        // 68dvh SOLO para las fotos, sin contar barra/aviso/encabezado: se pasaba del dialogo y
        // la ultima fila quedaba cortada. Ahora la galeria toma lo que sobra (flex-1 min-h-0).
        layoutLado && "lg:max-h-[calc(85dvh-11rem)]"
      )}
    >
      <input ref={inputReemplazoRef} type="file" accept="image/*" className="hidden" onChange={onReemplazarFoto} />
      <ConfirmDialog
        open={confirmarDesvincular}
        onOpenChange={setConfirmarDesvincular}
        title="Desvincular carpeta"
        description={
          <span>
            El botón "Drive" dejará de llevar a{" "}
            <span className="font-medium text-text-primary">
              {carpetaLigada.data?.ruta.slice(1).map((r) => r.nombre).join(" / ") || "esta carpeta"}
            </span>
            . No se borra nada en Drive. Las fotos de esa carpeta que sigan en la galería se quitan con "Editar fotos" →
            marcar → "Solo quitar". Si quedan fotos, se liga sola la carpeta donde está la primera.
          </span>
        }
        confirmLabel="Desvincular"
        destructive
        onConfirm={async () => {
          setConfirmarDesvincular(false);
          await actualizarCarpetaFotos.mutateAsync({ id: entregable.id, carpetaFotosUrl: "" });
          // Con fotos en la galeria, se liga en automatico la carpeta real de la primera foto.
          if (galeriaFotosRef.current.length > 0) void onObtenerCarpeta();
        }}
      />
      <Dialog open={confirmarQuitar} onOpenChange={setConfirmarQuitar}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-start gap-2">
              <Trash2 className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              Quitar {fotosParaBorrar.length} foto{fotosParaBorrar.length === 1 ? "" : "s"}
            </DialogTitle>
            <DialogDescription>
              "Solo quitar" las saca de este entregable y deja los archivos en Drive tal cual (úsalo si vinculaste una
              carpeta por error). "Quitar y borrar" además las manda a la papelera de Drive; las fotos de carpetas de la
              Biblioteca nunca se borran.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmarQuitar(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-destructive/40 text-destructive hover:bg-destructive/10"
              onClick={() => {
                setConfirmarQuitar(false);
                void onEliminarFotosMarcadas(true);
              }}
            >
              Quitar y borrar en Drive
            </Button>
            <Button
              type="button"
              onClick={() => {
                setConfirmarQuitar(false);
                void onEliminarFotosMarcadas(false);
              }}
            >
              Solo quitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Barra unica: resumen + Drive + modo editar. Antes eran 3-4 filas de botones sueltos
          arriba de la galeria. */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="mr-auto text-xs text-muted-foreground">
          {galeriaFotos.length} foto{galeriaFotos.length === 1 ? "" : "s"}
          {totalConObservacionPendiente > 0 && (
            <span className="ml-1.5 rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-400">
              {totalConObservacionPendiente} por corregir
            </span>
          )}
        </span>
        {entregable.carpetaFotosUrl ? (
          <>
            {usuario.rol === "superadmin" && (
              <span
                className="flex max-w-[22rem] items-center gap-1 rounded-full border border-border bg-bg-secondary/60 py-1 pl-3 pr-1 text-xs"
                title={entregable.carpetaFotosUrl}
              >
                <Folder className="h-3.5 w-3.5 shrink-0 text-accent/80" />
                <span className="truncate">
                  {carpetaLigada.data
                    ? carpetaLigada.data.ruta.slice(1).map((r) => r.nombre).join(" / ") || "Biblioteca"
                    : carpetaLigada.isLoading
                      ? "Carpeta…"
                      : "Carpeta vinculada"}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmarDesvincular(true)}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                  title="Desvincular esta carpeta del entregable"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
            <a
              href={entregable.carpetaFotosUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-bg-secondary"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Drive
            </a>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(entregable.carpetaFotosUrl!);
                setCarpetaCopiada(true);
                setTimeout(() => setCarpetaCopiada(false), 1500);
              }}
              className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-bg-secondary"
            >
              {carpetaCopiada ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {carpetaCopiada ? "Copiado" : "Copiar link"}
            </button>
          </>
        ) : (
          galeriaFotos.length > 0 && (
            <button
              type="button"
              onClick={onObtenerCarpeta}
              disabled={resolviendoCarpeta}
              className="flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-bg-secondary disabled:opacity-60"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {resolviendoCarpeta ? "Buscando..." : "Link de la carpeta"}
            </button>
          )
        )}
        {puedeEditarMaterial && galeriaFotos.length > 0 && (
          <button
            type="button"
            onClick={() => setModoEditarGaleria((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              modoEditarGaleria
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border hover:bg-bg-secondary"
            )}
            title="Ordenar, reemplazar o borrar fotos"
          >
            <Pencil className="h-3.5 w-3.5" /> {modoEditarGaleria ? "Listo" : "Editar fotos"}
          </button>
        )}
      </div>
      {errorCarpeta && <p className="text-xs text-destructive">{errorCarpeta}</p>}
      {errorFotos && <p className="text-xs text-destructive">{errorFotos}</p>}
      {reemplazandoFoto && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Subiendo correccion...
        </p>
      )}
      {puedeEditarMaterial && modoEditarGaleria && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-bg-secondary/60 px-3 py-2 text-[11px] text-muted-foreground">
          <span className="mr-auto">
            Toca una foto (o déjala presionada fuera de este modo) para marcarla; toca otras para sumarlas. Flechas = mover. <RefreshCw className="inline h-3 w-3" /> = subir correccion.
          </span>
          <button
            type="button"
            onClick={() => onMarcarTodasParaBorrar(fotosParaBorrar.length < galeriaFotos.length)}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:bg-bg-secondary"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {fotosParaBorrar.length < galeriaFotos.length ? "Marcar todas" : "Desmarcar todas"}
          </button>
          {fotosParaBorrar.length > 0 && fotosParaBorrar.length < galeriaFotos.length && (
            <button
              type="button"
              onClick={() => onMarcarTodasParaBorrar(false)}
              className="shrink-0 rounded-full px-2 py-1.5 text-xs text-muted-foreground hover:text-text-primary"
            >
              Desmarcar
            </button>
          )}
          {fotosParaBorrar.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmarQuitar(true)}
              disabled={guardarFotos.isPending}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {guardarFotos.isPending
                ? "Eliminando..."
                : `Eliminar ${fotosParaBorrar.length} marcada${fotosParaBorrar.length > 1 ? "s" : ""}`}
            </button>
          )}
        </div>
      )}
      {puedeComentar && !yaResuelto && galeriaFotos.length > 0 && !modoEditarGaleria && (
        <p className="shrink-0 text-[11px] text-muted-foreground">
          Toca una foto para verla grande y comentar. Para una misma observacion en varias, usa{" "}
          <MessageSquarePlus className="inline h-3 w-3" /> en cada una.
        </p>
      )}
      <div className={cn(layoutLado && "lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-1 lg:pr-1 sin-barra")}>
      {galeriaFotos.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
          Sin fotos cargadas todavia.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {(() => {
            // Con fotos ya seleccionadas para comentar, un clic suma/quita de la seleccion en vez
            // de abrir la vista grande. Doble clic SIEMPRE abre la vista grande.
            const modoSeleccion = puedeComentar && !yaResuelto && fotosComentando.length > 0 && !modoEditarGaleria;
            return galeriaFotos.map((url, i) => {
            const comentariosFoto = comentarios.filter((c) => fotosDe(c).includes(i));
            const totalComentariosFoto = comentariosFoto.length;
            const pendientesFoto = comentariosFoto.filter((c) => !c.corregido).length;
            const seleccionada = fotosComentando.includes(i);
            const marcadaParaBorrar = fotosParaBorrar.includes(url);
            return (
            <div
              key={url}
              className={cn(
                "group relative overflow-hidden rounded-xl ring-1 transition-all duration-200",
                marcadaParaBorrar
                  ? "ring-2 ring-destructive"
                  : seleccionada
                    ? "ring-2 ring-accent"
                    : pendientesFoto > 0
                      ? "ring-2 ring-amber-500/70"
                      : "ring-border hover:shadow-lg hover:shadow-black/10 hover:ring-text-primary/25"
              )}
            >
              <button
                type="button"
                onPointerDown={() => {
                  if (!puedeEditarMaterial) return;
                  tocadoLargoRef.current = false;
                  if (temporizadorPresionRef.current) clearTimeout(temporizadorPresionRef.current);
                  temporizadorPresionRef.current = setTimeout(() => {
                    tocadoLargoRef.current = true;
                    setModoEditarGaleria(true);
                    if (!fotosParaBorrarRef.current.includes(url)) onAlternarParaBorrar(url, true);
                    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(30);
                  }, 500);
                }}
                onPointerUp={() => temporizadorPresionRef.current && clearTimeout(temporizadorPresionRef.current)}
                onPointerLeave={() => temporizadorPresionRef.current && clearTimeout(temporizadorPresionRef.current)}
                onPointerCancel={() => temporizadorPresionRef.current && clearTimeout(temporizadorPresionRef.current)}
                onContextMenu={(e) => puedeEditarMaterial && e.preventDefault()}
                onClick={() => {
                  if (tocadoLargoRef.current) {
                    tocadoLargoRef.current = false;
                    return;
                  }
                  // En "Editar fotos": tocar cualquier parte de la foto la marca/desmarca (no hace
                  // falta atinarle a la X). Doble clic sigue abriendola en grande.
                  if (modoEditarGaleria && puedeEditarMaterial) {
                    onAlternarParaBorrar(url, !fotosParaBorrarRef.current.includes(url));
                    return;
                  }
                  if (modoSeleccion) {
                    setFotosComentando((actual) =>
                      actual.includes(i) ? actual.filter((x) => x !== i) : [...actual, i]
                    );
                  } else {
                    setFotoAmpliadaIndex(i);
                  }
                }}
                onDoubleClick={() => setFotoAmpliadaIndex(i)}
                className="block w-full select-none [-webkit-touch-callout:none]"
                title={
                  modoEditarGaleria && puedeEditarMaterial
                    ? "Clic para marcar/desmarcar — doble clic para ver"
                    : modoSeleccion
                      ? "Clic para sumar/quitar de la seleccion — doble clic para ver"
                      : "Ver y comentar"
                }
              >
                <MiniaturaVideo
                  url={url}
                  className={cn("aspect-square", marcadaParaBorrar && "opacity-50")}
                  ocultarPlay
                />
              </button>
              <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/60 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                {i + 1}
              </span>
              {totalComentariosFoto > 0 && !modoEditarGaleria && (
                <span
                  className={cn(
                    "pointer-events-none absolute bottom-2 left-2 flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium backdrop-blur-sm",
                    pendientesFoto > 0 ? "bg-amber-500/90 text-black" : "bg-green-600/90 text-white"
                  )}
                  title={pendientesFoto > 0 ? `${pendientesFoto} observacion(es) por corregir` : "Observaciones corregidas"}
                >
                  {pendientesFoto > 0 ? <MessageSquarePlus className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                  {pendientesFoto > 0 ? pendientesFoto : totalComentariosFoto}
                </span>
              )}
              {puedeComentar && !yaResuelto && !modoEditarGaleria && (
                <button
                  type="button"
                  onClick={() =>
                    setFotosComentando((actual) =>
                      actual.includes(i) ? actual.filter((x) => x !== i) : [...actual, i]
                    )
                  }
                  className={cn(
                    "absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-sm transition-colors",
                    seleccionada
                      ? "bg-accent text-accent-foreground"
                      : "bg-black/50 text-white hover:bg-black/75"
                  )}
                  title="Seleccionar para una observacion (puedes elegir varias)"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                </button>
              )}
              {puedeEditarMaterial && modoEditarGaleria && (
                <>
                  <button
                    type="button"
                    onClick={() => onAlternarParaBorrar(url, !marcadaParaBorrar)}
                    className={cn(
                      "absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-sm transition-colors",
                      marcadaParaBorrar
                        ? "bg-destructive text-destructive-foreground"
                        : "bg-black/50 text-white hover:bg-black/75"
                    )}
                    title={marcadaParaBorrar ? "Desmarcar" : "Marcar para borrar"}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <div className="absolute inset-x-1.5 bottom-1.5 flex justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => onMoverFoto(i, -1)}
                      disabled={i === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75 disabled:opacity-30"
                      title="Mover antes"
                    >
                      <ArrowLeftCircle className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => pedirReemplazoFoto(url)}
                      disabled={reemplazandoFoto}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75 disabled:opacity-30"
                      title="Subir correccion de esta foto (mismo lugar, conserva observaciones)"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoverFoto(i, 1)}
                      disabled={i === galeriaFotos.length - 1}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75 disabled:opacity-30"
                      title="Mover despues"
                    >
                      <ArrowRightCircle className="h-4 w-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
            );
            });
          })()}
        </div>
      )}
      </div>
    </div>
  );

  const bloqueSubirMaterial = puedeEditarMaterial && puedeSubirVideos(usuario) && esFoto && (
    <div className="space-y-2 rounded-md border border-border p-3">
      <Label>Subir fotografias</Label>
      {entregable.destinoCatalogo && (
        <p className="text-[11px] text-muted-foreground">
          Se guardan en Biblioteca / Catálogo
          {entregable.destinoCatalogo.producto ? ` / ${entregable.destinoCatalogo.producto}` : ""} (por división).
        </p>
      )}
      <input
        ref={inputFotosRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={onSeleccionarFotos}
      />
      <div className="flex gap-1.5">
        <div className="min-w-0 flex-1">
          <ZonaArrastre
            accept="image/*"
            multiple
            onClick={() => inputFotosRef.current?.click()}
            onArchivos={(archivos) => void onSeleccionarFotos(eventoDeArchivos(archivos))}
            disabled={subiendoFotos}
          >
            {subiendoFotos && progresoFotos
              ? `Subiendo fotos: ${progresoFotos.actual}/${progresoFotos.total} listas · ${progresoFotos.pct}%`
              : galeriaFotos.length > 0
                ? "Agregar mas fotos"
                : "Subir fotografias a Drive"}
          </ZonaArrastre>
        </div>
        {subiendoFotos && (
          <Button type="button" variant="outline" onClick={onDetenerSubidaFotos} title="Se detiene al terminar la foto actual">
            Detener
          </Button>
        )}
      </div>
      {usuario.rol === "superadmin" && (
        <>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setVincularAbierto(true)}
            disabled={subiendoFotos}
            title="Las fotos ya están en Drive (subidas a mano): elegir su carpeta y vincularlas sin volver a subir"
          >
            <FolderInput className="h-4 w-4" /> Vincular fotos que ya están en Drive
          </Button>
          <VincularCarpetaDialog
            open={vincularAbierto}
            onOpenChange={setVincularAbierto}
            hayFotos={galeriaFotos.length > 0}
            onVincular={onVincularCarpeta}
          />
        </>
      )}
    </div>
  );

  // Aparte del slot principal de arriba — a veces de producto piden las dos versiones (con fondo
  // para catalogo, transparente para usar encima de otro diseño/fondo). Solo PNG: un JPG no
  // puede tener transparencia real.
  const bloqueFotosSinFondo = esFoto && (puedeEditarMaterial || puedeComentar) && (
    <div className="space-y-2 rounded-md border border-border p-3">
      <Label>Fotos sin fondo (PNG transparente)</Label>
      {(entregable.fotosSinFondo?.length ?? 0) > 0 && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {entregable.fotosSinFondo!.map((url) => (
            <div
              key={url}
              className="group relative overflow-hidden rounded-lg ring-1 ring-border"
              style={{ backgroundImage: "repeating-conic-gradient(#d4d4d4 0% 25%, transparent 0% 50%)", backgroundSize: "10px 10px" }}
            >
              <a href={url} target="_blank" rel="noreferrer" className="block aspect-square">
                <img src={url} alt="" className="h-full w-full object-contain" />
              </a>
              {puedeEditarMaterial && (
                // Siempre visible y con area de toque real (antes 24x24px y solo en hover —
                // en celular era imposible de tocar y no se veia nunca).
                <button
                  type="button"
                  onClick={() => onEliminarFotoSinFondo(url)}
                  className="absolute bottom-1 right-1 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-destructive"
                  title="Quitar"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {puedeEditarMaterial && (
        <>
          <input
            ref={inputSinFondoRef}
            type="file"
            accept="image/png"
            multiple
            className="hidden"
            onChange={onSeleccionarFotosSinFondo}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => inputSinFondoRef.current?.click()}
            disabled={subiendoSinFondo}
          >
            <Upload className="h-4 w-4" />
            {subiendoSinFondo ? "Subiendo..." : "Subir sin fondo (PNG)"}
          </Button>
        </>
      )}
      {errorSinFondo && <p className="text-xs text-destructive">{errorSinFondo}</p>}
    </div>
  );

  // Portadas del video (thumbnail para YouTube/Reels): cualquiera que abre el entregable las ve y
  // descarga (Community al publicar); subir/quitar: superadmin o quien edita el material.
  const puedeSubirPortadas = puedeEditarMaterial || puedeAsignarEntregables(usuario);
  const portadas = entregable.portadas ?? [];
  const bloquePortadas = !esFoto && !esDiseno && !esPaginaWeb && (puedeSubirPortadas || portadas.length > 0) && (
    <div className="space-y-1.5 rounded-xl border border-border bg-bg-secondary/40 p-2">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-text-primary">
          <ImageIcon className="h-4 w-4 text-accent" /> Portadas
          {portadas.length > 0 && (
            <span className="rounded-full bg-bg-secondary px-1.5 text-[11px] font-medium text-muted-foreground">{portadas.length}</span>
          )}
        </p>
        {puedeSubirPortadas && (
          <>
            <input ref={inputPortadasRef} type="file" accept="image/*" multiple className="hidden" onChange={onSeleccionarPortadas} />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => inputPortadasRef.current?.click()}
              disabled={subiendoPortadas}
            >
              <Upload className="h-3.5 w-3.5" />
              {subiendoPortadas ? "Subiendo..." : portadas.length > 0 ? "Agregar opción" : "Subir portadas"}
            </Button>
          </>
        )}
      </div>
      {portadas.length > 0 ? (
        <div className="sin-barra flex gap-2 overflow-x-auto pb-0.5">
          {portadas.map((url, i) => {
            const fileId = extraerFileIdDrive(url);
            return (
              <div
                key={url}
                className="group relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-black ring-1 ring-border"
              >
                {portadas.length > 1 && (
                  <span className="pointer-events-none absolute left-1 top-1 z-10 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Opción {i + 1}
                  </span>
                )}
                {/* Miniatura real via /api/drive-thumbnail (el link de Drive no es una imagen). */}
                {fileId ? (
                  <a href={url} target="_blank" rel="noreferrer" title="Ver en grande">
                    <img
                      src={`/api/drive-thumbnail?id=${encodeURIComponent(fileId)}&size=640`}
                      alt=""
                      loading="lazy"
                      onError={(ev) => (ev.currentTarget.style.visibility = "hidden")}
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  </a>
                ) : (
                  <ImageIcon className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-white/50" />
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-end gap-1 bg-gradient-to-t from-black/75 to-transparent p-1 pt-4">
                  {fileId && (
                    <BotonDescargar
                      fileId={fileId}
                      nombre={`${entregable.nombre} - portada ${i + 1}`}
                      className="pointer-events-auto flex h-6 items-center gap-1 rounded-md bg-white/95 px-1.5 text-[10px] font-semibold text-black shadow hover:bg-white disabled:opacity-70"
                      aria-label={`Descargar portada ${i + 1}`}
                    >
                      Descargar
                    </BotonDescargar>
                  )}
                  {puedeSubirPortadas && (
                    <button
                      type="button"
                      onClick={() => onEliminarPortada(url)}
                      className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-md bg-black/60 text-white hover:bg-destructive"
                      title="Quitar portada"
                      aria-label={`Quitar portada ${i + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {/* Hueco para la 2a opcion: Community elige entre una u otra. */}
          {puedeSubirPortadas && portadas.length === 1 && (
            <button
              type="button"
              onClick={() => inputPortadasRef.current?.click()}
              disabled={subiendoPortadas}
              className="flex aspect-video w-32 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:border-accent hover:text-text-primary"
            >
              <Upload className="h-3.5 w-3.5" /> Opción 2
            </button>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Sin portada. Puedes subir 2 o más opciones a la vez para que Community elija.
        </p>
      )}
      {errorPortadas && <p className="text-xs text-destructive">{errorPortadas}</p>}
    </div>
  );

  const bloqueSubirVideo = puedeEditarMaterial && puedeSubirVideos(usuario) && !esFoto && (
    <div className="space-y-2 rounded-md border border-border p-3">
      <Label>{esDiseno ? "Subir diseño" : esPaginaWeb ? "Subir captura" : "Subir video"}</Label>
      {/* Solo se pregunta la orientacion la primera vez — en una correccion/reemplazo ya se
          sabe (se detecto sola al reproducir el primer video), no hace falta repetirla. */}
      {!esImagenUnica && !entregable.orientacionVideo && (
        <div className="flex gap-1.5">
          {(["horizontal", "vertical"] as const).map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setOrientacionSubida(o)}
              className={cn(
                "flex-1 rounded-md border px-2 py-1.5 text-xs font-medium capitalize transition-colors",
                orientacionSubida === o
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-bg-secondary"
              )}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      <input
        ref={inputArchivoRef}
        type="file"
        accept={esPaginaWeb ? "image/*" : esDiseno ? "image/*,.pdf,.ai,.psd,.fig,.sketch,.eps" : "video/*"}
        className="hidden"
        onChange={onSeleccionarArchivo}
      />
      <ZonaArrastre
        accept={esPaginaWeb ? "image/*" : esDiseno ? "image/*,.pdf,.ai,.psd,.fig,.sketch,.eps" : "video/*"}
        onClick={() => inputArchivoRef.current?.click()}
        onArchivos={(archivos) => void onSeleccionarArchivo(eventoDeArchivos(archivos))}
        disabled={subiendo}
      >
        {subiendo
          ? `Subiendo... ${progreso}%`
          : esDiseno
            ? "Subir diseño a Drive"
            : esPaginaWeb
              ? "Subir captura a Drive"
              : "Subir video a Drive"}
      </ZonaArrastre>
      {errorSubida && <p className="text-xs text-destructive">{errorSubida}</p>}
    </div>
  );

  // Avisar a Community sin subir captura — para cuando el cambio no amerita una imagen (ej. un
  // texto suelto) y basta con el link en vivo. Si ya hay captura subida (`linkPrincipal`), este
  // boton no aplica: subir la captura (arriba) ya manda a revision por su cuenta.
  const bloqueEnviarPaginaWeb = esPaginaWeb && puedeEditarMaterial && !linkPrincipal && (
    <div className="space-y-2 rounded-md border border-border p-3">
      <Label>Avisar sin captura</Label>
      <p className="text-xs text-muted-foreground">
        Si prefieres no subir una captura, avisa a Community con solo el link de la página.
      </p>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={onEnviarPaginaWeb}
        disabled={subiendo || !entregable.urlPaginaWeb}
      >
        <SendHorizontal className="h-4 w-4" />
        {subiendo ? "Enviando..." : "Enviar a revisión (sin captura)"}
      </Button>
      {errorSubida && <p className="text-xs text-destructive">{errorSubida}</p>}
    </div>
  );

  const ICONO_SUBTIPO: Record<ArchivoDisenoSubtipo, typeof FileCode2> = {
    editable: FileCode2,
    pdf_final: FileText,
    logo: ImageIcon,
  };

  // Archivos finales de diseño etiquetados — ADEMAS del slot principal (vista previa) de arriba,
  // no en su lugar. Solo para entregables de diseño; el aprobador ve esto aunque no pueda editar
  // material, para saber que falta antes de aprobar (ver el aviso junto al boton Aprobar).
  const bloqueArchivosDiseno = esDiseno && (puedeEditarMaterial || puedeComentar) && (
    <div className="space-y-2 rounded-md border border-border p-3">
      <Label>Archivos finales (editable / PDF / logo)</Label>
      <div className="space-y-1.5">
        {(["editable", "pdf_final", "logo"] as const).map((subtipo) => {
          const archivo = entregable.archivosDiseno?.find((a) => a.subtipo === subtipo);
          const Icono = ICONO_SUBTIPO[subtipo];
          const inputRef = subtipo === "editable" ? inputEditableRef : subtipo === "pdf_final" ? inputPdfRef : inputLogoRef;
          return (
            <div key={subtipo} className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs">
              <Icono className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="w-16 shrink-0 font-medium">{DISENO_SUBTIPO_LABELS[subtipo]}</span>
              {archivo ? (
                <>
                  <a
                    href={archivo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 flex-1 truncate text-accent hover:underline"
                    title={archivo.nombre}
                  >
                    {archivo.nombre}
                  </a>
                  {puedeEditarMaterial && (
                    <button
                      type="button"
                      onClick={() => onEliminarArchivoDiseno(subtipo)}
                      disabled={subiendoSubtipo !== null}
                      className="shrink-0 rounded p-1 text-muted-foreground hover:bg-bg-secondary hover:text-destructive"
                      aria-label={`Quitar ${DISENO_SUBTIPO_LABELS[subtipo]}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              ) : (
                <span className="min-w-0 flex-1 truncate text-muted-foreground">Sin subir</span>
              )}
              {puedeEditarMaterial && (
                <>
                  <input
                    ref={inputRef}
                    type="file"
                    accept={ACCEPT_POR_SUBTIPO[subtipo]}
                    className="hidden"
                    onChange={onSeleccionarArchivoDiseno(subtipo)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 shrink-0 px-2 text-[11px]"
                    onClick={() => inputRef.current?.click()}
                    disabled={subiendoSubtipo !== null}
                  >
                    {subiendoSubtipo === subtipo ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : archivo ? (
                      "Reemplazar"
                    ) : (
                      "Subir"
                    )}
                  </Button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {errorDiseno && <p className="text-xs text-destructive">{errorDiseno}</p>}
    </div>
  );

  // `lg:min-w-[360px]` es el piso del panel: sin el, un video 16:9 ancho aplastaba esta columna
  // hasta desbordar el dialogo. `lg:max-w-md` evita que se estire de mas cuando el dialogo es
  // ancho — la columna de comentarios no necesita todo el espacio sobrante.
  const bloqueObservaciones = (
    <div
      className={cn(
        "space-y-4",
        layoutLado && "min-w-0 flex-1 lg:min-w-[360px] lg:max-w-md lg:pr-2",
        // En fotografia, esta columna NO se estira con `items-stretch` (se queda en su alto
        // natural, `lg:self-start`) y tiene su propio tope/scroll en vh — asi queda fija en su
        // lugar mientras la galeria (bloqueGaleriaFotos) se desplaza por su cuenta, en vez de
        // arrastrarse junto con las fotos como un solo bloque.
        esFoto && layoutLado && "lg:self-start lg:max-h-[calc(85dvh-11rem)] lg:overflow-y-auto lg:pr-1 sin-barra",
        // Video VERTICAL: sobra ancho a la derecha. En pantalla ancha el panel se parte en dos
        // columnas (preparacion | revision) para no tener que bajar tanto.
        // Ancho FIJO (no flex-1): el dialogo es w-fit y con flex-1 las dos columnas se
        // aplastaban a lo minimo (texto de una palabra por renglon).
        dividirPanel &&
          "xl:flex xl:w-[min(800px,calc(95vw-31rem))] xl:max-w-none xl:flex-none xl:items-start xl:gap-5 xl:space-y-0"
      )}
    >
      <div className={cn("space-y-4 empty:hidden", dividirPanel && "xl:min-w-0 xl:flex-1")}>
      {/* Como debe quedar este entregable (estilo/encuadre/referencias) — lo primero que ve el
          responsable al abrir el entregable. Solo superadmin/lider la escriben; se oculta para
          todos los demas si esta vacia (nada que mostrar). */}
      {puedeAsignarEntregables(usuario) && yaResuelto && (
        <button
          type="button"
          onClick={() => setVerPreparacion((v) => !v)}
          className="w-full rounded-md border border-dashed border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-bg-secondary hover:text-foreground"
        >
          {verPreparacion ? "Ocultar opciones para agregar" : "Agregar indicaciones, guion, material o tareas"}
        </button>
      )}
      {(entregable.indicaciones || editarPrep) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="flex items-center gap-1.5">
              <NotebookPen className="h-3.5 w-3.5" /> Indicaciones
            </Label>
            {!editandoIndicaciones && puedeAsignarEntregables(usuario) && (
              <button
                type="button"
                onClick={() => {
                  setIndicacionesBorrador(entregable.indicaciones ?? "");
                  setEditandoIndicaciones(true);
                }}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {entregable.indicaciones ? "Editar" : "Agregar"}
              </button>
            )}
          </div>
          {editandoIndicaciones ? (
            <div className="space-y-2">
              <Textarea
                value={indicacionesBorrador}
                onChange={(e) => setIndicacionesBorrador(e.target.value)}
                rows={4}
                placeholder="Como debe quedar este entregable: estilo, encuadre, referencias..."
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setEditandoIndicaciones(false)}
                  disabled={actualizarIndicaciones.isPending}
                >
                  Cancelar
                </Button>
                <Button type="button" className="flex-1" onClick={onGuardarIndicaciones} disabled={actualizarIndicaciones.isPending}>
                  {actualizarIndicaciones.isPending ? "Guardando..." : "Guardar"}
                </Button>
              </div>
            </div>
          ) : (
            entregable.indicaciones && (
              <p className="whitespace-pre-wrap rounded-md border border-border bg-bg-secondary/40 p-3 text-sm">
                {entregable.indicaciones}
              </p>
            )
          )}
        </div>
      )}
      {puedeVincularGuion && (guionVinculado || guionesAprobadosDelProyecto.length > 0) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="flex items-center gap-1.5">
              <ScrollText className="h-3.5 w-3.5" /> Guion
            </Label>
            {guionesAprobadosDelProyecto.length > 0 && (
              <Select
                value={entregable.guionId ?? "ninguno"}
                onValueChange={(v) =>
                  vincularGuion.mutate({ id: entregable.id, guionId: v === "ninguno" ? null : v })
                }
              >
                <SelectTrigger className="h-7 w-auto gap-1 border-none bg-transparent px-1.5 py-0 text-xs font-medium shadow-none hover:bg-bg-secondary">
                  <SelectValue placeholder="Vincular guion" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguno">Sin guion vinculado</SelectItem>
                  {guionesAprobadosDelProyecto.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {guionVinculado ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setMostrandoGuion((v) => !v)}
                className="flex w-full items-center justify-between rounded-md border border-border bg-bg-secondary/40 p-2.5 text-left text-sm font-medium hover:bg-bg-secondary"
              >
                <span className="line-clamp-2 break-words" title={guionVinculado.titulo}>{guionVinculado.titulo}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {mostrandoGuion ? "Ocultar" : "Ver"}
                </span>
              </button>
              {mostrandoGuion && (
                <div className="space-y-2">
                  <div className="max-h-[40dvh] overflow-y-auto rounded-md sin-barra">
                    <VistaPreviaGuion guion={guionVinculado} />
                  </div>
                  <Button type="button" variant="outline" className="w-full" onClick={onCopiarGuion}>
                    {guionCopiado ? (
                      <>
                        <Check className="h-4 w-4" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" /> Copiar todo el dialogo
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <p className="rounded-md border border-dashed border-border p-2.5 text-xs text-muted-foreground">
              Sin guion vinculado — elige uno aprobado arriba para poder ver/copiar su dialogo aqui.
            </p>
          )}
        </div>
      )}
      {/* Marca manual de superadmin/lider: este entregable no lleva guion — apaga los bloques de
          abajo (dialogo pegado y PDF) para no mostrarle al responsable botones vacios de algo
          que nunca va a existir en este video. Solo se ofrece mientras no haya guion cargado
          (si ya hay uno, quitarlo primero tiene mas sentido que "marcar sin guion" encima). */}
      {editarPrep && !guionVinculado && !entregable.dialogoTexto && !entregable.guionPdf && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs text-muted-foreground">
          <span>{entregable.sinGuion ? 'Marcado como "sin guion".' : "Este entregable no lleva guion?"}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => marcarSinGuion.mutate({ id: entregable.id, sinGuion: !entregable.sinGuion })}
            disabled={marcarSinGuion.isPending}
          >
            {entregable.sinGuion ? "Deshacer" : "Marcar sin guion"}
          </Button>
        </div>
      )}
      {/* Dialogo pegado directo — para cuando no hay (ni va a haber) un Guion formal en la
          pestaña Guiones: a veces lo entregan ya hecho, otras lo generan con IA. Independiente
          del bloque de arriba (que vincula un Guion ya aprobado); solo se ofrece mientras no haya
          uno vinculado, para no mostrar dos fuentes de dialogo a la vez. Solo superadmin/lider
          pueden PEGAR o EDITAR — cualquiera con acceso al dialogo puede ver/copiar uno ya pegado. */}
      {!entregable.sinGuion && puedeVincularGuion && !guionVinculado && (entregable.dialogoTexto || editarPrep) && (
        <div className="space-y-2">
          {!editandoDialogo && !entregable.dialogoTexto && editarPrep && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                setDialogoBorrador(entregable.dialogoTexto ?? "");
                setEditandoDialogo(true);
              }}
            >
              <ScrollText className="h-4 w-4" /> Tengo el guion — pegarlo aqui
            </Button>
          )}

          {editandoDialogo && (
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                <ScrollText className="h-3.5 w-3.5" /> Guion / dialogo
              </Label>
              <Textarea
                value={dialogoBorrador}
                onChange={(e) => setDialogoBorrador(e.target.value)}
                rows={6}
                placeholder="Pega o escribe aqui el dialogo de este video..."
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setEditandoDialogo(false)}
                  disabled={actualizarDialogo.isPending}
                >
                  Cancelar
                </Button>
                <Button type="button" className="flex-1" onClick={onGuardarDialogo} disabled={actualizarDialogo.isPending}>
                  {actualizarDialogo.isPending ? "Guardando..." : "Guardar guion"}
                </Button>
              </div>
            </div>
          )}

          {!editandoDialogo && entregable.dialogoTexto && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setMostrandoDialogo((v) => !v)}
                className="flex w-full items-center justify-between rounded-md border border-border bg-bg-secondary/40 p-2.5 text-left text-sm font-medium hover:bg-bg-secondary"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <ScrollText className="h-3.5 w-3.5 shrink-0" /> Guion pegado
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{mostrandoDialogo ? "Ocultar" : "Ver"}</span>
              </button>
              {mostrandoDialogo && (
                <div className="space-y-2">
                  <div className="max-h-[40dvh] overflow-y-auto rounded-md border border-border p-3 sin-barra">
                    <DialogoFormateado texto={entregable.dialogoTexto} />
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" className="flex-1" onClick={onCopiarDialogo}>
                      {dialogoCopiado ? (
                        <>
                          <Check className="h-4 w-4" /> Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" /> Copiar todo el dialogo
                        </>
                      )}
                    </Button>
                    {puedeAsignarEntregables(usuario) && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setDialogoBorrador(entregable.dialogoTexto ?? "");
                          setEditandoDialogo(true);
                        }}
                      >
                        Editar
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {/* Guion en PDF — separado de Material de apoyo (que puede traer cualquier cosa): un solo
          boton para subirlo y otro para verlo, nada mas. Visible si ya hay PDF, o si puede
          subirlo. No aplica a diseño grafico ni a cambios en pagina web (`esImagenUnica`) — ahi
          no hay dialogo/guion que grabar, es una imagen o un cambio en vivo. */}
      {!entregable.sinGuion && !esImagenUnica && (editarPrep || entregable.guionPdf) && (
        <div className="space-y-2">
          <Label className="flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" /> Guion (PDF)
          </Label>
          {entregable.guionPdf ? (
            <div className="flex items-center justify-between gap-2 rounded-md bg-bg-secondary px-2.5 py-1.5 text-xs">
              <span className="line-clamp-2 break-all" title={entregable.guionPdf.nombre}>{entregable.guionPdf.nombre}</span>
              <div className="flex shrink-0 items-center gap-1">
                <a
                  href={`/api/drive-video?id=${encodeURIComponent(entregable.guionPdf.fileId ?? "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-medium hover:bg-bg-secondary"
                >
                  <ExternalLink className="h-3 w-3" /> Ver PDF
                </a>
                {puedeAsignarEntregables(usuario) && (
                  <button
                    type="button"
                    onClick={onEliminarGuionPdf}
                    className="p-1 text-muted-foreground hover:text-destructive"
                    title="Quitar"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            puedeAsignarEntregables(usuario) && (
              <>
                <input
                  ref={inputGuionPdfRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={onSubirGuionPdf}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => inputGuionPdfRef.current?.click()}
                  disabled={subiendoGuionPdf}
                >
                  <Upload className="h-3.5 w-3.5" />
                  {subiendoGuionPdf ? "Subiendo..." : "Subir guion (PDF)"}
                </Button>
                {errorGuionPdf && <p className="text-xs text-destructive">{errorGuionPdf}</p>}
              </>
            )
          )}
        </div>
      )}
      {/* Footage crudo, brief, fotos de referencia... insumo para PRODUCIR el entregable, no el
          material final (eso es urlRevision/urlFinal/fotos). Solo lider/superadmin suben o
          quitan; cualquiera con acceso al dialogo puede descargar. */}
      {(editarPrep || (entregable.materialesApoyo?.length ?? 0) > 0) && (
        <div className="space-y-2">
          <Label className="flex items-center gap-1.5">
            <Download className="h-3.5 w-3.5" /> Material de apoyo
          </Label>
          {/* Agrupado por tipo (logo/material/referencia/otro) en vez de una lista plana sin
              orden — sin `tipo` (material historico) cae en "material". */}
          {(Object.keys(MATERIAL_APOYO_TIPO_LABELS) as TipoMaterialApoyo[]).map((tipo) => {
            const items = (entregable.materialesApoyo ?? []).filter((m) => (m.tipo ?? "material") === tipo);
            if (items.length === 0) return null;
            return (
              <div key={tipo} className="space-y-1">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                  {MATERIAL_APOYO_TIPO_LABELS[tipo]}
                </p>
                {items.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 rounded-md bg-bg-secondary px-2.5 py-1.5 text-xs">
                    <span className="line-clamp-2 break-words" title={m.nombre}>{m.nombre}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {m.esCarpeta ? (
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-medium hover:bg-bg-secondary"
                          title={`Abrir ${m.nombre} en Drive`}
                        >
                          <ExternalLink className="h-3 w-3" /> Abrir en Drive
                        </a>
                      ) : (
                        <>
                          <a
                            href={`/api/drive-video?id=${encodeURIComponent(m.fileId ?? "")}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-medium hover:bg-bg-secondary"
                            title={`Ver ${m.nombre}`}
                          >
                            <ExternalLink className="h-3 w-3" /> Ver
                          </a>
                          <BotonDescargar
                            fileId={m.fileId ?? ""}
                            nombre={m.nombre}
                            iconClassName="h-3 w-3"
                            className="flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-medium hover:bg-bg-secondary disabled:opacity-70"
                          />
                        </>
                      )}
                      {puedeAsignarEntregables(usuario) && (
                        <button
                          type="button"
                          onClick={() => onEliminarMaterialApoyo(m.id)}
                          className="p-1 text-muted-foreground hover:text-destructive"
                          title="Quitar"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          {editarPrep && (
            <>
              <input ref={inputApoyoRef} type="file" className="hidden" onChange={onSubirMaterialApoyo} />
              {/* Con que etiqueta se agrega lo siguiente — aplica a "Subir archivo" y "Pegar link",
                  "Usar logo de marca" siempre etiqueta "Logo" sin importar esto. */}
              <Select value={tipoApoyoSeleccionado} onValueChange={(v) => setTipoApoyoSeleccionado(v as TipoMaterialApoyo)}>
                <SelectTrigger className="h-8 w-auto gap-1 border-none bg-transparent px-1.5 py-0 text-xs font-medium shadow-none hover:bg-bg-secondary">
                  <span className="text-muted-foreground">Agregar como:</span>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(MATERIAL_APOYO_TIPO_LABELS) as TipoMaterialApoyo[]).map((tipo) => (
                    <SelectItem key={tipo} value={tipo}>
                      {MATERIAL_APOYO_TIPO_LABELS[tipo]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1 whitespace-nowrap"
                  onClick={() => inputApoyoRef.current?.click()}
                  disabled={subiendoApoyo}
                >
                  <Upload className="h-3.5 w-3.5" />
                  {subiendoApoyo ? "Subiendo..." : "Subir archivo"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1 whitespace-nowrap"
                  onClick={() => setPegandoLinkApoyo((v) => !v)}
                >
                  <Link2 className="h-3.5 w-3.5" /> Pegar link de Drive
                </Button>
                {logosDisponibles.length > 0 && (
                  <Select value="" onValueChange={onUsarLogoMarca}>
                    <SelectTrigger className="h-8 w-full gap-1.5 text-xs font-medium">
                      <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <SelectValue placeholder="Agregar logo de la marca" />
                      </span>
                    </SelectTrigger>
                    <SelectContent>
                      {logosDisponibles.map(({ marcaNombre, asset }) => (
                        <SelectItem key={asset.id} value={asset.id}>
                          {marcaNombre} — {asset.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              {pegandoLinkApoyo && (
                <div className="space-y-1.5">
                  <Input
                    value={linkApoyoBorrador}
                    onChange={(e) => {
                      setLinkApoyoBorrador(e.target.value);
                      setErrorLinkApoyo(null);
                    }}
                    placeholder="https://drive.google.com/file/d/..."
                    autoFocus
                  />
                  {errorLinkApoyo && <p className="text-xs text-destructive">{errorLinkApoyo}</p>}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={() => {
                        setPegandoLinkApoyo(false);
                        setLinkApoyoBorrador("");
                        setErrorLinkApoyo(null);
                      }}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      className="flex-1"
                      onClick={onAgregarLinkApoyo}
                      disabled={actualizarMateriales.isPending || !linkApoyoBorrador.trim()}
                    >
                      Agregar
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {/* Subtareas: solo lider/superadmin agregan/borran items, el responsable (o cualquiera con
          acceso al dialogo) solo los marca/desmarca — ver puedeAsignarEntregables/esResponsable. */}
      {(editarPrep || (entregable.checklist?.length ?? 0) > 0) && (
        <div className="space-y-2">
          <Label className="flex items-center gap-1.5">
            <ListChecks className="h-3.5 w-3.5" /> Tareas
          </Label>
          {(entregable.checklist ?? []).map((item) => (
            <div key={item.id} className="flex items-center gap-2 rounded-md bg-bg-secondary px-2.5 py-1.5 text-xs">
              <input
                type="checkbox"
                checked={item.hecho}
                onChange={() => onToggleItemChecklist(item.id)}
                disabled={actualizarChecklist.isPending}
                className="h-4 w-4 shrink-0 rounded border-border"
              />
              <span className={cn("min-w-0 flex-1 break-words", item.hecho && "text-muted-foreground line-through")}>{item.texto}</span>
              {puedeAsignarEntregables(usuario) && (
                <button
                  type="button"
                  onClick={() => onEliminarItemChecklist(item.id)}
                  className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
                  title="Quitar"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          {editarPrep && (
            <div className="flex gap-1.5">
              <Input
                className="min-w-0 flex-1"
                value={nuevoItemChecklist}
                onChange={(e) => setNuevoItemChecklist(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onAgregarItemChecklist();
                  }
                }}
                placeholder="Nueva tarea..."
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 shrink-0"
                onClick={onAgregarItemChecklist}
                disabled={actualizarChecklist.isPending || !nuevoItemChecklist.trim()}
              >
                <Plus className="h-3.5 w-3.5" /> Agregar
              </Button>
            </div>
          )}
        </div>
      )}
      </div>
      <div className={cn("space-y-4 empty:hidden", dividirPanel && "xl:min-w-0 xl:flex-1")}>
      {yaResuelto && (
        <div className="space-y-2">
          <Label>Estado</Label>
          <div className="flex items-start gap-2.5 rounded-md border border-border bg-bg-secondary/40 p-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600 dark:text-green-400" />
            <div className="space-y-1 text-sm">
              <p className="font-medium">
                {entregable.estado === "entregado"
                  ? `${etiquetaEstadoEntregable(entregable)} — ya se publico/entrego.`
                  : "Aprobado, listo para subir."}
              </p>
              {nombreAprobador && <p className="text-xs text-muted-foreground">Aprobo: {nombreAprobador}</p>}
              <p className="text-xs text-muted-foreground">Version {entregable.version}</p>
            </div>
          </div>
        </div>
      )}
      {/* Aprobar / pedir cambios / marcar entregado ARRIBA de las observaciones: con muchas
          observaciones quedaban hasta abajo y habia que bajar para encontrarlos. */}
      {esAprobador && (entregable.estado === "en_revision" || entregable.estado === "correcciones") && (
        <div className="flex flex-wrap justify-end gap-2">
          {/* Dejar una observacion en revision YA pide cambios y avisa (ver onComentar), asi que
              este boton solo sirve para regresar con observaciones que siguen sin corregir (ej.
              subieron nueva version sin atender todo) sin tener que escribir otra. En
              "correcciones" no hace nada nuevo: se oculta. */}
          {entregable.estado === "en_revision" && obsPendientes > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={onSolicitarCorrecciones}
              disabled={solicitarCorrecciones.isPending}
              title="Regresa el material al responsable con las observaciones que siguen sin corregir"
            >
              <RotateCcw className="h-4 w-4" /> Regresar con {obsPendientes} pendiente{obsPendientes === 1 ? "" : "s"}
            </Button>
          ) : (
            <p className="mr-auto self-center text-[11px] text-muted-foreground">
              {entregable.estado === "correcciones"
                ? "Ya está en correcciones: cada observación nueva le llega al responsable."
                : "Agregar una observación pide los cambios automáticamente."}
            </p>
          )}
          <Button
            type="button"
            onClick={onAprobar}
            disabled={aprobar.isPending || disenoIncompleto}
            title={disenoIncompleto ? "Falta subir el editable y/o el PDF final antes de aprobar." : undefined}
            className="transition-colors hover:bg-green-600 hover:text-white"
          >
            <CheckCircle2 className="h-4 w-4" /> Aprobar
          </Button>
        </div>
      )}
      {disenoIncompleto && (entregable.estado === "en_revision" || entregable.estado === "correcciones") && (
        <p className="text-right text-xs text-amber-600 dark:text-amber-400">
          Falta subir el editable y/o el PDF final (ver abajo) antes de poder aprobar.
        </p>
      )}

      {esAprobador && entregable.estado === "aprobado" && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReabriendo((v) => !v)}>
              <RotateCcw className="h-4 w-4" /> Reabrir para corregir
            </Button>
            <Button type="button" onClick={onMarcarEntregado} disabled={marcarEntregado.isPending}>
              <CheckCircle2 className="h-4 w-4" />
              {marcarEntregado.isPending ? "Marcando..." : "Marcar como entregado"}
            </Button>
          </div>
          {reabriendo && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={notaReabrir}
                onChange={(e) => setNotaReabrir(e.target.value)}
                placeholder="Que se les paso? (opcional)"
                onKeyDown={(e) => {
                  if (e.key === "Enter") onReabrir();
                }}
              />
              <Button type="button" onClick={onReabrir} disabled={solicitarCorrecciones.isPending}>
                Confirmar reapertura
              </Button>
            </div>
          )}
        </div>
      )}

      {/* El historial de observaciones se muestra SIEMPRE, aprobado/entregado o no — antes
          desaparecia por completo al quedar resuelto (reemplazado por el bloque "Estado" de
          arriba), asi que en un entregable que ya nacio aprobado/entregado (ej. casi toda la
          fotografia, cargada como historico ya cerrado) nunca se alcanzaba a ver ningun
          comentario, aunque los hubiera. Lo unico que sigue dependiendo de `yaResuelto` es poder
          agregar uno NUEVO — no tiene sentido seguir corrigiendo algo que ya se aprobo/entrego. */}
      {/* Portadas arriba de Observaciones: Community las ve y descarga sin bajar todo el panel. */}
      {bloquePortadas}
      {dividirPanel && barraCortes}
      <div className="space-y-2">
        <Label>Observaciones</Label>
        <div
          className={cn(
            "space-y-3 overflow-y-auto rounded-md border border-border bg-bg-secondary/40 p-3 sin-barra",
            layoutLado ? "max-h-48 lg:max-h-[34dvh]" : "max-h-48"
          )}
        >
          {comentarios.length === 0 && (
            <p className="py-2 text-center text-xs text-muted-foreground">Sin observaciones aun.</p>
          )}
          {comentariosOrdenados.map((c) => {
            const segundosMomento = !esFoto && c.momento ? parsearMomento(c.momento) : null;
            const puedeSaltar = segundosMomento != null && usaPlayerPropio;
            const indicesFoto = esFoto ? fotosDe(c) : [];
            const fotoBorrada = esFoto && Boolean(c.fotosRef?.length) && indicesFoto.length === 0;
            return (
            <div key={c.id} className="flex items-start gap-2.5">
              {esCorreoGrupoOrtiz(correoDe(c.autorId)) ? (
                <LogoGoAvatar className="h-7 w-7" nombre={c.autorNombre} />
              ) : (
                <Avatar className="h-7 w-7 shrink-0">
                  <AvatarFallback className="text-[10px]">{iniciales(c.autorNombre)}</AvatarFallback>
                </Avatar>
              )}
              {/* Observacion de foto: TODA la burbuja (no solo el chip "Foto N") abre esa foto en
                  grande, con miniatura para reconocerla. Sigue a la foto aunque se haya
                  reemplazado con "Subir correccion" (fotosRef apunta a la nueva). */}
              <div
                {...(indicesFoto.length > 0
                  ? {
                      role: "button",
                      tabIndex: 0,
                      title: "Ver esta foto",
                      onClick: () => setFotoAmpliadaIndex(indicesFoto[0]),
                      onKeyDown: (ev: React.KeyboardEvent) => {
                        if (ev.key === "Enter" || ev.key === " ") {
                          ev.preventDefault();
                          setFotoAmpliadaIndex(indicesFoto[0]);
                        }
                      },
                    }
                  : {})}
                className={cn(
                  "flex min-w-0 flex-1 items-start gap-2 rounded-lg rounded-tl-none bg-card p-2.5 shadow-card dark:bg-bg-secondary",
                  indicesFoto.length > 0 && "cursor-pointer transition-colors hover:bg-bg-secondary dark:hover:bg-card"
                )}
              >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold">{c.autorNombre}</span>
                  {esFoto ? (
                    indicesFoto.length > 0 ? (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setFotoAmpliadaIndex(indicesFoto[0]);
                        }}
                        className="flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-text-primary hover:bg-accent/25"
                        title="Ver esta foto"
                      >
                        <ImageIcon className="h-3 w-3" /> {etiquetaFotos(indicesFoto)}
                      </button>
                    ) : fotoBorrada ? (
                      <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        <ImageIcon className="h-3 w-3" /> Foto quitada
                      </span>
                    ) : null
                  ) : c.momento && (
                    puedeSaltar ? (
                      <button
                        type="button"
                        onClick={() => videoPlayerRef.current?.seekTo(segundosMomento)}
                        className="flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-text-primary hover:bg-accent/25"
                        title="Saltar a este momento del video"
                      >
                        <Clock className="h-3 w-3" /> min {c.momento}
                      </button>
                    ) : (
                      <span className="flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-text-primary">
                        {esFoto ? (
                          <>
                            <ImageIcon className="h-3 w-3" /> {c.momento}
                          </>
                        ) : (
                          <>
                            <Clock className="h-3 w-3" /> min {c.momento}
                          </>
                        )}
                      </span>
                    )
                  )}
                  {c.corregido && (
                    <span
                      className="flex items-center gap-1 rounded-full bg-green-500/15 px-2 py-0.5 text-[11px] font-medium text-green-600 dark:text-green-400"
                      title="El responsable ya subio una correccion desde esta observacion"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Corregido
                    </span>
                  )}
                  {puedeBorrarComentario(c) && (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onEliminarComentario(c);
                      }}
                      disabled={eliminarComentario.isPending}
                      className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-red-50 hover:text-destructive disabled:opacity-50 dark:hover:bg-red-400/10"
                      title="Eliminar comentario"
                      aria-label="Eliminar comentario"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-sm">{c.texto}</p>
              </div>
              {indicesFoto.length > 0 && galeriaFotos[indicesFoto[0]] && (
                <MiniaturaVideo
                  url={galeriaFotos[indicesFoto[0]]}
                  className="h-12 w-12 shrink-0 rounded-md"
                  ocultarPlay
                />
              )}
              </div>
            </div>
            );
          })}
        </div>
        {puedeComentar && !yaResuelto && (
          <div className="space-y-1.5">
            {esFoto ? (
              numerosFotoComentando.length > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-md bg-accent/15 px-2.5 py-1.5 text-xs font-medium text-text-primary">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5" />
                    {numerosFotoComentando.length === 1
                      ? `Sobre la foto #${numerosFotoComentando[0]}`
                      : `Sobre las fotos #${numerosFotoComentando.join(", #")}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFotosComentando([])}
                    className="rounded p-0.5 text-muted-foreground hover:text-text-primary"
                    title="Quitar fotos seleccionadas"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            ) : esPaginaWeb ? null : (
              // "min (ej. 0:45)" no tiene sentido fuera de un video — pagina web solo deja
              // observaciones de texto, sin momento/reloj (ver bloque de abajo).
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={momento}
                  onChange={(e) => setMomento(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) onComentar();
                  }}
                  placeholder="min (ej. 0:45)"
                  className="w-full shrink-0 sm:w-28"
                />
                <Input
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) onComentar();
                  }}
                  placeholder="Ej. En esta toma, encuadre torcido (Enter para enviar)"
                />
              </div>
            )}
            {(esFoto || esPaginaWeb) && (
              <Input
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) onComentar();
                }}
                placeholder={esPaginaWeb ? "Ej. El banner principal se ve cortado (Enter para enviar)" : "Ej. Esta foto sale movida (Enter para enviar)"}
              />
            )}
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => onComentar()}
              disabled={agregarComentario.isPending}
            >
              Agregar observacion
            </Button>
            <p className="text-[11px] text-muted-foreground">
              {esFoto
                ? "Toca el icono de comentario en una o varias fotos de la galeria para amarrar la observacion a esas fotos (opcional)."
                : esPaginaWeb
                  ? "Describe que hay que cambiar en la pagina."
                  : usaPlayerPropio
                    ? "Se llena solo mientras reproduces."
                    : "Anota el minuto donde esta el cambio que pides."}
            </p>
          </div>
        )}
      </div>

      {bloqueSubirMaterial}
      {bloqueFotosSinFondo}
      {bloqueSubirVideo}
      {bloqueEnviarPaginaWeb}
      {bloqueArchivosDiseno}
      </div>
    </div>
  );

  const fotoAmpliadaUrl = fotoAmpliadaIndex != null ? galeriaFotos[fotoAmpliadaIndex] : null;
  const fotoAmpliadaFileId = fotoAmpliadaUrl ? extraerFileIdDrive(fotoAmpliadaUrl) : null;
  const comentariosDeFotoAmpliada =
    fotoAmpliadaIndex != null
      ? comentarios.filter((c) => fotosDe(c).includes(fotoAmpliadaIndex))
      : [];

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* layoutLado: el dialogo se ajusta al contenido real (video + panel), ni mas ancho ni mas
          angosto de lo que necesitan (`w-fit`). Y en vez de restarle al alto del dialogo un numero
          de pixeles adivinado para el titulo/subtitulo (eso se desajustaba si el titulo alcanzaba
          a envolver en 2 lineas en una pantalla mas angosta), el titulo/subtitulo quedan con su
          alto natural (`shrink-0`) y la fila de abajo toma `flex-1 min-h-0`: lo que sobra de
          verdad del `max-h-[85dvh]` del dialogo, en cualquier pantalla. */}
      <DialogContent
        className={cn(
          "flex flex-col overflow-hidden",
          layoutLado ? "max-w-[95vw] lg:w-fit" : "max-w-3xl"
        )}
      >
        <DialogHeader className="shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {editandoNombre ? (
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <Input
                  autoFocus
                  value={nombreEditado}
                  onChange={(e) => setNombreEditado(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onGuardarNombre();
                    if (e.key === "Escape") setEditandoNombre(false);
                  }}
                  className="h-8 flex-1"
                />
                <button
                  type="button"
                  onClick={onGuardarNombre}
                  disabled={renombrar.isPending}
                  className="shrink-0 rounded-md p-1.5 text-green-600 hover:bg-bg-secondary dark:text-green-400"
                  aria-label="Guardar nombre"
                >
                  <Check className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditandoNombre(false)}
                  className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-bg-secondary"
                  aria-label="Cancelar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <DialogTitle>{entregable.nombre}</DialogTitle>
                {usuario.rol === "superadmin" && (
                  <button
                    type="button"
                    onClick={onEmpezarRenombrar}
                    className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-bg-secondary hover:text-text-primary"
                    aria-label="Renombrar"
                    title="Renombrar"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
            <Badge variant={ESTADO_ENTREGABLE_BADGE[entregable.estado]}>
              {etiquetaEstadoEntregable(entregable)}
            </Badge>
            {entregable.ultimaActividad && (
              <Badge variant={ULTIMA_ACTIVIDAD_BADGE[entregable.ultimaActividad.tipo]} className="gap-1">
                {ULTIMA_ACTIVIDAD_LABELS[entregable.ultimaActividad.tipo]}
                <span className="font-normal opacity-80">
                  · {usuarios.find((u) => u.id === entregable.ultimaActividad!.porId)?.nombre ?? "Usuario eliminado"}
                  {" · "}
                  {formatDistanceToNow(new Date(entregable.ultimaActividad.en), { addSuffix: true, locale: es })}
                </span>
              </Badge>
            )}
            {/* Solo superadmin/lider pueden CAMBIAR la prioridad (define el orden en que se debe
                atender el trabajo, ver api/db/entregables.ts) — cualquiera mas solo la ve. */}
            {puedeAsignarEntregables(usuario) ? (
              <Select
                value={entregable.prioridad ?? "media"}
                onValueChange={(v) => actualizarPrioridad.mutate({ id: entregable.id, prioridad: v as Prioridad })}
              >
                <SelectTrigger className="h-7 w-auto gap-1 border-none bg-transparent px-1.5 py-0 text-xs font-medium shadow-none hover:bg-bg-secondary">
                  <Badge variant={PRIORIDAD_BADGE[entregable.prioridad ?? "media"]}>
                    {PRIORIDAD_LABELS[entregable.prioridad ?? "media"]}
                  </Badge>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PRIORIDAD_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Badge variant={PRIORIDAD_BADGE[entregable.prioridad ?? "media"]}>
                {PRIORIDAD_LABELS[entregable.prioridad ?? "media"]}
              </Badge>
            )}
            {/* Fecha de entrega: superadmin/lider la recorren si algo se atraviesa; calendario,
                atrasos y reporte se recalculan solos porque todos leen este mismo campo. */}
            {puedeAsignarEntregables(usuario) ? (
              <div className="flex items-center gap-1 text-xs text-muted-foreground" title="Cambiar fecha de entrega">
                <span>Entrega:</span>
                <DatePicker
                  value={entregable.fechaCompromiso}
                  permitirPasado
                  className="h-7 w-auto gap-2 px-2 py-0 text-xs"
                  onChange={(iso) => {
                    if (!iso || iso === entregable.fechaCompromiso) return;
                    setErrorFecha(null);
                    setFechaPropuesta(iso);
                  }}
                />
              </div>
            ) : (
              entregable.fechaCompromiso && (
                <span className="text-xs text-muted-foreground">Entrega: {formatFecha(entregable.fechaCompromiso)}</span>
              )
            )}
            {/* "Prueba de edicion" — solo superadmin la pone/quita (el backend lo vuelve a
                validar). Si se ve este dialogo es porque el backend ya dejo pasar a esta persona
                (superadmin o community) — nadie mas llega a ver `entregable.esDemo` en los datos,
                asi que el badge para los demas roles es seguro mostrarlo tal cual, sin boton. */}
            {usuario.rol === "superadmin" ? (
              <button
                type="button"
                onClick={() => marcarDemo.mutate({ id: entregable.id, esDemo: !entregable.esDemo })}
                disabled={marcarDemo.isPending}
                title="Marcar como prueba de edicion — se oculta para el responsable, solo la ven superadmin y community"
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
                  entregable.esDemo
                    ? "bg-purple-100 text-purple-800 hover:bg-purple-200 dark:bg-purple-400/15 dark:text-purple-300"
                    : "border border-dashed border-border text-muted-foreground hover:bg-bg-secondary"
                )}
              >
                {entregable.esDemo ? "Demo ✕" : "Marcar Demo"}
              </button>
            ) : (
              entregable.esDemo && (
                <Badge className="bg-purple-100 text-purple-800 dark:bg-purple-400/15 dark:text-purple-300">
                  Demo
                </Badge>
              )
            )}
            {fileIdActual && (
              <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
                {/* Copiar el link NO espera a que este aprobado — en revision tambien sirve
                    mandarselo a alguien mas para que opine, sin tener que esperar. Descargar si
                    se queda solo para lo ya aprobado/entregado (regla de negocio: no repartir el
                    archivo final antes de que este listo de verdad). */}
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`https://drive.google.com/file/d/${fileIdActual}/view`);
                    setLinkCopiado(true);
                    setTimeout(() => setLinkCopiado(false), 1500);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-bg-secondary"
                >
                  {linkCopiado ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Copiado
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5" /> Copiar link
                    </>
                  )}
                </button>
                {(entregable.estado === "aprobado" || entregable.estado === "entregado") && (
                  <BotonDescargar
                    fileId={fileIdActual}
                    nombre={entregable.nombre}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-bg-secondary disabled:opacity-70"
                  />
                )}
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="-mt-2 mb-5 flex shrink-0 flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
          {usuario.rol === "superadmin" ? (
            <span className="flex items-center gap-1">
              Proyecto:
              <Select
                value={entregable.proyectoId ?? SIN_PROYECTO_VALOR}
                onValueChange={(v) =>
                  asignarProyecto.mutate({ id: entregable.id, proyectoId: v === SIN_PROYECTO_VALOR ? null : v })
                }
              >
                <SelectTrigger className="h-8 w-auto gap-1 border-none bg-transparent px-1.5 text-xs font-medium text-text-primary shadow-none hover:bg-bg-secondary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SIN_PROYECTO_VALOR}>Sin proyecto</SelectItem>
                  {proyectos.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              ·
            </span>
          ) : (
            nombreProyecto && <span>Proyecto: {nombreProyecto} ·</span>
          )}
          <span className="flex items-center gap-1">
            {CATEGORIA_CONTENIDO_LABELS[entregable.tipo]} ·{" "}
            {usuario.rol === "superadmin" ? (
              <>
                Responsable:
                <Select
                  value={entregable.responsableId}
                  onValueChange={(v) => reasignarResponsable.mutate({ id: entregable.id, responsableId: v })}
                >
                  <SelectTrigger className="h-8 w-auto gap-1 border-none bg-transparent px-1.5 text-xs font-medium text-text-primary shadow-none hover:bg-bg-secondary">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Candidatos normales: quien puede subir material. Si el responsable actual
                        no esta en ese grupo (ej. su cuenta cambio de rol), se agrega igual para
                        que el Select no se quede sin opcion seleccionada. */}
                    {usuarios
                      .filter((u) => (u.activo && puedeSubirVideos(u)) || u.id === entregable.responsableId)
                      .map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.nombre}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </>
            ) : (
              `Responsable: ${nombreResponsable}`
            )}{" "}
            · v{String(entregable.version).replace(/^v+/i, "")}
          </span>
          {puedeAsignarEntregables(usuario) && (
            <div className="mt-1.5 flex w-full flex-wrap items-center gap-1.5">
              <span>Revisores:</span>
              {(() => {
                const delProyecto = proyectos.find((p) => p.id === entregable.proyectoId)?.revisoresIds ?? [];
                const nombres = delProyecto.map((id) => usuarios.find((u) => u.id === id)?.nombre).filter(Boolean);
                return nombres.length > 0 ? <span className="font-medium text-text-primary">{nombres.join(", ")} (proyecto) +</span> : null;
              })()}
              <SelectorRevisores
                value={revisoresLocal ?? entregable.revisoresIds ?? []}
                disabled={asignarRevisores.isPending}
                onChange={(revisoresIds) => {
                  setRevisoresLocal(revisoresIds);
                  asignarRevisores.mutate(
                    { id: entregable.id, revisoresIds },
                    { onError: () => setRevisoresLocal(null) }
                  );
                }}
              />
            </div>
          )}
        </div>

        <div
          className={cn(
            // Antes `lg:overflow-visible`: si el contenido de esta fila (video + observaciones)
            // excedia el `max-h-[85dvh]` del dialogo, se desbordaba silenciosamente y quedaba
            // CORTADO por el `overflow-hidden` del DialogContent (sin scrollbar, sin aviso) — se
            // notaba sobre todo al agregar la version alterna (tabs Horizontal/Vertical + boton
            // "+ Agregar...") porque suman alto arriba del video. `lg:overflow-y-auto` deja que
            // la fila scrollee cuando de verdad no cabe, en vez de recortar contenido sin avisar.
            //
            // Para fotografia: esta fila se deja TAL CUAL (con su overflow-y-auto normal) — un
            // intento anterior de "cada columna con su propio scroll via lg:h-full" dependia de
            // que la altura stretch del flexbox se propagara bien por varias capas anidadas
            // (flex-col > flex-1/min-h-0 > h-full > overflow-y-auto); en produccion esa cadena
            // no resolvia una altura real en algun caso, y el scroll de la galeria dejaba de
            // funcionar por completo (fotos inaccesibles, sin forma de bajar a verlas). Ahora
            // bloqueGaleriaFotos y bloqueObservaciones usan un `max-h` fijo en vh (mismo patron
            // ya probado en video, diseño y el propio lightbox) — no depende de la altura del
            // padre, asi que no se puede "romper" por la cadena de flexbox.
            layoutLado
              ? "sin-barra flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden lg:flex-row lg:items-stretch lg:gap-6"
              : "sin-barra space-y-4 overflow-y-auto overflow-x-hidden"
          )}
        >
          {esFoto ? bloqueGaleriaFotos : bloqueVideo}
          {bloqueObservaciones}
        </div>
      </DialogContent>
    </Dialog>

    {/* Vista previa ampliada: antes tocar una foto mandaba a Drive en pestaña nueva, sacando a
        la persona del dialogo de revision. Ahora se ve grande aqui mismo, con flechas para pasar
        a la siguiente sin cerrar nada — diseño tipo visor de fotos (barra flotante sobre la
        imagen, panel de comentarios debajo con el mismo lenguaje visual que Observaciones:
        avatar + burbuja, badge "Corregido" en verde, composer en pildora). */}
    <Dialog open={fotoAmpliadaIndex != null} onOpenChange={(v) => !v && setFotoAmpliadaIndex(null)}>
      <DialogContent
        overlayClassName="bg-black/90 backdrop-blur-sm"
        className="flex max-h-[92dvh] w-full max-w-[95vw] flex-col gap-0 overflow-hidden rounded-2xl border-white/10 bg-[#0B0B0C] p-0 sm:max-w-3xl [&>button]:z-20 [&>button]:rounded-full [&>button]:bg-black/50 [&>button]:p-1.5 [&>button]:text-white/90 [&>button]:backdrop-blur-sm [&>button]:hover:bg-black/70"
      >
        {fotoAmpliadaUrl && (
          <>
            {/* `min-h-[40dvh]`: un <img> sin ancho/alto propios todavia (bytes sin terminar de
                bajar) mide ~0px — sin este piso, el dialogo abria colapsado al tamaño del panel
                de comentarios de abajo, como si la foto nunca fuera a aparecer. El <img> real
                queda invisible (no desmontado, para que su `onLoad` si dispare) hasta que
                `fotoAmpliadaCargando` se apague. */}
            <div className="relative flex w-full min-h-[40dvh] shrink-0 items-center justify-center bg-black">
              {fotoAmpliadaFileId ? (
                <>
                  {fotoAmpliadaCargando && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Loader2 className="h-6 w-6 animate-spin text-white/40" />
                    </div>
                  )}
                  <img
                    key={fotoAmpliadaFileId}
                    src={`/api/drive-thumbnail?id=${encodeURIComponent(fotoAmpliadaFileId)}&size=1600`}
                    alt=""
                    onLoad={() => setFotoAmpliadaCargando(false)}
                    onError={() => setFotoAmpliadaCargando(false)}
                    className={cn(
                      "max-h-[58dvh] w-auto max-w-full object-contain",
                      fotoAmpliadaCargando && "invisible"
                    )}
                  />
                </>
              ) : (
                <div className="flex h-72 w-full items-center justify-center text-sm text-white/50">
                  Cargando...
                </div>
              )}

              {/* Barra flotante superior: contador + abrir en Drive, sobre la imagen (no le
                  resta alto al visor). Siempre visible — a diferencia de las flechas, no
                  depende de hover, para que no se sienta oculta en touch/mobile. */}
              <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent p-3">
                <span className="pointer-events-auto rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm">
                  {fotoAmpliadaIndex! + 1} / {galeriaFotos.length}
                </span>
                <div className="pointer-events-auto mr-10 flex items-center gap-1.5">
                  {puedeEditarMaterial && (
                    <>
                      <button
                        type="button"
                        onClick={() => pedirReemplazoFoto(fotoAmpliadaUrl)}
                        disabled={reemplazandoFoto}
                        className="flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground transition-opacity hover:brightness-95 disabled:opacity-50"
                        title="Reemplaza esta foto en el mismo lugar; sus observaciones pasan a la nueva"
                      >
                        {reemplazandoFoto ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                        {reemplazandoFoto ? "Subiendo..." : "Subir correccion"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`Quitar la foto ${fotoAmpliadaIndex! + 1} de la galeria?`)) return;
                          const url = fotoAmpliadaUrl;
                          setFotoAmpliadaIndex(null);
                          void onEliminarFoto(url);
                        }}
                        className="flex items-center gap-1 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm transition-colors hover:bg-destructive"
                        title="Quitar foto"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <a
                    href={fotoAmpliadaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm transition-colors hover:bg-black/70"
                    title="Abrir en Drive"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              {/* Siempre visibles — no solo en hover (igual que la barra superior): en touch no
                  hay hover persistente, asi que un boton que dependa de el es invisible/inusable
                  en celular. Son el UNICO modo de pasar de foto ahi (el atajo de teclado no sirve
                  sin teclado fisico). */}
              {fotoAmpliadaIndex! > 0 && (
                <button
                  type="button"
                  onClick={() => setFotoAmpliadaIndex((i) => (i != null ? i - 1 : i))}
                  className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-colors hover:bg-black/70"
                  title="Foto anterior"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
              )}
              {fotoAmpliadaIndex! < galeriaFotos.length - 1 && (
                <button
                  type="button"
                  onClick={() => setFotoAmpliadaIndex((i) => (i != null ? i + 1 : i))}
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-colors hover:bg-black/70"
                  title="Siguiente foto"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              )}
            </div>

            {/* Comentar sin salir de la vista ampliada — antes solo se podia desde la columna
                de Observaciones, afuera de este lightbox. Amarrado siempre a ESTA foto. Mismo
                estilo de burbuja/avatar que la columna de Observaciones, para que se lea como
                parte del mismo sistema, no como un cuadro de chat aparte. */}
            <div className="min-h-0 shrink-0 space-y-3 border-t border-white/10 bg-white/[0.03] p-3.5">
              {comentariosDeFotoAmpliada.length > 0 && (
                <div className="max-h-48 space-y-2.5 overflow-y-auto pr-1 sin-barra">
                  {comentariosDeFotoAmpliada.map((c) => (
                    <div key={c.id} className="flex items-start gap-2">
                      {esCorreoGrupoOrtiz(correoDe(c.autorId)) ? (
                        <LogoGoAvatar className="h-6 w-6" nombre={c.autorNombre} />
                      ) : (
                        <Avatar className="h-6 w-6 shrink-0">
                          <AvatarFallback className="text-[9px] bg-white/10 text-white/80">
                            {iniciales(c.autorNombre)}
                          </AvatarFallback>
                        </Avatar>
                      )}
                      <div className="min-w-0 flex-1 rounded-lg rounded-tl-none bg-white/5 px-2.5 py-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-white">{c.autorNombre}</span>
                          {c.corregido && (
                            <span className="flex items-center gap-1 rounded-full bg-green-500/15 px-1.5 py-0.5 text-[10px] font-medium text-green-400">
                              <CheckCircle2 className="h-2.5 w-2.5" /> Corregido
                            </span>
                          )}
                          {puedeBorrarComentario(c) && (
                            <button
                              type="button"
                              onClick={() => onEliminarComentario(c)}
                              disabled={eliminarComentario.isPending}
                              className="ml-auto rounded p-0.5 text-white/50 hover:bg-white/10 hover:text-red-400 disabled:opacity-50"
                              title="Eliminar comentario"
                              aria-label="Eliminar comentario"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-white/85">{c.texto}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {puedeComentar && !yaResuelto && (
                <div className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 py-1 pl-4 pr-1.5 focus-within:border-white/30">
                  <input
                    value={comentarioLightbox}
                    onChange={(e) => setComentarioLightbox(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) onComentarLightbox();
                    }}
                    placeholder="Comentar sobre esta foto..."
                    className="h-7 min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={onComentarLightbox}
                    disabled={agregarComentario.isPending || !comentarioLightbox.trim()}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground transition-opacity hover:brightness-95 disabled:opacity-30"
                    title="Enviar"
                  >
                    <SendHorizontal className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
    <ConfirmDialog
      open={fechaPropuesta !== null}
      onOpenChange={(o) => {
        if (!o && !cambiarFecha.isPending) setFechaPropuesta(null);
      }}
      title="¿Cambiar la fecha de entrega?"
      confirmLabel={cambiarFecha.isPending ? "Guardando..." : "Cambiar fecha"}
      onConfirm={confirmarCambioFecha}
      description={
        <div className="space-y-3">
          <div className="flex items-center justify-center gap-3 rounded-md border border-border bg-bg-secondary px-3 py-3">
            <div className="text-center">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Antes</p>
              <p className="text-sm font-medium text-muted-foreground line-through">
                {entregable?.fechaCompromiso ? formatFecha(entregable.fechaCompromiso) : "Sin fecha"}
              </p>
            </div>
            <span className="text-muted-foreground">→</span>
            <div className="text-center">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Nueva</p>
              <p className="text-sm font-semibold text-text-primary">{fechaPropuesta ? formatFecha(fechaPropuesta) : ""}</p>
            </div>
          </div>
          <p>Se actualiza en calendario, atrasos y reporte de pendientes.</p>
          {errorFecha && <p className="text-sm text-destructive">{errorFecha}</p>}
        </div>
      }
    />
    <ConfirmDialog
      open={comentarioABorrar !== null}
      onOpenChange={(o) => {
        if (!o && !eliminarComentario.isPending) setComentarioABorrar(null);
      }}
      destructive
      title="¿Borrar este comentario?"
      confirmLabel={eliminarComentario.isPending ? "Borrando..." : "Borrar comentario"}
      onConfirm={confirmarEliminarComentario}
      description={
        <div className="space-y-2">
          <p>Se quita para todos y no se puede deshacer.</p>
          {comentarioABorrar && (
            <p className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-bg-secondary px-3 py-2 text-sm text-text-primary">
              {comentarioABorrar.texto}
            </p>
          )}
          {errorBorrarComentario && <p className="text-sm text-destructive">{errorBorrarComentario}</p>}
        </div>
      }
    />
    </>
  );
}
