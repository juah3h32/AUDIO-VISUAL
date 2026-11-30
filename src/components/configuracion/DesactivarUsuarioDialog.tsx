import { useEffect, useMemo, useState } from "react";
import { Loader2, UserX } from "lucide-react";
import { useDesactivarUsuario, usePendientesUsuario, useUsuarios } from "@/hooks/useCatalogos";
import { ROLE_LABELS } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Usuario } from "@/types";

const ETIQUETAS: Record<string, string> = {
  entregables: "entregables sin aprobar",
  proyectos: "proyectos abiertos",
  guiones: "guiones sin aprobar",
  salidas: "salidas de grabacion de hoy en adelante",
  equipo: "equipos AV a su cargo",
  requisiciones: "requisiciones en tramite",
};

/** Roles que suelen recibir trabajo de produccion — salen primero en la lista de reasignacion. */
const ROLES_PRODUCCION = new Set(["lider_audiovisual", "colaborador_audiovisual"]);

/**
 * "Eliminar" colaborador = desactivar: ya no entra, se cierran sus sesiones y su trabajo ABIERTO
 * pasa a otra persona en una sola transaccion (api/db/usuarios.ts DELETE). Lo cerrado (aprobado,
 * entregado, salidas pasadas) se queda a su nombre como historial. Se puede reactivar.
 */
export function DesactivarUsuarioDialog({ usuario, onClose }: { usuario: Pick<Usuario, "id" | "nombre"> | null; onClose: () => void }) {
  const { data: usuarios = [] } = useUsuarios();
  const pendientes = usePendientesUsuario(usuario?.id ?? null);
  const desactivar = useDesactivarUsuario();
  const [reasignarA, setReasignarA] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReasignarA("");
    setError(null);
  }, [usuario?.id]);

  const candidatos = useMemo(
    () =>
      usuarios
        .filter((u) => u.activo && u.id !== usuario?.id)
        .sort((a, b) => {
          const pa = ROLES_PRODUCCION.has(a.rol) ? 0 : 1;
          const pb = ROLES_PRODUCCION.has(b.rol) ? 0 : 1;
          return pa - pb || a.nombre.localeCompare(b.nombre, "es");
        }),
    [usuarios, usuario?.id]
  );

  if (!usuario) return null;

  const total = pendientes.data?.total ?? 0;
  const requiereReasignar = total > 0;
  const listo = !pendientes.isLoading && !pendientes.isError && (!requiereReasignar || Boolean(reasignarA));

  const confirmar = async () => {
    setError(null);
    try {
      await desactivar.mutateAsync({ id: usuario.id, reasignarA: requiereReasignar ? reasignarA : undefined });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo desactivar.");
      // Pudo cambiar el trabajo abierto mientras el dialogo estaba abierto (409): recontar.
      pendientes.refetch();
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !desactivar.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Desactivar a {usuario.nombre}?</DialogTitle>
          <DialogDescription>
            Pierde el acceso de inmediato y se cierran sus sesiones abiertas. Su historial (entregables
            aprobados, comentarios, metricas) se conserva. Puedes reactivarlo despues.
          </DialogDescription>
        </DialogHeader>

        {pendientes.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Revisando su trabajo abierto...
          </p>
        ) : pendientes.isError ? (
          <p className="text-sm text-destructive">No se pudo revisar su trabajo abierto. Cierra e intenta de nuevo.</p>
        ) : requiereReasignar ? (
          <div className="space-y-3">
            <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
              <p className="font-medium text-text-primary">Tiene trabajo abierto:</p>
              <ul className="mt-1 list-inside list-disc text-muted-foreground">
                {Object.entries(ETIQUETAS).map(([clave, etiqueta]) => {
                  const n = (pendientes.data as Record<string, number> | undefined)?.[clave] ?? 0;
                  return n > 0 ? (
                    <li key={clave}>
                      {n} {etiqueta}
                    </li>
                  ) : null;
                })}
              </ul>
            </div>
            <div className="space-y-1.5">
              <Label>Pasar todo a</Label>
              <Select value={reasignarA} onValueChange={setReasignarA}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona a quien" />
                </SelectTrigger>
                <SelectContent>
                  {candidatos.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.nombre} · {ROLE_LABELS[u.rol]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No tiene trabajo abierto. Nada que reasignar.</p>
        )}

        {error && <p className="rounded-md bg-red-50 p-2 text-xs text-destructive dark:bg-red-400/15">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={desactivar.isPending}>
            Cancelar
          </Button>
          <Button type="button" variant="destructive" onClick={confirmar} disabled={!listo || desactivar.isPending}>
            {desactivar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserX className="h-4 w-4" />}
            {requiereReasignar ? "Reasignar y desactivar" : "Desactivar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
