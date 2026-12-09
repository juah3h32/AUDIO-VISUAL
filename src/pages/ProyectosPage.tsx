import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useProyectos, useActualizarProyecto, useEliminarProyecto } from "@/hooks/useProyectos";
import { useEntregables, useUsuarios } from "@/hooks/useCatalogos";
import { useGuiones } from "@/hooks/useGuiones";
import { useMarcas } from "@/hooks/useMarcas";
import { useAuth } from "@/context/AuthContext";
import { puedeCrearProyectos } from "@/lib/roles";
import { ETAPAS_ORDEN, ETAPA_PROYECTO_LABELS, PRIORIDAD_BADGE, PRIORIDAD_LABELS } from "@/lib/labels";
import { cn, formatFecha } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/layout/PageHeader";
import { DemoBadge } from "@/components/DemoBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { NuevoProyectoDialog } from "@/components/proyectos/NuevoProyectoDialog";
import { SelectorRevisores } from "@/components/proyectos/SelectorRevisores";
import type { Proyecto } from "@/types";

function iniciales(nombre: string) {
  return nombre.split(" ").slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

/** Valor del Select cuando el proyecto no tiene marca asignada. */
const SIN_MARCA = "sin-marca";

export function ProyectosPage() {
  const { usuario } = useAuth();
  const { data: proyectos = [], isLoading, isError, refetch } = useProyectos();
  const { data: usuarios = [] } = useUsuarios();
  const { data: entregables = [] } = useEntregables();
  const { data: guiones = [] } = useGuiones();
  const { data: marcas = [] } = useMarcas();
  const [seleccionado, setSeleccionado] = useState<Proyecto | null>(null);
  const [aEliminar, setAEliminar] = useState<Proyecto | null>(null);
  // Eliminar proyecto = SOLO el proyecto. Antes habia una casilla para borrar tambien sus
  // entregables (material de Drive incluido) — quitada: el material nunca se borra desde aqui.
  const eliminar = useEliminarProyecto();
  const actualizarProyecto = useActualizarProyecto();

  const nombreDe = (id: string) => usuarios.find((u) => u.id === id)?.nombre ?? "Usuario eliminado";

  const confirmarEliminar = () => {
    if (!aEliminar) return;
    eliminar.mutate(aEliminar.id);
    setAEliminar(null);
    setSeleccionado(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Proyectos" description="Unidades de trabajo nacidas de requisiciones aprobadas.">
        <DemoBadge />
        {puedeCrearProyectos(usuario) && <NuevoProyectoDialog />}
      </PageHeader>

      {isLoading ? (
        <LoadingState label="Cargando proyectos…" />
      ) : isError ? (
        <ErrorState label="No se pudieron cargar los proyectos." onRetry={() => refetch()} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {proyectos.map((p) => (
            <Card key={p.id} className="cursor-pointer hover:shadow-md" onClick={() => setSeleccionado(p)}>
              <CardHeader className="flex-row items-start justify-between gap-2 p-3 pb-1.5">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold text-muted-foreground">{p.folio}</p>
                  <CardTitle className="mt-0.5 truncate text-sm">{p.nombre}</CardTitle>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Badge variant={PRIORIDAD_BADGE[p.prioridad]} className="text-[10px]">
                    {PRIORIDAD_LABELS[p.prioridad]}
                  </Badge>
                  {puedeCrearProyectos(usuario) && (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setAEliminar(p);
                      }}
                      disabled={eliminar.isPending}
                      title="Eliminar proyecto (el material se conserva)"
                      className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-400/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-2 p-3 pt-1.5 text-xs">
                <p className="truncate text-muted-foreground">{p.departamentoSolicitante}</p>
                {/* Un proyecto "recurrente" (sin fechaCompromiso — ver NuevoProyectoDialog, ej.
                    "Video redes sociales" que se reusa cada semana) no tiene un final definido:
                    una barra de avance ahi no significa nada ("0%" de que si nunca termina). */}
                {p.fechaCompromiso ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="truncate">{ETAPA_PROYECTO_LABELS[p.etapaActual]}</span>
                      <span className="shrink-0 font-medium">{p.porcentajeAvance}%</span>
                    </div>
                    <Progress value={p.porcentajeAvance} />
                  </div>
                ) : (
                  <Badge variant="accent" className="text-[10px]">
                    Recurrente — sin fecha fija
                  </Badge>
                )}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex -space-x-2">
                    {p.colaboradoresIds.slice(0, 4).map((id) => (
                      <Avatar key={id} className="h-6 w-6 border-2 border-card">
                        <AvatarFallback className="text-[9px]">{iniciales(nombreDe(id))}</AvatarFallback>
                      </Avatar>
                    ))}
                  </div>
                  {puedeCrearProyectos(usuario) && (p.revisoresIds?.length ?? 0) === 0 && (
                    <Badge variant="warning" className="text-[10px]">Sin revisor</Badge>
                  )}
                  {p.fechaCompromiso && (
                    <span className="truncate text-[10px] text-muted-foreground">{formatFecha(p.fechaCompromiso)}</span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {proyectos.length === 0 && (
            <p className="col-span-full py-8 text-center text-sm text-muted-foreground">
              Aún no hay proyectos. Se crean a partir de una requisición aprobada.
            </p>
          )}
        </div>
      )}

      <Dialog open={!!seleccionado} onOpenChange={(v) => !v && setSeleccionado(null)}>
        <DialogContent className="max-w-xl">
          {seleccionado && (
            <>
              <DialogHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground">{seleccionado.folio}</p>
                    <DialogTitle>{seleccionado.nombre}</DialogTitle>
                  </div>
                  {puedeCrearProyectos(usuario) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="self-start text-destructive hover:bg-red-50 dark:hover:bg-red-400/10"
                      onClick={() => setAEliminar(seleccionado)}
                      disabled={eliminar.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar
                    </Button>
                  )}
                </div>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Responsable principal</p>
                    <p className="font-medium">
                      {seleccionado.responsablePrincipalId ? nombreDe(seleccionado.responsablePrincipalId) : "Sin asignar"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Departamento</p>
                    <p className="font-medium">{seleccionado.departamentoSolicitante}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Fecha de inicio</p>
                    <p className="font-medium">{formatFecha(seleccionado.fechaInicio)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Fecha compromiso</p>
                    <p className="font-medium">{formatFecha(seleccionado.fechaCompromiso)}</p>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs text-muted-foreground">Marca</p>
                  {puedeCrearProyectos(usuario) ? (
                    <Select
                      value={seleccionado.marcaId ?? SIN_MARCA}
                      onValueChange={(value) => {
                        const marcaId = value === SIN_MARCA ? null : value;
                        actualizarProyecto.mutate({ id: seleccionado.id, cambios: { marcaId } });
                        setSeleccionado({ ...seleccionado, marcaId });
                      }}
                    >
                      <SelectTrigger className="h-9 w-full sm:w-64">
                        <SelectValue placeholder="Selecciona marca" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={SIN_MARCA}>Sin marca asignada</SelectItem>
                        {marcas.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.nombre}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="font-medium">
                      {seleccionado.marcaId ? marcas.find((m) => m.id === seleccionado.marcaId)?.nombre ?? "Marca eliminada" : "Sin marca asignada"}
                    </p>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-xs text-muted-foreground">
                    Etapas
                    {usuario?.rol === "superadmin" && " · toca una etapa para corregirla"}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ETAPAS_ORDEN.map((etapa, i) => {
                      const idxActual = ETAPAS_ORDEN.indexOf(seleccionado.etapaActual);
                      const completada = i < idxActual;
                      const actual = etapa === seleccionado.etapaActual;
                      const clases =
                        "rounded-full px-2.5 py-1 text-[11px] font-medium " +
                        (actual
                          ? "bg-accent text-accent-foreground"
                          : completada
                          ? "bg-green-100 text-green-800 dark:bg-green-400/15 dark:text-green-300"
                          : "bg-bg-secondary text-muted-foreground");
                      if (usuario?.rol !== "superadmin") {
                        return (
                          <span key={etapa} className={clases}>
                            {ETAPA_PROYECTO_LABELS[etapa]}
                          </span>
                        );
                      }
                      return (
                        <button
                          key={etapa}
                          type="button"
                          onClick={() => {
                            const porcentajeAvance = Math.round(((i + 1) / ETAPAS_ORDEN.length) * 100);
                            actualizarProyecto.mutate({
                              id: seleccionado.id,
                              cambios: { etapaActual: etapa, porcentajeAvance },
                            });
                            setSeleccionado({ ...seleccionado, etapaActual: etapa, porcentajeAvance });
                          }}
                          className={cn(clases, "cursor-pointer hover:ring-2 hover:ring-accent/40")}
                        >
                          {ETAPA_PROYECTO_LABELS[etapa]}
                        </button>
                      );
                    })}
                  </div>
                  {usuario?.rol === "superadmin" && (
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      El porcentaje de avance se ajusta solo segun la etapa que elijas — no hace falta ponerlo a
                      mano. Util para videos historicos ya entregados: toca directo "Entregado"/"Cerrado".
                    </p>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-xs text-muted-foreground">Revisores (responsables de correcciones)</p>
                  {puedeCrearProyectos(usuario) ? (
                    <>
                      <SelectorRevisores
                        value={seleccionado.revisoresIds ?? []}
                        disabled={actualizarProyecto.isPending}
                        onChange={(revisoresIds) => {
                          actualizarProyecto.mutate({ id: seleccionado.id, cambios: { revisoresIds } });
                          setSeleccionado({ ...seleccionado, revisoresIds });
                        }}
                      />
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        Solo los marcados ven este proyecto, sus entregables y guiones. Sin marcar = ninguna community lo ve.
                      </p>
                    </>
                  ) : (
                    <p className="text-sm font-medium">
                      {(seleccionado.revisoresIds ?? []).map(nombreDe).join(", ") || "Sin revisores"}
                    </p>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-xs text-muted-foreground">Colaboradores asignados</p>
                  <div className="flex flex-wrap gap-2">
                    {seleccionado.colaboradoresIds.map((id) => (
                      <span key={id} className="flex items-center gap-1.5 rounded-full bg-bg-secondary px-2.5 py-1 text-xs">
                        <Avatar className="h-5 w-5">
                          <AvatarFallback className="text-[9px]">{iniciales(nombreDe(id))}</AvatarFallback>
                        </Avatar>
                        {nombreDe(id)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(aEliminar)}
        onOpenChange={(v) => {
          if (!v) setAEliminar(null);
        }}
        title={`¿Eliminar el proyecto "${aEliminar?.nombre}"?`}
        description={
          aEliminar && (
            <>
              {(() => {
                const entregablesLigados = entregables.filter((e) => e.proyectoId === aEliminar.id);
                const guionesLigados = guiones.filter((g) => g.proyectoId === aEliminar.id).length;
                if (entregablesLigados.length === 0 && guionesLigados === 0) return null;
                return (
                  <p className="rounded-md border border-border bg-bg-secondary/40 p-2 text-sm">
                    Se borra solo el proyecto. Sus {entregablesLigados.length} entregable(s) y {guionesLigados} guion(es)
                    se conservan con todo su material (videos, fotos, observaciones, archivos en Drive) y quedan
                    como "Sin proyecto".
                  </p>
                );
              })()}
              <p className="mt-2">El proyecto no se puede recuperar.</p>
            </>
          )
        }
        confirmLabel="Eliminar"
        destructive
        onConfirm={confirmarEliminar}
      />
    </div>
  );
}
