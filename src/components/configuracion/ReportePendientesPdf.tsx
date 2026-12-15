import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Eye, FileDown, Loader2 } from "lucide-react";
import { useEntregables, useSalidas, useUsuarios } from "@/hooks/useCatalogos";
import { useProyectos } from "@/hooks/useProyectos";
import { aFecha, inicioDeSemana, yaSeEntrego } from "@/lib/periodo";
import {
  CATEGORIA_CONTENIDO_LABELS,
  ESTADO_ENTREGABLE_LABELS,
  PRIORIDAD_LABELS,
  TIPO_ACTIVIDAD_SALIDA_LABELS,
} from "@/lib/labels";
import { cn, formatFecha } from "@/lib/utils";
import type { FilaPendiente, SalidaPdf, TonoEstado } from "@/lib/pdfPendientes";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Entregable, EstadoEntregable } from "@/types";

/** Estados que cuentan como "pendiente" (aun no aprobado/entregado). */
const ESTADOS_PENDIENTES: EstadoEntregable[] = ["pendiente", "en_proceso", "correcciones", "en_revision"];

/** Trabajo del responsable: aun no entrega nada, o le pidieron correcciones. */
const porHacer = (e: Entregable) => e.estado === "correcciones" || !yaSeEntrego(e);

/** Dia en que se pidieron las correcciones (ultima observacion); null si no aplica o no hay dato. */
function diaCorreccion(e: Entregable): Date | null {
  if (e.estado !== "correcciones" || !e.fechaCorrecciones) return null;
  const f = aFecha(e.fechaCorrecciones);
  return isNaN(f.getTime()) ? null : aDia(f);
}

/** Fecha con la que se filtra y ordena: la correccion cuenta en la semana en que se PIDIO;
 * todo lo demas, en su fecha de entrega. */
function fechaRef(e: Entregable): Date | null {
  const corr = diaCorreccion(e);
  if (corr) return corr;
  return e.fechaCompromiso ? aDia(aFecha(e.fechaCompromiso)) : null;
}

type Periodo =
  | "esta_semana"
  | "proxima_semana"
  | "dos_semanas"
  | "tres_semanas"
  | "este_mes"
  | "proximo_mes"
  | "personalizado"
  | "todos";

/** El orden aqui es el orden de los botones. */
const PERIODO_LABELS: Record<Periodo, string> = {
  esta_semana: "Esta semana",
  proxima_semana: "Próxima semana",
  dos_semanas: "Esta y la próxima",
  tres_semanas: "Próximas 3 semanas",
  este_mes: "Este mes",
  proximo_mes: "Próximo mes",
  personalizado: "Elegir fechas",
  todos: "Todos los pendientes",
};

