import { AlertCircle, Ban, CheckCircle2, Upload, X } from "lucide-react";
import { useUploadQueue } from "@/context/UploadQueueContext";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

/** Tarjetas flotantes de subidas en curso — montado una vez en la raiz de la app (ver main.tsx),
 * asi que se ven sin importar que dialogo este abierto o cerrado en ese momento. */
export function UploadQueuePanel() {
  const { tareas, quitarTarea, cancelarTarea } = useUploadQueue();

  if (tareas.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex w-72 flex-col gap-2">
      {tareas.map((t) => (
        <div
          key={t.id}
          className="space-y-1.5 rounded-lg border border-border bg-card p-3 shadow-card"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {t.estado === "lista" ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-green-600 dark:text-green-400" />
              ) : t.estado === "error" ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
              ) : t.estado === "cancelada" ? (
                <Ban className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <Upload className="h-3.5 w-3.5 shrink-0 animate-pulse text-accent" />
              )}
              <span className="truncate text-xs font-medium">{t.nombre}</span>
            </div>
            {t.estado === "subiendo" ? (
              <button
                type="button"
                onClick={() => cancelarTarea(t.id)}
                className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-400/10"
                title="Cancelar toda la subida (lo que ya terminó de subir se queda)"
              >
                {t.total && t.total > 1 ? "Cancelar todo" : "Cancelar"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => quitarTarea(t.id)}
                className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-text-primary"
                aria-label="Cerrar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {t.estado === "error" ? (
            <p className="text-[11px] text-destructive">{t.error}</p>
          ) : t.estado === "cancelada" ? (
            <p className="text-[11px] text-muted-foreground">
              Cancelada{t.total && t.total > 1 ? `: subieron ${t.hechos ?? 0} de ${t.total}` : ` (${t.progreso}%)`}. Lo que alcanzó a
              terminar se quedó.
            </p>
          ) : (
            <div className="space-y-1">
              {t.total && t.total > 1 ? (
                <div className="flex items-baseline justify-between text-[11px]">
                  <span className="font-semibold tabular-nums text-text-primary">
                    {t.hechos ?? 0} de {t.total}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{t.estado === "lista" ? "Listo" : `${t.progreso}%`}</span>
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                <Progress value={t.progreso} className={cn("h-2", t.estado === "lista" && "opacity-60")} />
                {!(t.total && t.total > 1) && (
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {t.estado === "lista" ? "Listo" : `${t.progreso}%`}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
