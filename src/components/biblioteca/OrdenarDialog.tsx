import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { moverOrden, planOrden, type PropuestaOrden } from "@/services/bibliotecaService";

const LOTE = 15;

/**
 * Ordena el material que ya estaba en una carpeta (division): el servidor propone destino para
 * cada archivo suelto (Videos/Fotos/Diseños/Documentos + RAW/Editado + tema + año/mes), aqui se
 * revisa, se desmarca lo que no convenza y se mueve en lotes. No borra nada.
 */
type ItemPlan = PropuestaOrden & { division: string; divisionNombre: string };

export function OrdenarDialog({
  divisionId,
  divisionNombre,
  desdeId,
  todas,
  open,
  onOpenChange,
}: {
  divisionId: string;
  /** Ordenar TODA la biblioteca: revisa cada division (de una en una) y mueve todo junto. */
  todas?: { carpetaId: string; nombre: string }[];
  /** Nombre a mostrar: la division o la subcarpeta que se ordena. */
  divisionNombre: string;
  /** Ordenar solo esta subcarpeta de la division (y lo de adentro). Sin esto, toda la division. */
  desdeId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const plan = useQuery({
    queryKey: ["biblioteca", "plan", todas ? "todas" : divisionId, desdeId ?? ""],
    queryFn: async (): Promise<{ items: ItemPlan[]; truncado: boolean; fallidas: string[] }> => {
      const objetivos = todas ?? [{ carpetaId: divisionId, nombre: divisionNombre }];
      const items: ItemPlan[] = [];
      const fallidas: string[] = [];
      let truncado = false;
      for (const d of objetivos) {
        try {
          const r = await planOrden(d.carpetaId, todas ? undefined : desdeId);
          truncado ||= r.truncado;
          items.push(...r.items.map((i) => ({ ...i, division: d.carpetaId, divisionNombre: d.nombre })));
        } catch (err) {
          if (!todas) throw err;
          fallidas.push(`${d.nombre}: ${err instanceof Error ? err.message : "error"}`);
        }
      }
      return { items, truncado, fallidas };
    },
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  });
  const [fuera, setFuera] = useState<Set<string>>(new Set());
  const [progreso, setProgreso] = useState<{ hechos: number; total: number; errores: string[] } | null>(null);

  useEffect(() => {
    if (open) {
      setFuera(new Set());
      setProgreso(null);
    }
  }, [open]);

  const items = plan.data?.items ?? [];
  const elegidos = items.filter((i) => !fuera.has(i.id));
  const resumen = useMemo(() => {
    const r = new Map<string, number>();
    for (const i of elegidos) {
      const clave = i.hacia.split(" / ").slice(0, 2).join(" / ");
      r.set(clave, (r.get(clave) ?? 0) + 1);
    }
    return [...r.entries()].sort((a, b) => b[1] - a[1]);
  }, [elegidos]);

  const moviendo = Boolean(progreso && progreso.hechos < progreso.total);

  const mover = async () => {
    // Agrupados por destino: cada carpeta nueva se crea dentro de un mismo lote (Drive tarda un
    // momento en mostrar en busquedas una carpeta recien creada; entre lotes podria duplicarla).
    const lista: ItemPlan[] = [...elegidos].sort(
      (a, b) => a.division.localeCompare(b.division) || a.hacia.localeCompare(b.hacia)
    );
    const errores: string[] = [];
    setProgreso({ hechos: 0, total: lista.length, errores });
    // Lotes de una sola division (moverOrden valida contra esa division).
    const lotes: ItemPlan[][] = [];
    for (const it of lista) {
      const ultimo = lotes[lotes.length - 1];
      if (ultimo && ultimo.length < LOTE && ultimo[0].division === it.division) ultimo.push(it);
      else lotes.push([it]);
    }
    let hechos = 0;
    for (const [n, lote] of lotes.entries()) {
      try {
        const { resultados } = await moverOrden(
          lote[0].division,
          lote.map(({ id, tipo, estado, tema, producto, anio, mes }) => ({ id, tipo, estado, tema, producto, anio, mes }))
        );
        for (const r of resultados) {
          if (!r.ok) errores.push(`${lote.find((x) => x.id === r.id)?.nombre ?? r.id}: ${r.error}`);
        }
      } catch (err) {
        errores.push(`Lote ${n + 1} (${lote[0].divisionNombre}): ${err instanceof Error ? err.message : "error"}`);
      }
      hechos += lote.length;
      setProgreso({ hechos, total: lista.length, errores: [...errores] });
    }
    qc.invalidateQueries({ queryKey: ["biblioteca"] });
  };

  const alternar = (id: string) =>
    setFuera((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Dialog open={open} onOpenChange={(v) => !moviendo && onOpenChange(v)}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{todas ? "Ordenar toda la biblioteca" : `Ordenar ${divisionNombre}`}</DialogTitle>
          <DialogDescription>
            Propuesta según extensión, nombre y carpeta actual. Desmarca lo que no quieras mover. No se borra nada; las
            carpetas viejas quedan vacías.
          </DialogDescription>
        </DialogHeader>

        {plan.isLoading ? (
          <LoadingState label={todas ? `Revisando ${todas.length} divisiones… puede tardar` : "Revisando archivos…"} />
        ) : plan.isError ? (
          <ErrorState
            label={plan.error instanceof Error ? plan.error.message : "No se pudo revisar la carpeta."}
            onRetry={() => plan.refetch()}
          />
        ) : progreso ? (
          <div className="space-y-2 text-sm">
            <p>
              {moviendo ? "Moviendo" : "Listo:"} {progreso.hechos}/{progreso.total}
              {!moviendo && progreso.errores.length === 0 && " sin errores."}
            </p>
            <div className="h-2 overflow-hidden rounded bg-bg-secondary">
              <div className="h-full bg-accent" style={{ width: `${(progreso.hechos / Math.max(progreso.total, 1)) * 100}%` }} />
            </div>
            {progreso.errores.length > 0 && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-xs text-destructive">
                {progreso.errores.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Todo ya está en su lugar (tipo / año / mes).</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {resumen.map(([k, n]) => (
                <span key={k} className="rounded-full border border-border px-2 py-0.5">
                  {k}: {n}
                </span>
              ))}
            </div>
            {plan.data && plan.data.fallidas.length > 0 && (
              <p className="text-xs text-destructive">No se pudieron revisar: {plan.data.fallidas.join(" · ")}</p>
            )}
            {plan.data?.truncado && (
              <p className="text-xs text-muted-foreground">Son muchos archivos: se muestran los primeros {items.length}. Al terminar, vuelve a ordenar.</p>
            )}
            <div className="flex gap-2 text-xs">
              <button type="button" className="underline" onClick={() => setFuera(new Set())}>
                Marcar todos
              </button>
              <button type="button" className="underline" onClick={() => setFuera(new Set(items.map((i) => i.id)))}>
                Desmarcar todos
              </button>
            </div>
            <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
              {items.map((i) => (
                <li key={i.id} className="flex items-start gap-2 rounded-md border border-border px-2 py-1.5 text-xs">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={!fuera.has(i.id)}
                    onChange={() => alternar(i.id)}
                    aria-label={`Mover ${i.nombre}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {todas && <span className="mr-1 text-muted-foreground">[{i.divisionNombre}]</span>}
                      {i.nombre}
                    </p>
                    <p className="flex flex-wrap items-center gap-1 text-muted-foreground">
                      <span className="truncate">{i.desde}</span>
                      <ArrowRight className="h-3 w-3 shrink-0" />
                      <span className="text-text-primary">{i.hacia}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={moviendo}>
            {progreso && !moviendo ? "Cerrar" : "Cancelar"}
          </Button>
          {!progreso && items.length > 0 && (
            <Button onClick={mover} disabled={elegidos.length === 0}>
              Mover {elegidos.length}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
