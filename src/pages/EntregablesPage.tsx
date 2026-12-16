import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { AlarmClock, Ban, CalendarCheck, Eye, EyeOff, RotateCcw, Trash2 } from "lucide-react";
import { useDescartarEntregable, useEliminarEntregable } from "@/hooks/useEntregables";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEntregables, useEntregablesDescartados } from "@/hooks/useCatalogos";
import { useProyectos } from "@/hooks/useProyectos";
import { useUsuarios } from "@/hooks/useCatalogos";
import { useGuiones } from "@/hooks/useGuiones";
import { useAuth } from "@/context/AuthContext";
import { puedeAprobarEntregables, puedeAsignarEntregables } from "@/lib/roles";
import { aFecha, fechaActividadEntregable, inicioDeSemana, yaSeEntrego } from "@/lib/periodo";
import {
  CATEGORIA_CONTENIDO_LABELS,
  ESTADO_ENTREGABLE_BADGE,
  ESTADO_ENTREGABLE_LABELS,
  ESTADO_GUION_LABELS,
  PRIORIDAD_BADGE,
  PRIORIDAD_LABELS,
  ULTIMA_ACTIVIDAD_BADGE,
  ULTIMA_ACTIVIDAD_LABELS,
  compararPorPrioridad,
} from "@/lib/labels";
import { cn, formatFecha } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DemoBadge } from "@/components/DemoBadge";
import { NuevoEntregableDialog } from "@/components/entregables/NuevoEntregableDialog";
import { CargarEntregableHistoricoDialog } from "@/components/entregables/CargarEntregableHistoricoDialog";
import { RevisarEntregableDialog } from "@/components/entregables/RevisarEntregableDialog";
import { NuevoGuionDialog } from "@/components/guiones/NuevoGuionDialog";
import { RevisarGuionDialog } from "@/components/guiones/RevisarGuionDialog";
import { MiniaturaVideo } from "@/components/entregables/MiniaturaVideo";
import { ResumenSemanal } from "@/components/entregables/ResumenSemanal";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/layout/PageHeader";
import type { Entregable, EstadoEntregable, EstadoGuion } from "@/types";

const ESTADOS_ACTIVOS: EstadoEntregable[] = ["pendiente", "en_proceso", "en_revision", "correcciones"];

/** Ultima modificacion real. Sin subida/aprobacion/entrega: fecha de creacion (NO compromiso —
 * un compromiso a futuro ponia tarjetas sin tocar arriba de lo recien subido). */
function fechaDeOrden(e: Entregable): Date {
  const sinActividad = !e.ultimaActividad?.en && !e.fechaEnviado && !e.fechaAprobado && !e.fechaEntregado;
  if (sinActividad && e.creadoEn) {
    const c = aFecha(e.creadoEn);
    if (!Number.isNaN(c.getTime()) && c.getTime() > 0) return c;
  }
  return fechaActividadEntregable(e);
}

/** Dias de retraso: compromiso ya paso y NUNCA se entrego nada. Si ya se subio/envio una vez
 * (aunque luego pidan cambios chicos) la tarea se cumplio: no es retraso. 0 = a tiempo / sin fecha. */
function diasRetraso(e: Entregable, ahora: Date): number {
  if (!e.fechaCompromiso || yaSeEntrego(e)) return 0;
  const compromiso = aFecha(e.fechaCompromiso);
  if (Number.isNaN(compromiso.getTime()) || compromiso.getFullYear() < 2000) return 0;
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const c = new Date(compromiso.getFullYear(), compromiso.getMonth(), compromiso.getDate());
  return Math.max(0, Math.round((hoy.getTime() - c.getTime()) / 86_400_000));
}

