import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus } from "lucide-react";
import { useRequisiciones } from "@/hooks/useRequisiciones";
import { useCrearProyecto } from "@/hooks/useProyectos";
import { useUsuarios } from "@/hooks/useCatalogos";
import { useMarcas } from "@/hooks/useMarcas";
import { PRIORIDAD_LABELS } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { SelectorRevisores } from "@/components/proyectos/SelectorRevisores";
import type { Prioridad } from "@/types";

const SIN_REQUISICION = "ninguna";
const SIN_MARCA = "sin-marca";

const schema = z.object({
  nombre: z.string().min(3, "Minimo 3 caracteres"),
  requisicionId: z.string().min(1, "Requerido"),
  marcaId: z.string().optional(),
  responsablePrincipalId: z.string().optional(),
  prioridad: z.custom<Prioridad>((v) => typeof v === "string" && v.length > 0, "Requerido"),
  fechaInicio: z.string().optional(),
  fechaCompromiso: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

export function NuevoProyectoDialog() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revisoresIds, setRevisoresIds] = useState<string[]>([]);
  const { data: requisiciones = [] } = useRequisiciones();
  const { data: usuarios = [] } = useUsuarios();
  const { data: marcas = [] } = useMarcas();
  const crear = useCrearProyecto();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { requisicionId: SIN_REQUISICION } });

  const aprobadas = requisiciones.filter((r) => r.estado === "aprobada" || r.estado === "en_planeacion");
  const equipo = usuarios.filter(
    (u) => u.activo && (u.rol === "colaborador_audiovisual" || u.rol === "lider_audiovisual" || u.rol === "superadmin")
  );

  const onSubmit = async (values: FormValues) => {
    const requisicion = aprobadas.find((r) => r.id === values.requisicionId);
    setError(null);
    try {
      await crear.mutateAsync({
        nombre: values.nombre,
        requisicionesVinculadas: requisicion ? [requisicion.id] : [],
        ...(values.marcaId && values.marcaId !== SIN_MARCA ? { marcaId: values.marcaId } : {}),
        ...(values.responsablePrincipalId ? { responsablePrincipalId: values.responsablePrincipalId } : {}),
        colaboradoresIds: values.responsablePrincipalId ? [values.responsablePrincipalId] : [],
        departamentoSolicitante: requisicion?.departamentoSolicitante ?? "Marketing",
        prioridad: values.prioridad,
        ...(values.fechaInicio ? { fechaInicio: values.fechaInicio } : {}),
        ...(values.fechaCompromiso ? { fechaCompromiso: values.fechaCompromiso } : {}),
        revisoresIds,
      });
      reset();
      setRevisoresIds([]);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear el proyecto.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" /> Nuevo proyecto
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo proyecto</DialogTitle>
          <DialogDescription>
            Ligalo a una requisicion aprobada, o dejalo sin requisicion si es contenido recurrente.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nombre">Nombre del proyecto</Label>
            <Input id="nombre" {...register("nombre")} placeholder="Ej. Video institucional planta Toluca" />
            {errors.nombre && <p className="text-xs text-destructive">{errors.nombre.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>Requisicion de origen (opcional)</Label>
            <Controller
              control={control}
              name="requisicionId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SIN_REQUISICION}>Ninguna — proyecto recurrente</SelectItem>
                    {aprobadas.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.folio} — {r.titulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Para contenido que se repite cada semana (ej. videos de redes sociales), deja "proyecto recurrente"
              y reusa este mismo proyecto cada vez — no hace falta crear una requisicion nueva.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Marca (opcional)</Label>
            <Controller
              control={control}
              name="marcaId"
              render={({ field }) => (
                <Select value={field.value ?? SIN_MARCA} onValueChange={field.onChange}>
                  <SelectTrigger>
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
              )}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Responsable principal (opcional)</Label>
              <Controller
                control={control}
                name="responsablePrincipalId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Sin asignar de momento" />
                    </SelectTrigger>
                    <SelectContent>
                      {equipo.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Prioridad</Label>
              <Controller
                control={control}
                name="prioridad"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(PRIORIDAD_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.prioridad && <p className="text-xs text-destructive">{errors.prioridad.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Fecha inicio (opcional)</Label>
              <Controller
                control={control}
                name="fechaInicio"
                render={({ field }) => <DatePicker value={field.value} onChange={field.onChange} />}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Fecha compromiso (opcional)</Label>
              <Controller
                control={control}
                name="fechaCompromiso"
                render={({ field }) => <DatePicker value={field.value} onChange={field.onChange} />}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            Deja responsable y fechas en blanco para contenido recurrente sin dueño fijo ni plazo unico
            (ej. videos semanales de redes).
          </p>

          <div className="space-y-1.5">
            <Label>Revisores (responsables de correcciones)</Label>
            <SelectorRevisores value={revisoresIds} onChange={setRevisoresIds} />
            <p className="text-xs text-muted-foreground">
              Solo los marcados veran y revisaran el contenido de este proyecto.
            </p>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={crear.isPending}>
              {crear.isPending ? "Creando..." : "Crear proyecto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
