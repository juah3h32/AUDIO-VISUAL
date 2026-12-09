import { useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { aFecha, inicioDeSemana, yaSeEntrego } from "@/lib/periodo";
import { ESTADO_ENTREGABLE_BADGE, ESTADO_ENTREGABLE_LABELS } from "@/lib/labels";
import { cn, formatFecha } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { Entregable } from "@/types";


function aDia(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function etiquetaSemana(inicio: Date, offset: number): string {
  const fin = new Date(inicio);
  fin.setDate(fin.getDate() + 6);
  const f = (d: Date) => d.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
  const rango = `${f(inicio)} – ${f(fin)}`;
  if (offset === 0) return `Esta semana · ${rango}`;
  if (offset === -1) return `Semana pasada · ${rango}`;
  if (offset === 1) return `Proxima semana · ${rango}`;
  return rango;
}

/**
 * Entregables por SEMANA de compromiso: cuales se cumplieron (aprobado/entregado) y cuales siguen
 * pendientes (con dias de retraso si ya vencio). Para superadmin/lider.
 */
export function ResumenSemanal({
  entregables,
  onAbrir,
  nombreDe,
  proyectoDe,
}: {
  entregables: Entregable[];
  onAbrir: (id: string) => void;
  nombreDe: (id: string) => string;
  proyectoDe: (id: string | undefined) => string;
}) {
  const [offset, setOffset] = useState(0);
  const hoy = aDia(new Date());

  const { inicio, pendientes, cumplidas } = useMemo(() => {
    const base = new Date();
    base.setDate(base.getDate() + offset * 7);
    const ini = inicioDeSemana(base);
    const fin = new Date(ini);
    fin.setDate(fin.getDate() + 7);
    const deLaSemana = entregables.filter((e) => {
      if (!e.fechaCompromiso || e.esDemo) return false;
      const c = aFecha(e.fechaCompromiso);
      return c >= ini && c < fin;
    });
    const porFecha = (a: Entregable, b: Entregable) =>
      aFecha(a.fechaCompromiso).getTime() - aFecha(b.fechaCompromiso).getTime();
    return {
      inicio: ini,
      pendientes: deLaSemana.filter((e) => !yaSeEntrego(e)).sort(porFecha),
      cumplidas: deLaSemana.filter((e) => yaSeEntrego(e)).sort(porFecha),
    };
  }, [entregables, offset]);

  const total = pendientes.length + cumplidas.length;
  const pct = total ? Math.round((cumplidas.length / total) * 100) : 0;

  const fila = (e: Entregable, cumplida: boolean) => {
    const c = aDia(aFecha(e.fechaCompromiso));
    const retraso = !cumplida ? Math.round((hoy.getTime() - c.getTime()) / 86_400_000) : 0;
    // Cumplida desde la PRIMERA entrega (envio a revision); cambios chicos despues no la atrasan.
    const fechaHecho = e.fechaEnviado || e.fechaAprobado || e.fechaEntregado;
    const tarde = cumplida && fechaHecho ? aDia(aFecha(fechaHecho)) > c : false;
    return (
      <button
        key={e.id}
        type="button"
        onClick={() => onAbrir(e.id)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-bg-secondary"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-text-primary" title={e.nombre}>{e.nombre}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {proyectoDe(e.proyectoId)} · {nombreDe(e.responsableId)}
          </p>
        </div>
        <span className="shrink-0 text-[11px] text-muted-foreground">{formatFecha(e.fechaCompromiso)}</span>
        {cumplida ? (
          <>
            {(e.estado === "en_revision" || e.estado === "correcciones") && (
              <Badge variant={ESTADO_ENTREGABLE_BADGE[e.estado]} className="shrink-0 text-[10px]">
                {ESTADO_ENTREGABLE_LABELS[e.estado]}
              </Badge>
            )}
            <Badge variant={tarde ? "warning" : "success"} className="shrink-0 text-[10px]">
              {tarde ? "Tarde" : "A tiempo"}
            </Badge>
          </>
        ) : retraso > 0 ? (
          <Badge variant="danger" className="shrink-0 text-[10px]">Retrasado {retraso} d</Badge>
        ) : (
          <Badge variant={ESTADO_ENTREGABLE_BADGE[e.estado]} className="shrink-0 text-[10px]">
            {ESTADO_ENTREGABLE_LABELS[e.estado]}
          </Badge>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOffset((o) => o - 1)}
          className="rounded-md border border-border p-1.5 hover:bg-bg-secondary"
          aria-label="Semana anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="min-w-0 text-sm font-semibold">{etiquetaSemana(inicio, offset)}</span>
        <button
          type="button"
          onClick={() => setOffset((o) => o + 1)}
          className="rounded-md border border-border p-1.5 hover:bg-bg-secondary"
          aria-label="Semana siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        {offset !== 0 && (
          <button type="button" onClick={() => setOffset(0)} className="text-xs font-medium text-muted-foreground hover:text-foreground">
            Hoy
          </button>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {cumplidas.length} de {total} cumplidas{total ? ` · ${pct}%` : ""}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-secondary">
        <div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Clock className="h-3.5 w-3.5" /> Pendientes ({pendientes.length})
          </p>
          {pendientes.length === 0 ? (
            <p className={cn("px-2 py-1.5 text-xs text-muted-foreground")}>Nada pendiente esta semana.</p>
          ) : (
            pendientes.map((e) => fila(e, false))
          )}
        </div>
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5" /> Cumplidas ({cumplidas.length})
          </p>
          {cumplidas.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">Ninguna cumplida todavia.</p>
          ) : (
            cumplidas.map((e) => fila(e, true))
          )}
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Semana por fecha compromiso. Cumplida = ya se entrego (subido/enviado), aunque luego pidan cambios. "Tarde" si se entrego despues del compromiso.
      </p>
    </div>
  );
}