/** YYYY-MM-DD en hora local. */
function aIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function aDia(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** [inicio, fin) del periodo; null = sin limite. `desde`/`hasta` (YYYY-MM-DD, ambos incluidos)
 * solo aplican a "personalizado". */
function rangoDe(p: Periodo, hoy: Date, desde: string, hasta: string): [Date, Date] | null {
  if (p === "todos") return null;
  if (p === "personalizado") {
    let a = aDia(aFecha(desde));
    let b = aDia(aFecha(hasta));
    if (b < a) [a, b] = [b, a];
    const fin = new Date(b);
    fin.setDate(fin.getDate() + 1);
    return [a, fin];
  }
  if (p === "esta_semana" || p === "proxima_semana" || p === "dos_semanas" || p === "tres_semanas") {
    const ini = inicioDeSemana(hoy);
    if (p === "proxima_semana") ini.setDate(ini.getDate() + 7);
    const semanas = p === "dos_semanas" ? 2 : p === "tres_semanas" ? 3 : 1;
    const fin = new Date(ini);
    fin.setDate(fin.getDate() + 7 * semanas);
    return [ini, fin];
  }
  const mes = hoy.getMonth() + (p === "proximo_mes" ? 1 : 0);
  return [new Date(hoy.getFullYear(), mes, 1), new Date(hoy.getFullYear(), mes + 1, 1)];
}

function textoRango(p: Periodo, r: [Date, Date] | null): string {
  if (!r) return PERIODO_LABELS[p];
  const [ini, finExcl] = r;
  if (p === "este_mes" || p === "proximo_mes") {
    const mes = ini.toLocaleDateString("es-MX", { month: "long", year: "numeric" });
    return `${PERIODO_LABELS[p]} · ${mes.charAt(0).toUpperCase()}${mes.slice(1)}`;
  }
  const fin = new Date(finExcl);
  fin.setDate(fin.getDate() - 1);
  const f = (d: Date, anio: boolean) =>
    d.toLocaleDateString("es-MX", { day: "numeric", month: "short", ...(anio ? { year: "numeric" } : {}) });
  // Año en la fecha inicial solo si cambia de año (ej. 14 dic 2026 – 1 ene 2027)
  const rangoTxt = `${f(ini, ini.getFullYear() !== fin.getFullYear())} – ${f(fin, true)}`;
  if (p === "personalizado") return `Del ${rangoTxt.replace(" – ", " al ")}`;
  return `${PERIODO_LABELS[p]} · ${rangoTxt}`;
}

/** Dias que faltan (positivo) o de retraso (negativo) respecto a hoy. null si no tiene fecha. */
function diasRestantes(e: Entregable, hoy: Date): number | null {
  if (!e.fechaCompromiso) return null;
  const c = aDia(aFecha(e.fechaCompromiso));
  if (isNaN(c.getTime()) || c.getTime() === 0) return null;
  return Math.round((c.getTime() - hoy.getTime()) / 86_400_000);
}

/**
 * Solo superadmin: PDF de UNA diapositiva 16:9 con los entregables pendientes y su fecha de entrega,
 * filtrable por periodo (semana/mes) y responsable. Vista previa en la misma tarjeta antes de bajarlo.
 */
export function ReportePendientesPdf() {
  const { data: entregables = [], isLoading } = useEntregables();
  const { data: usuarios = [] } = useUsuarios();
  const { data: proyectos = [] } = useProyectos();
  const { data: salidas = [] } = useSalidas();
  const [periodo, setPeriodo] = useState<Periodo>("esta_semana");
  const [desde, setDesde] = useState(() => aIso(new Date()));
  const [hasta, setHasta] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return aIso(d);
  });
  const [responsable, setResponsable] = useState<string>("todos");
  const [incluirAtrasados, setIncluirAtrasados] = useState(true);
  const [incluirEntregados, setIncluirEntregados] = useState(true);
  const [incluirSalidas, setIncluirSalidas] = useState(true);
  const [generando, setGenerando] = useState<"ver" | "bajar" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vistaUrl, setVistaUrl] = useState<string | null>(null);

  const nombreDe = (id: string) => usuarios.find((u) => u.id === id)?.nombre ?? "Sin asignar";
  const proyectoDe = (id?: string) =>
    id ? proyectos.find((p) => p.id === id)?.nombre ?? "Proyecto eliminado" : "Sin proyecto";

  const base = useMemo(
    () => entregables.filter((e) => ESTADOS_PENDIENTES.includes(e.estado) && !e.descartadoEn && !e.esDemo),
    [entregables]
  );

  const responsables = useMemo(() => {
    const ids = new Set(base.map((e) => e.responsableId));
    return usuarios.filter((u) => ids.has(u.id)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [base, usuarios]);

  const hoy = aDia(new Date());
  const rango = rangoDe(periodo, hoy, desde, hasta);

  const pendientes = useMemo(() => {
    return base
      // Correcciones siempre salen: es trabajo pendiente del responsable sobre ese entregable.
      .filter((e) => incluirEntregados || porHacer(e))
      .filter((e) => responsable === "todos" || e.responsableId === responsable)
      .filter((e) => {
        if (!rango) return true;
        // Correcciones: solo en el periodo en que se pidieron (aunque su entrega fuera antes).
        const corr = diaCorreccion(e);
        if (corr) return corr >= rango[0] && corr < rango[1];
        const d = diasRestantes(e, hoy);
        if (d === null) return false; // sin fecha: solo en "Todos"
        const c = aDia(aFecha(e.fechaCompromiso));
        if (c >= rango[0] && c < rango[1]) return true;
        // de antes del periodo: lo que no se ha entregado, o lo que regreso a correcciones
        return incluirAtrasados && d < 0 && porHacer(e);
      })
      .sort((a, b) => {
        // primero lo que falta hacer (incluye correcciones), al final lo que espera revision
        const ea = porHacer(a) ? 0 : 1;
        const eb = porHacer(b) ? 0 : 1;
        if (ea !== eb) return ea - eb;
        const fa = fechaRef(a)?.getTime() ?? Infinity;
        const fb = fechaRef(b)?.getTime() ?? Infinity;
        return fa - fb;
      });
  }, [base, responsable, periodo, incluirAtrasados, incluirEntregados, desde, hasta, hoy.getTime()]);

  /** Salidas a grabar pendientes: de hoy en adelante (dentro del periodo), sin las rechazadas.
   * Con un responsable elegido, solo donde va (personal asignado o responsable de produccion). */
  const salidasPend = useMemo(() => {
    return salidas
      .filter((s) => s.estadoAutorizacion !== "rechazada" && s.fecha)
      .filter(
        (s) => responsable === "todos" || s.responsableProduccionId === responsable || s.personalAsignado?.includes(responsable)
      )
      .filter((s) => {
        const f = aDia(aFecha(s.fecha));
        if (f < hoy) return false;
        return !rango || (f >= rango[0] && f < rango[1]);
      })
      .sort((a, b) => aFecha(a.fecha).getTime() - aFecha(b.fecha).getTime() || (a.horaSalida ?? "").localeCompare(b.horaSalida ?? ""));
  }, [salidas, responsable, periodo, desde, hasta, hoy.getTime()]);

  const atrasados = pendientes.filter((e) => !yaSeEntrego(e) && (diasRestantes(e, hoy) ?? 0) < 0).length;
  const entregados = pendientes.filter((e) => !porHacer(e)).length;
  const correcciones = pendientes.filter((e) => e.estado === "correcciones").length;

  // Cualquier cambio de filtro invalida la vista previa
  useEffect(() => setVistaUrl(null), [pendientes, salidasPend, incluirSalidas]);
  // Libera el blob anterior al cambiar o al salir de la pagina
  useEffect(() => () => void (vistaUrl && URL.revokeObjectURL(vistaUrl)), [vistaUrl]);

  const armar = async () => {
    const filas: FilaPendiente[] = pendientes.map((e, i) => {
      const prioridad = e.prioridad ?? "media";
      return {
        num: i + 1,
        nombre: e.nombre,
        proyecto: proyectoDe(e.proyectoId),
        tipo: CATEGORIA_CONTENIDO_LABELS[e.tipo] ?? e.tipo,
        responsable: nombreDe(e.responsableId),
        prioridad: PRIORIDAD_LABELS[prioridad],
        prioridadAlta: prioridad === "alta" || prioridad === "critica",
        estado: ESTADO_ENTREGABLE_LABELS[e.estado],
        tonoEstado: e.estado as TonoEstado,
        fecha: formatFecha(e.fechaCompromiso),
        d: diasRestantes(e, hoy),
        entregado: !porHacer(e),
        correccion: e.estado === "correcciones",
        fechaCorreccion: (() => {
          const c = diaCorreccion(e);
          return c ? c.toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(".", "") : undefined;
        })(),
      };
    });
    const filtroTxt = [
      responsable === "todos" ? "Todo el equipo" : nombreDe(responsable),
      rango && incluirAtrasados ? "incluye atrasados" : null,
      incluirEntregados ? null : "sin en revisión",
    ]
      .filter(Boolean)
      .join(" · ");
    const salidasPdf: SalidaPdf[] = salidasPend.map((s) => {
      const f = aDia(aFecha(s.fecha));
      const personal = [...new Set([s.responsableProduccionId, ...(s.personalAsignado ?? [])].filter(Boolean))];
      return {
        fecha: f.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" }),
        d: Math.round((f.getTime() - hoy.getTime()) / 86_400_000),
        hora: s.horaSalida || "—",
        jornada: s.nombreJornada,
        lugar: s.planta,
        actividad: TIPO_ACTIVIDAD_SALIDA_LABELS[s.tipoActividad] ?? s.tipoActividad,
        personal: personal.map(nombreDe).join(", ") || "—",
        autorizada: s.estadoAutorizacion === "autorizada",
      };
    });
    const { armarPdfPendientes } = await import("@/lib/pdfPendientes");
    return armarPdfPendientes({
      filas,
      salidas: incluirSalidas ? salidasPdf : undefined,
      periodoTxt: textoRango(periodo, rango),
      filtroTxt,
      fechaGen: new Date().toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" }),
    });
  };

  const ejecutar = async (modo: "ver" | "bajar") => {
    setGenerando(modo);
    setError(null);
    try {
      const pdf = await armar();
      if (modo === "ver") {
        setVistaUrl(URL.createObjectURL(pdf.output("blob")));
      } else {
        const sufijo =
          periodo === "personalizado" && rango
            ? `${aIso(rango[0])}-a-${aIso(new Date(rango[1].getTime() - 86_400_000))}`
            : periodo.replace(/_/g, "-");
        pdf.save(`pendientes-${sufijo}-${new Date().toISOString().slice(0, 10)}.pdf`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar el PDF.");
    } finally {
      setGenerando(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5" /> Reporte de pendientes y fechas de entrega
        </CardTitle>
        <CardDescription>
          Una diapositiva PDF con los entregables sin aprobar ni entregar del periodo que elijas, ordenados por
          fecha de entrega. No incluye descartados ni pruebas de edición.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(PERIODO_LABELS) as Periodo[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriodo(p)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                periodo === p
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border text-muted-foreground hover:bg-bg-secondary hover:text-foreground"
              )}
            >
              {PERIODO_LABELS[p]}
            </button>
          ))}
        </div>

        {periodo === "personalizado" && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-48 space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Desde</span>
              <DatePicker value={desde} onChange={setDesde} permitirPasado />
            </div>
            <div className="w-48 space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Hasta</span>
              <DatePicker value={hasta} onChange={setHasta} permitirPasado />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="w-56">
            <Select value={responsable} onValueChange={setResponsable}>
              <SelectTrigger>
                <SelectValue placeholder="Responsable" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todo el equipo</SelectItem>
                {responsables.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className={cn("flex items-center gap-2 text-sm", !rango && "opacity-50")}>
            <input
              type="checkbox"
              checked={incluirAtrasados}
              disabled={!rango}
              onChange={(e) => setIncluirAtrasados(e.target.checked)}
              className="h-4 w-4 rounded border-border"
            />
            Incluir atrasados de antes
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={incluirEntregados}
              onChange={(e) => setIncluirEntregados(e.target.checked)}
              className="h-4 w-4 rounded border-border"
            />
            Incluir en revisión (ya subidos, esperan aprobación)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={incluirSalidas}
              onChange={(e) => setIncluirSalidas(e.target.checked)}
              className="h-4 w-4 rounded border-border"
            />
            Incluir salidas a grabar
          </label>
        </div>

        <p className="text-sm text-muted-foreground">
          {isLoading ? (
            "Cargando entregables..."
          ) : (
            <>
              <span className="font-medium text-foreground">{textoRango(periodo, rango)}</span> — {pendientes.length - entregados - correcciones} por entregar
              {atrasados > 0 && <span className="text-destructive"> · {atrasados} atrasados</span>}
              {correcciones > 0 && <span> · {correcciones} en correcciones</span>}
              {entregados > 0 && <span> · {entregados} ya entregados (en revisión)</span>}
              {incluirSalidas && <span> · {salidasPend.length} salidas a grabar</span>}
            </>
          )}
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}

        {vistaUrl && (
          <div className="overflow-hidden rounded-xl border border-border">
            <iframe title="Vista previa del PDF" src={`${vistaUrl}#toolbar=0&view=Fit`} className="aspect-video w-full" />
          </div>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => ejecutar("ver")} disabled={generando !== null || isLoading} className="gap-1.5">
          {generando === "ver" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
          Vista previa
        </Button>
        <Button onClick={() => ejecutar("bajar")} disabled={generando !== null || isLoading} className="gap-1.5">
          {generando === "bajar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
          {generando === "bajar" ? "Generando..." : "Descargar PDF"}
        </Button>
      </CardFooter>
    </Card>
  );
}