function etiquetaMes(inicio: Date): string {
  const txt = inicio.toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

/** "todos" | "semana" | "semana_pasada" | "m:AAAA-MM" (un mes concreto, elegido de la lista de
 * meses que tienen entregables). Antes solo habia "Este mes"/"Mes pasado" — no se podia ir a
 * octubre, septiembre, etc. sin ver "Todo" revuelto. */
type FiltroPeriodoEntregables = string;

function claveMes(f: Date): string {
  return `m:${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`;
}

function mesDeClave(clave: string): Date {
  const [a, m] = clave.slice(2).split("-").map(Number);
  return new Date(a, m - 1, 1);
}

type OrdenEntregables = "reciente" | "nombre" | "proyecto";

const ORDEN_LABELS: Record<OrdenEntregables, string> = {
  reciente: "Mas recientes",
  nombre: "Nombre (A-Z)",
  proyecto: "Por proyecto",
};

/** Orden natural: "cap-2" antes que "cap-10" (localeCompare simple los revolvia). */
const compararNombre = (a: Entregable, b: Entregable) =>
  a.nombre.localeCompare(b.nombre, "es", { numeric: true, sensitivity: "base" });

/** Modificado hace menos de 24h — se marca "Nuevo" en la tarjeta para que lo recien subido/corregido salte a la vista. */
const MS_RECIENTE = 24 * 60 * 60 * 1000;

function inicioSemanaConOffset(ahora: Date, semanasAtras: number): Date {
  const base = new Date(ahora);
  base.setDate(base.getDate() - semanasAtras * 7);
  return inicioDeSemana(base);
}

/** Lo aprobado/entregado se acumula mes tras mes — se filtra por su fecha mas reciente.
 * Trabajo activo (pendiente/en proceso/en revision/correcciones) NUNCA desaparece en el periodo
 * actual ("Este mes"/"Esta semana"): antes se filtraba igual que lo terminado y un video en
 * correcciones con compromiso de otra semana se "perdia". En periodos pasados se filtra por fecha. */
function coincideFiltroPeriodo(e: Entregable, filtro: FiltroPeriodoEntregables, ahora: Date): boolean {
  if (filtro === "todos") return true;
  const esPeriodoActual = filtro === "semana" || filtro === claveMes(ahora);
  if (esPeriodoActual && ESTADOS_ACTIVOS.includes(e.estado)) return true;
  const fecha = fechaDeOrden(e);
  if (filtro === "semana" || filtro === "semana_pasada") {
    const inicio = inicioSemanaConOffset(ahora, filtro === "semana" ? 0 : 1);
    const fin = new Date(inicio);
    fin.setDate(fin.getDate() + 7);
    return fecha >= inicio && fecha < fin;
  }
  return claveMes(fecha) === filtro;
}

/** Mas reciente primero: lo recien subido/corregido/aprobado arriba (antes se ordenaba por
 * prioridad y un video recien subido quedaba enterrado entre los viejos). Empate: prioridad. */
function compararPorActividad(a: Entregable, b: Entregable): number {
  const d = fechaDeOrden(b).getTime() - fechaDeOrden(a).getTime();
  return d !== 0 ? d : compararPorPrioridad(a.prioridad, b.prioridad);
}

/** Agrupa por MES (mas reciente primero) — por semana se partia demasiado y se perdian
 * tarjetas entre grupos. Dentro del grupo el orden sigue siendo por prioridad. */
function agruparPorMes(items: Entregable[]) {
  const grupos = new Map<number, Entregable[]>();
  items.forEach((e) => {
    const f = fechaDeOrden(e);
    const inicio = new Date(f.getFullYear(), f.getMonth(), 1).getTime();
    if (!grupos.has(inicio)) grupos.set(inicio, []);
    grupos.get(inicio)!.push(e);
  });
  return [...grupos.entries()]
    .sort(([a], [b]) => b - a)
    .map(([inicioMs, itemsMes]) => ({ inicio: new Date(inicioMs), items: itemsMes }));
}

const COLUMNAS: EstadoEntregable[] = [
  "pendiente",
  "en_proceso",
  "en_revision",
  "correcciones",
  "aprobado",
  "entregado",
];

const COLUMNAS_GUION: EstadoGuion[] = ["borrador", "en_revision", "correcciones", "aprobado"];

/** Sentinel del Select de proyecto — Radix no acepta value="" en un SelectItem. */
const SIN_PROYECTO_VALOR = "sin-proyecto";

/** Mismo color por estado que ya usa `ESTADO_ENTREGABLE_BADGE` (ver lib/labels.ts), pero como
 * punto solido + borde — para distinguir las 6 columnas de un vistazo en el submenu, sin tener
 * que leer la etiqueta de cada una. */
const ESTADO_COLOR: Record<EstadoEntregable, { punto: string; activo: string }> = {
  pendiente: { punto: "bg-muted-foreground/50", activo: "border-muted-foreground/50 bg-bg-secondary" },
  en_proceso: { punto: "bg-blue-500", activo: "border-blue-500 bg-blue-500/10" },
  en_revision: { punto: "bg-amber-500", activo: "border-amber-500 bg-amber-500/10" },
  correcciones: { punto: "bg-red-500", activo: "border-red-500 bg-red-500/10" },
  aprobado: { punto: "bg-green-500", activo: "border-green-500 bg-green-500/10" },
  entregado: { punto: "bg-accent-dato", activo: "border-accent-dato bg-accent-dato/10" },
};

export function EntregablesPage() {
  const { usuario } = useAuth();
  const { data: entregables = [], isLoading, isError, refetch } = useEntregables();
  const { data: guiones = [] } = useGuiones();
  const { data: proyectos = [] } = useProyectos();
  const { data: usuarios = [] } = useUsuarios();
  const [seleccionadoId, setSeleccionadoId] = useState<string | null>(null);
  const [guionSeleccionadoId, setGuionSeleccionadoId] = useState<string | null>(null);
  // Que columna de estado se ve en el panel principal — antes eran 6 columnas angostas lado a
  // lado (cards minusculas con 20+ amontonadas, ej. "En revision"); ahora se ve UNA a la vez, a
  // todo el ancho, elegida en el submenu de la derecha (mismo lenguaje visual que el Sidebar
  // principal de la app).
  // "todos" = todas las etapas juntas (default): lo recien subido/modificado sale arriba sin
  // importar en que columna quedo — antes habia que adivinar la columna y parecia que "no salia".
  const [estadoActivo, setEstadoActivo] = useState<EstadoEntregable | "todos">("todos");
  // Al venir del link "Ver entregables" de Equipo (?responsable=<id>), arranca mostrando TODO
  // lo de esa persona (no solo esta semana) — para eso es el link, no para repetir el filtro
  // de siempre y que parezca que no trajo nada.
  const [searchParams, setSearchParams] = useSearchParams();
  const responsableDeLink = searchParams.get("responsable");
  const [filtroPeriodo, setFiltroPeriodo] = useState<FiltroPeriodoEntregables>(() => (responsableDeLink ? "todos" : claveMes(new Date())));
  const [filtroResponsable, setFiltroResponsable] = useState(responsableDeLink ?? "todos");
  const [filtroProyecto, setFiltroProyecto] = useState("todos");
  const [orden, setOrden] = useState<OrdenEntregables>("reciente");
  // Elegir un proyecto = ver TODOS sus videos (cualquier mes) en orden de nombre (cap-1, cap-2...).
  // Con "Este mes" activo se escondian los capitulos ya entregados en meses anteriores.
  const elegirProyecto = (v: string) => {
    setFiltroProyecto(v);
    if (v !== "todos") {
      setFiltroPeriodo("todos");
      setOrden("nombre");
    }
  };
  // Pruebas de edicion (esDemo) vienen aparte, OCULTAS por default — el backend ya solo las
  // manda a superadmin/community, pero aun entre esos dos se quedan fuera del Kanban normal a
  // menos que se pida verlas, para no confundirlas con la entrega real.
  const [mostrarDemo, setMostrarDemo] = useState(false);
  const [tab, setTab] = useState("entregables");
  // Solo superadmin borra entregables desde la tarjeta (el servidor tambien lo permite al lider).
  const eliminarEntregable = useEliminarEntregable();
  const [aEliminar, setAEliminar] = useState<Entregable | null>(null);
  const puedeEliminar = usuario?.rol === "superadmin";
  // Descartar = ya no se subira (cambio de plan). No borra: sale de pendientes/metricas y se
  // puede reactivar desde "Descartados". Superadmin/lider.
  const puedeDescartar = usuario?.rol === "superadmin" || usuario?.rol === "lider_audiovisual";
  const descartar = useDescartarEntregable();
  const [aDescartar, setADescartar] = useState<Entregable | null>(null);
  const [motivoDescarte, setMotivoDescarte] = useState("");
  const [verDescartados, setVerDescartados] = useState(false);
  const { data: descartados = [] } = useEntregablesDescartados(puedeDescartar);
  // Ver solo lo retrasado (cualquier mes) — superadmin/lider.
  const [soloRetrasados, setSoloRetrasados] = useState(false);
  // Resumen semanal (pendientes vs cumplidas) — oculto por default; se abre con "Por semana".
  const [verSemana, setVerSemana] = useState(false);
  const ahora = new Date();
  const totalRetrasados = entregables.filter((e) => (mostrarDemo || !e.esDemo) && diasRetraso(e, ahora) > 0).length;
  const seleccionado = entregables.find((e) => e.id === seleccionadoId) ?? null;
  const guionSeleccionado = guiones.find((g) => g.id === guionSeleccionadoId) ?? null;

  // Al venir de una notificacion ("tu video se aprobo", etc.) con ?abrir=<id>, abre ese
  // entregable de una vez en vez de dejar que lo busque a mano en el Kanban.
  useEffect(() => {
    const abrir = searchParams.get("abrir");
    if (abrir && entregables.some((e) => e.id === abrir)) {
      setSeleccionadoId(abrir);
      setSearchParams((p) => {
        p.delete("abrir");
        return p;
      }, { replace: true });
    }
  }, [searchParams, entregables, setSearchParams]);

  const proyectoDe = (id: string | undefined) =>
    id ? proyectos.find((p) => p.id === id)?.nombre ?? "Proyecto eliminado" : "Sin proyecto";
  const nombreDe = (id: string) => usuarios.find((u) => u.id === id)?.nombre ?? "Usuario eliminado";

  // Compartida entre el header y el submenu de estados — mismo filtro, mismo orden, una sola
  // fuente de verdad. El filtro de periodo aplica a TODAS las columnas por igual (ver selector
  // arriba: "Esta semana" solo muestra lo de esa semana, "Todo" lo muestra todo).
  const itemsDeColumna = (estado: EstadoEntregable | "todos") => {
    return entregables
      .filter(
        (e) =>
          (estado === "todos" || e.estado === estado) &&
          (mostrarDemo || !e.esDemo) &&
          (soloRetrasados ? diasRetraso(e, ahora) > 0 : coincideFiltroPeriodo(e, filtroPeriodo, ahora)) &&
          (filtroResponsable === "todos" || e.responsableId === filtroResponsable) &&
          (filtroProyecto === "todos" ||
            (filtroProyecto === SIN_PROYECTO_VALOR ? !e.proyectoId : e.proyectoId === filtroProyecto))
      )
      .sort(orden === "reciente" ? compararPorActividad : compararNombre);
  };

  // Un mes concreto ya es un solo grupo: se muestra plano, mas reciente arriba. Agrupar ahi
  // metia el trabajo activo de meses viejos bajo encabezados de otro mes (confuso).
  // Orden por nombre: lista plana. Por proyecto: un grupo por proyecto (A-Z), nombres en orden natural.
  const gruposVisibles = (items: Entregable[]): { clave: string; titulo: string; items: Entregable[] }[] => {
    if (orden === "proyecto") {
      const grupos = new Map<string, Entregable[]>();
      items.forEach((e) => {
        const k = proyectoDe(e.proyectoId);
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k)!.push(e);
      });
      return [...grupos.entries()]
        .sort(([a], [b]) => a.localeCompare(b, "es", { numeric: true, sensitivity: "base" }))
        .map(([titulo, its]) => ({ clave: `p:${titulo}`, titulo, items: its }));
    }
    if (soloRetrasados) {
      // Mas atrasado primero.
      const its = [...items].sort((a, b) => diasRetraso(b, ahora) - diasRetraso(a, ahora));
      return its.length ? [{ clave: "retrasados", titulo: "Retrasados (compromiso vencido)", items: its }] : [];
    }
    if (orden === "nombre") {
      const titulo = filtroPeriodo.startsWith("m:") ? etiquetaMes(mesDeClave(filtroPeriodo)) : "Por nombre";
      return items.length ? [{ clave: "nombre", titulo, items }] : [];
    }
    if (filtroPeriodo.startsWith("m:")) {
      return items.length ? [{ clave: filtroPeriodo, titulo: etiquetaMes(mesDeClave(filtroPeriodo)), items }] : [];
    }
    return agruparPorMes(items).map((g) => ({ clave: String(g.inicio.getTime()), titulo: etiquetaMes(g.inicio), items: g.items }));
  };

  // Solo proyectos que tienen entregables, A-Z, con conteo — antes salia todo el catalogo.
  const opcionesProyecto = useMemo(() => {
    const conteo = new Map<string, number>();
    entregables
      .filter((e) => (mostrarDemo || !e.esDemo) && e.proyectoId)
      .forEach((e) => conteo.set(e.proyectoId!, (conteo.get(e.proyectoId!) ?? 0) + 1));
    return [...conteo.entries()]
      .map(([id, n]) => ({ id, nombre: proyectos.find((p) => p.id === id)?.nombre ?? "Proyecto eliminado", n }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true, sensitivity: "base" }));
  }, [entregables, proyectos, mostrarDemo]);

  // Opciones del filtro: cada mes con entregables (mas reciente primero) + el mes actual
  // aunque este vacio. Conteo = lo mismo que se ve al elegir ese mes (en el mes actual incluye
  // el trabajo activo) — antes decia "(1)" y la lista mostraba 2.
  const opcionesMes = useMemo(() => {
    const hoy = new Date();
    const visibles = entregables.filter((e) => mostrarDemo || !e.esDemo);
    const claves = new Set<string>([claveMes(hoy)]);
    visibles.forEach((e) => {
      const f = fechaDeOrden(e);
      if (f.getFullYear() >= 2000) claves.add(claveMes(f));
    });
    return [...claves]
      .sort((a, b) => b.localeCompare(a))
      .map((clave) => ({
        clave,
        etiqueta: etiquetaMes(mesDeClave(clave)),
        n: visibles.filter((e) => coincideFiltroPeriodo(e, clave, hoy)).length,
      }));
  }, [entregables, mostrarDemo]);

  // Texto del boton: solo el nombre, sin conteo (el "(n)" brincaba a otra linea).
  const etiquetaFiltroPeriodo =
    filtroPeriodo === "todos"
      ? "Todo"
      : filtroPeriodo === "semana"
      ? "Esta semana"
      : filtroPeriodo === "semana_pasada"
      ? "Semana pasada"
      : etiquetaMes(mesDeClave(filtroPeriodo));
  const etiquetaFiltroProyecto =
    filtroProyecto === "todos"
      ? "Todos los proyectos"
      : filtroProyecto === SIN_PROYECTO_VALOR
      ? "Sin proyecto"
      : proyectos.find((p) => p.id === filtroProyecto)?.nombre ?? "Proyecto eliminado";

  // Solo quien ya aparece como responsable de algo — no tiene caso listar a todo el catalogo
  // de usuarios (invitados, gestores de venta, etc.) en un filtro pensado para ver trabajo hecho.
  const personasConEntregables = useMemo(() => {
    const ids = new Set(entregables.map((e) => e.responsableId));
    return [...ids]
      .map((id) => ({ id, nombre: nombreDe(id) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [entregables, usuarios]);

  return (
    <div className="space-y-6">
      <PageHeader title="Postproducción y entregables" description="Guiones y versionado de entregables por proyecto.">
        <DemoBadge />
      </PageHeader>

      <Tabs value={tab} onValueChange={setTab}>
        {/* Pestañas a la izquierda, acciones a la derecha en la MISMA linea (antes las acciones
            caian a una segunda linea dentro de la barra de filtros). */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="guiones">Guiones</TabsTrigger>
            <TabsTrigger value="entregables">Entregables</TabsTrigger>
          </TabsList>
          {tab === "entregables" && (
            <div className="flex flex-wrap items-center gap-2">
              {usuario?.rol === "superadmin" && <CargarEntregableHistoricoDialog />}
              {puedeAsignarEntregables(usuario) && <NuevoEntregableDialog />}
            </div>
          )}
        </div>

        <TabsContent value="guiones" className="space-y-4">
          <div className="flex justify-end">{puedeAsignarEntregables(usuario) && <NuevoGuionDialog />}</div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLUMNAS_GUION.map((estado) => {
              const items = guiones.filter((g) => g.estado === estado);
              return (
                <Card key={estado} className="min-w-0">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center justify-between text-sm">
                      {ESTADO_GUION_LABELS[estado]}
                      <span className="text-xs font-normal text-muted-foreground">{items.length}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 p-3 pt-0">
                    {items.map((g) => (
                      <button
                        key={g.id}
                        onClick={() => setGuionSeleccionadoId(g.id)}
                        className="w-full rounded-md border border-border bg-card p-2.5 text-left text-xs transition-colors hover:bg-bg-secondary"
                      >
                        <p className="font-medium text-text-primary">
                          <span className="text-muted-foreground">{g.folio}</span> {g.titulo}
                        </p>
                        <p className="truncate text-muted-foreground">{proyectoDe(g.proyectoId)}</p>
                        <p className="mt-1 text-muted-foreground">{nombreDe(g.responsableId)}</p>
                      </button>
                    ))}
                    {items.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Sin guiones en esta etapa.</p>}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="entregables" className="space-y-4">
          {/* Toolbar unica (antes eran controles sueltos directo sobre el fondo de la pagina,
              sin agrupar — se veian pegados/descuadrados). Un solo contenedor con su propio
              fondo/borde: filtros a la izquierda, acciones a la derecha, incluso cuando el
              `justify-between` las separa mucho en pantallas anchas siguen leyendose como UNA
              barra. Todo a `h-10` (mismo alto que Select/Button por default) para que nada se
              vea mas chico o desalineado que el resto. */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex w-full flex-wrap items-center gap-2 xl:flex-nowrap">
              <Select value={filtroPeriodo} onValueChange={(v) => setFiltroPeriodo(v as FiltroPeriodoEntregables)} disabled={soloRetrasados}>
                <SelectTrigger className="w-full gap-2 sm:w-48 xl:w-auto xl:min-w-0 xl:flex-1" title="Periodo">
                  <span className="min-w-0 flex-1 truncate whitespace-nowrap text-left">
                    <SelectValue>{etiquetaFiltroPeriodo}</SelectValue>
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todo</SelectItem>
                  <SelectItem value="semana">Esta semana</SelectItem>
                  <SelectItem value="semana_pasada">Semana pasada</SelectItem>
                  {opcionesMes.map((m) => (
                    <SelectItem key={m.clave} value={m.clave}>
                      {m.etiqueta} <span className="ml-1 text-xs text-muted-foreground">{m.n}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filtroProyecto} onValueChange={elegirProyecto}>
                <SelectTrigger className="w-full gap-2 sm:w-52 xl:w-auto xl:min-w-0 xl:flex-[1.2]" title="Proyecto">
                  <span className="min-w-0 flex-1 truncate whitespace-nowrap text-left">
                    <SelectValue>{etiquetaFiltroProyecto}</SelectValue>
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los proyectos</SelectItem>
                  <SelectItem value={SIN_PROYECTO_VALOR}>Sin proyecto</SelectItem>
                  {opcionesProyecto.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nombre} <span className="ml-1 text-xs text-muted-foreground">{p.n}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={orden} onValueChange={(v) => setOrden(v as OrdenEntregables)}>
                <SelectTrigger className="w-full gap-2 sm:w-44 xl:w-auto xl:min-w-0 xl:flex-1" title="Ordenar">
                  <span className="min-w-0 flex-1 truncate whitespace-nowrap text-left">
                    <SelectValue />
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ORDEN_LABELS) as OrdenEntregables[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {ORDEN_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {usuario?.rol === "superadmin" && (
                <Select
                  value={filtroResponsable}
                  onValueChange={(v) => {
                    setFiltroResponsable(v);
                    setSearchParams((p) => {
                      if (v === "todos") p.delete("responsable");
                      else p.set("responsable", v);
                      return p;
                    }, { replace: true });
                  }}
                >
                  <SelectTrigger className="w-full sm:w-52 xl:w-auto xl:min-w-0 xl:flex-1">
                    {/* Sin filtro solo dice "Responsable" (antes "Todos los responsables"). */}
                    {filtroResponsable === "todos" ? (
                      <span className="min-w-0 flex-1 truncate whitespace-nowrap text-left">Responsable</span>
                    ) : (
                      <SelectValue className="min-w-0 flex-1 truncate whitespace-nowrap text-left" />
                    )}
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos</SelectItem>
                    {personasConEntregables.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {/* El backend ya solo manda "pruebas de edicion" (esDemo) a superadmin/community —
                  aun asi se quedan ocultas por default en el Kanban normal; este boton las trae
                  de vuelta cuando de verdad se quieren revisar. */}
              {puedeAsignarEntregables(usuario) && (
                <button
                  type="button"
                  onClick={() => setVerSemana((v) => !v)}
                  title="Pendientes y cumplidas por semana de compromiso"
                  className={cn(
                    "flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors xl:px-2.5",
                    verSemana ? "border-accent bg-accent/15 text-text-primary" : "border-border text-muted-foreground hover:bg-bg-secondary"
                  )}
                >
                  <CalendarCheck className="h-3.5 w-3.5" /> Por semana
                </button>
              )}
              {puedeAsignarEntregables(usuario) && (
                <button
                  type="button"
                  onClick={() => setSoloRetrasados((v) => !v)}
                  title="Compromiso vencido y nunca entregado (cualquier mes)"
                  className={cn(
                    "flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors xl:px-2.5",
                    soloRetrasados
                      ? "border-red-300 bg-red-100 text-red-800 dark:border-red-400/30 dark:bg-red-400/15 dark:text-red-300"
                      : "border-border text-muted-foreground hover:bg-bg-secondary"
                  )}
                >
                  <AlarmClock className="h-3.5 w-3.5" />
                  Retrasados
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-[10px] font-semibold",
                      totalRetrasados > 0 ? "bg-red-600 text-white" : "bg-bg-secondary text-muted-foreground"
                    )}
                  >
                    {totalRetrasados}
                  </span>
                </button>
              )}
              {puedeDescartar && descartados.length > 0 && (
                <button
                  type="button"
                  onClick={() => setVerDescartados((v) => !v)}
                  title="Entregables que ya no se subiran — no cuentan en pendientes ni metricas"
                  className={cn(
                    "flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors xl:px-2.5",
                    verDescartados
                      ? "border-text-primary bg-bg-secondary text-text-primary"
                      : "border-border text-muted-foreground hover:bg-bg-secondary"
                  )}
                >
                  <Ban className="h-3.5 w-3.5" />
                  Descartados
                  <span className="rounded-full bg-bg-secondary px-1.5 text-[10px] font-semibold text-muted-foreground">
                    {descartados.length}
                  </span>
                </button>
              )}
              {puedeAprobarEntregables(usuario) && usuario?.rol !== "aprobador_departamental" && (
                <button
                  type="button"
                  onClick={() => setMostrarDemo((v) => !v)}
                  title="Las pruebas de edicion (Demo) estan ocultas por default — este boton las muestra"
                  className={cn(
                    "flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors xl:px-2.5",
                    mostrarDemo
                      ? "border-purple-300 bg-purple-100 text-purple-800 dark:border-purple-400/30 dark:bg-purple-400/15 dark:text-purple-300"
                      : "border-border text-muted-foreground hover:bg-bg-secondary"
                  )}
                >
                  {mostrarDemo ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  Pruebas (Demo)
                </button>
              )}
            </div>
            <p className="w-full text-[11px] text-muted-foreground">
              El mes cuenta el ultimo cambio (subida, correccion o aprobacion). Lo pendiente o en revision siempre sale en el mes actual.
            </p>
          </div>
          {puedeAsignarEntregables(usuario) && verSemana && !isLoading && (
            <ResumenSemanal
              entregables={entregables.filter(
                (e) =>
                  (filtroResponsable === "todos" || e.responsableId === filtroResponsable) &&
                  (filtroProyecto === "todos" ||
                    (filtroProyecto === SIN_PROYECTO_VALOR ? !e.proyectoId : e.proyectoId === filtroProyecto))
              )}
              onAbrir={setSeleccionadoId}
              nombreDe={nombreDe}
              proyectoDe={proyectoDe}
            />
          )}
          {verDescartados && puedeDescartar && (
            <div className="rounded-lg border border-border bg-card p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Descartados — ya no se subiran ({descartados.length})
              </p>
              {descartados.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Nada descartado.</p>
              ) : (
                <div className="space-y-1.5">
                  {[...descartados]
                    .sort((a, b) => (b.descartadoEn ?? "").localeCompare(a.descartadoEn ?? ""))
                    .map((e) => (
                      <div key={e.id} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-text-primary" title={e.nombre}>{e.nombre}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {proyectoDe(e.proyectoId)} · {nombreDe(e.responsableId)} · {ESTADO_ENTREGABLE_LABELS[e.estado]}
                            {e.descartadoEn ? ` · descartado ${formatFecha(e.descartadoEn.slice(0, 10))}` : ""}
                            {e.motivoDescarte ? ` · ${e.motivoDescarte}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={descartar.isPending}
                          onClick={() => descartar.mutate({ id: e.id, motivo: null })}
                          className="flex shrink-0 items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-bg-secondary disabled:opacity-60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reactivar
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
          {isLoading ? (
            <LoadingState label="Cargando entregables…" />
          ) : isError ? (
            <ErrorState label="No se pudieron cargar los entregables." onRetry={() => refetch()} />
          ) : (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              {/* Panel principal: UNA columna de estado a la vez, a todo el ancho — cards grandes
                  con mas aire, en vez del grid de 6 columnas angostas de antes. */}
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex items-center gap-2">
                  {estadoActivo !== "todos" && (
                    <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", ESTADO_COLOR[estadoActivo].punto)} />
                  )}
                  <h3 className="text-sm font-semibold text-text-primary">
                    {estadoActivo === "todos" ? "Todas las etapas" : ESTADO_ENTREGABLE_LABELS[estadoActivo]}
                  </h3>
                  <Badge variant={estadoActivo === "todos" ? "outline" : ESTADO_ENTREGABLE_BADGE[estadoActivo]} className="text-[10px]">
                    {itemsDeColumna(estadoActivo).length}
                  </Badge>
                </div>
                <div className="space-y-5 lg:max-h-[70dvh] lg:overflow-y-auto lg:pr-1 scrollbar-thin">
                  {gruposVisibles(itemsDeColumna(estadoActivo)).map(({ clave, titulo, items: itemsSemana }) => (
                    <div key={clave}>
                      <p className="sticky top-0 z-10 bg-bg-app py-1 text-xs font-semibold text-muted-foreground">
                        {titulo} · {itemsSemana.length}
                      </p>
                      <div className="mt-2 grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {itemsSemana.map((e) => {
                          const fechaAct = fechaDeOrden(e);
                          const dif = ahora.getTime() - fechaAct.getTime();
                          const reciente = dif >= 0 && dif < MS_RECIENTE;
                          return (
                          <div key={e.id} className="group/card relative">
                          <button
                            type="button"
                            onClick={() => setSeleccionadoId(e.id)}
                            className={cn(
                              // Alto fijo: todas las tarjetas iguales (antes las etiquetas/nombre largos las hacian crecer).
                              "flex h-[132px] w-full items-center gap-3 overflow-hidden rounded-md border border-border bg-card p-2.5 text-left text-sm transition-colors hover:bg-bg-secondary",
                              puedeEliminar && "pr-9",
                              reciente && "border-accent-dato ring-1 ring-accent-dato/40"
                            )}
                          >
                            <MiniaturaVideo
                              url={e.urlRevision || e.urlFinal}
                              version={e.ultimaActividad?.en}
                              orientacion={e.orientacionVideo}
                              llenarAlto
                              className="h-24 w-24 shrink-0 rounded-md"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 overflow-hidden">
                                {reciente && (
                                  <Badge className="shrink-0 bg-accent-dato text-[10px] text-white">Nuevo</Badge>
                                )}
                                {puedeAsignarEntregables(usuario) &&
                                  (e.revisoresIds?.length ?? 0) === 0 &&
                                  (proyectos.find((p) => p.id === e.proyectoId)?.revisoresIds?.length ?? 0) === 0 && (
                                    <Badge variant="warning" className="shrink-0 text-[10px]">Sin revisor</Badge>
                                  )}
                                {estadoActivo === "todos" && (
                                  <Badge variant={ESTADO_ENTREGABLE_BADGE[e.estado]} className="shrink-0 text-[10px]">
                                    {ESTADO_ENTREGABLE_LABELS[e.estado]}
                                  </Badge>
                                )}
                                {/* "Media" es la de siempre: solo se marca si es distinta (menos ruido). */}
                                {(e.prioridad ?? "media") !== "media" && (
                                  <Badge variant={PRIORIDAD_BADGE[e.prioridad ?? "media"]} className="shrink-0 text-[10px]">
                                    {PRIORIDAD_LABELS[e.prioridad ?? "media"]}
                                  </Badge>
                                )}
                                {diasRetraso(e, ahora) > 0 && (
                                  <Badge variant="danger" className="shrink-0 text-[10px]" title={`Compromiso: ${formatFecha(e.fechaCompromiso)}`}>
                                    Retrasado {diasRetraso(e, ahora)} d
                                  </Badge>
                                )}
                                {e.esDemo && (
                                  <Badge className="shrink-0 bg-purple-100 text-[10px] text-purple-800 dark:bg-purple-400/15 dark:text-purple-300">
                                    Demo
                                  </Badge>
                                )}
                              </div>
                              <p className="mt-1 truncate font-medium leading-snug text-text-primary" title={e.nombre}>
                                {e.nombre}
                              </p>
                              <p className="truncate text-xs text-muted-foreground" title={proyectoDe(e.proyectoId)}>
                                {proyectoDe(e.proyectoId)}
                              </p>
                              {e.ultimaActividad && (
                                <div className="mt-1 flex items-center gap-1.5 overflow-hidden">
                                  <Badge variant={ULTIMA_ACTIVIDAD_BADGE[e.ultimaActividad.tipo]} className="shrink-0 text-[10px]">
                                    {ULTIMA_ACTIVIDAD_LABELS[e.ultimaActividad.tipo]}
                                  </Badge>
                                  <span className="truncate text-[11px] text-muted-foreground">
                                    {nombreDe(e.ultimaActividad.porId)} ·{" "}
                                    {formatDistanceToNow(new Date(e.ultimaActividad.en), { addSuffix: true, locale: es })}
                                  </span>
                                </div>
                              )}
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <span className="truncate text-xs text-muted-foreground">{nombreDe(e.responsableId)}</span>
                                <Badge variant="outline" className="shrink-0 text-[10px]" title="Ultima modificacion">
                                  {formatFecha(`${fechaAct.getFullYear()}-${String(fechaAct.getMonth() + 1).padStart(2, "0")}-${String(fechaAct.getDate()).padStart(2, "0")}`)}
                                </Badge>
                              </div>
                            </div>
                          </button>
                          {puedeDescartar && (
                            <button
                              type="button"
                              onClick={() => {
                                setMotivoDescarte("");
                                setADescartar(e);
                              }}
                              title="Descartar: ya no se subira (no borra nada, se puede reactivar)"
                              aria-label={`Descartar ${e.nombre}`}
                              className={cn(
                                "absolute top-1.5 rounded-md p-1.5 text-muted-foreground transition-opacity hover:bg-bg-secondary hover:text-text-primary sm:opacity-0 sm:group-hover/card:opacity-100 sm:focus-visible:opacity-100",
                                puedeEliminar ? "right-9" : "right-1.5"
                              )}
                            >
                              <Ban className="h-4 w-4" />
                            </button>
                          )}
                          {puedeEliminar && (
                            <button
                              type="button"
                              onClick={() => setAEliminar(e)}
                              title="Eliminar entregable"
                              aria-label={`Eliminar ${e.nombre}`}
                              className="absolute right-1.5 top-1.5 rounded-md p-1.5 text-muted-foreground transition-opacity hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-400/15 dark:hover:text-red-300 sm:opacity-0 sm:group-hover/card:opacity-100 sm:focus-visible:opacity-100"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {itemsDeColumna(estadoActivo).length === 0 && (
                    <p className="py-10 text-center text-sm text-muted-foreground">Nada en esta columna.</p>
                  )}
                </div>
              </div>

              {/* Submenu de estados, lado derecho — mismo lenguaje visual que el Sidebar
                  principal de la app (ver src/components/layout/Sidebar.tsx). */}
              <nav className="w-full shrink-0 space-y-1 rounded-lg border border-border bg-card p-2 lg:w-56">
                <button
                  type="button"
                  onClick={() => setEstadoActivo("todos")}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md border-l-4 border-transparent px-2.5 py-2.5 text-sm font-medium text-text-primary/80 transition-colors hover:bg-bg-secondary",
                    estadoActivo === "todos" && "border-text-primary bg-bg-secondary font-semibold text-text-primary"
                  )}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-text-primary" />
                  <span className="flex-1 text-left">Todos</span>
                  <Badge variant="outline" className="shrink-0 text-[10px]">
                    {itemsDeColumna("todos").length}
                  </Badge>
                </button>
                {COLUMNAS.map((estado) => {
                  const cantidad = itemsDeColumna(estado).length;
                  const activo = estado === estadoActivo;
                  const color = ESTADO_COLOR[estado];
                  return (
                    <button
                      key={estado}
                      type="button"
                      onClick={() => setEstadoActivo(estado)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-md border-l-4 border-transparent px-2.5 py-2.5 text-sm font-medium text-text-primary/80 transition-colors hover:bg-bg-secondary",
                        activo && cn(color.activo, "text-text-primary font-semibold")
                      )}
                    >
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", color.punto)} />
                      <span className="flex-1 text-left">{ESTADO_ENTREGABLE_LABELS[estado]}</span>
                      <Badge variant={ESTADO_ENTREGABLE_BADGE[estado]} className="shrink-0 text-[10px]">
                        {cantidad}
                      </Badge>
                    </button>
                  );
                })}
              </nav>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={Boolean(aEliminar)}
        onOpenChange={(v) => !v && setAEliminar(null)}
        title={`¿Eliminar el entregable "${aEliminar?.nombre}"?`}
        description={
          <>
            Borra el registro y sus observaciones. El archivo en Google Drive no se borra. No se puede deshacer.
          </>
        }
        confirmLabel="Eliminar"
        destructive
        onConfirm={() => {
          if (aEliminar) eliminarEntregable.mutate(aEliminar.id);
          if (aEliminar?.id === seleccionadoId) setSeleccionadoId(null);
          setAEliminar(null);
        }}
      />
      <ConfirmDialog
        open={Boolean(aDescartar)}
        onOpenChange={(v) => !v && setADescartar(null)}
        title={`¿Descartar "${aDescartar?.nombre}"?`}
        description={
          <div className="space-y-2">
            <p>
              Ya no se subira: sale de pendientes, retrasados y metricas. No se borra nada (material ni observaciones) y
              se puede reactivar desde "Descartados".
            </p>
            <input
              value={motivoDescarte}
              onChange={(ev) => setMotivoDescarte(ev.target.value)}
              maxLength={200}
              placeholder="Motivo (opcional) — ej. cambio de plan, ya no se publica"
              className="h-9 w-full rounded-md border border-border bg-bg-primary px-2.5 text-sm text-text-primary"
            />
          </div>
        }
        confirmLabel="Descartar"
        onConfirm={() => {
          if (aDescartar) descartar.mutate({ id: aDescartar.id, motivo: motivoDescarte });
          if (aDescartar?.id === seleccionadoId) setSeleccionadoId(null);
          setADescartar(null);
        }}
      />
      <RevisarEntregableDialog
        entregable={seleccionado}
        open={Boolean(seleccionadoId)}
        onOpenChange={(open) => !open && setSeleccionadoId(null)}
        nombreResponsable={seleccionado ? nombreDe(seleccionado.responsableId) : ""}
        nombreProyecto={seleccionado ? proyectoDe(seleccionado.proyectoId) : undefined}
        nombreAprobador={seleccionado?.aprobadorId ? nombreDe(seleccionado.aprobadorId) : undefined}
      />
      <RevisarGuionDialog
        guion={guionSeleccionado}
        open={Boolean(guionSeleccionadoId)}
        onOpenChange={(open) => !open && setGuionSeleccionadoId(null)}
        nombreResponsable={guionSeleccionado ? nombreDe(guionSeleccionado.responsableId) : ""}
        nombreProyecto={guionSeleccionado ? proyectoDe(guionSeleccionado.proyectoId) : undefined}
      />
    </div>
  );
}
