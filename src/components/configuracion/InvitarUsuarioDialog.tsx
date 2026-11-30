import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { UserPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useInvitarUsuario } from "@/hooks/useCatalogos";
import { ROLE_LABELS } from "@/lib/roles";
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
import { CodigoActivacionDialog, type DatosCodigo } from "@/components/configuracion/CodigoActivacionDialog";
import type { Role } from "@/types";

const schema = z.object({
  nombre: z.string().min(2, "Requerido"),
  correo: z.string().email("Correo invalido"),
  rol: z.custom<Role>((v) => typeof v === "string" && v.length > 0, "Requerido"),
  gestorRequisiciones: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

export function InvitarUsuarioDialog() {
  const [open, setOpen] = useState(false);
  const [codigo, setCodigo] = useState<DatosCodigo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { usuario } = useAuth();
  const invitar = useInvitarUsuario();
  // Mismo candado que el servidor: solo superadmin otorga superadmin / lider.
  const rolesDisponibles = Object.entries(ROLE_LABELS).filter(
    ([value]) => usuario?.rol === "superadmin" || (value !== "superadmin" && value !== "lider_audiovisual")
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { rol: "solicitante", gestorRequisiciones: false },
  });

  const rolSeleccionado = watch("rol");

  const onSubmit = async (values: FormValues) => {
    if (!usuario) return;
    setError(null);
    const correo = values.correo.toLowerCase();
    try {
      const respuesta = await invitar.mutateAsync({
        nombre: values.nombre,
        correo,
        rol: values.rol,
        ...(values.gestorRequisiciones
          ? {
              gestorRequisiciones: {
                activo: true,
                crearEnNombreDeTerceros: true,
                editarDespuesDeEnviar: true,
                adjuntarArchivos: true,
                verRequisicionesDeOtros: true,
                verInfoSolicitante: true,
                verInfoProyectoVinculado: true,
                verFechasYEstadosProduccion: true,
                notificacionesCorreo: true,
                notificacionesSistema: true,
              },
            }
          : {}),
      });
      setCodigo({ nombre: values.nombre, correo, ...respuesta });
      reset();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo invitar.");
    }
  };

  return (
    <>
      <CodigoActivacionDialog datos={codigo} onClose={() => setCodigo(null)} />
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setError(null);
        }}
      >
        <DialogTrigger asChild>
          <Button>
            <UserPlus className="h-4 w-4" /> Invitar usuario
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invitar usuario</DialogTitle>
            <DialogDescription>
              Al invitar veras un codigo de activacion. La persona entra a login con este correo + ese
              codigo y crea su contraseña. Invitar de nuevo el mismo correo genera un codigo nuevo.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nombre">Nombre</Label>
              <Input id="nombre" {...register("nombre")} placeholder="Nombre completo" />
              {errors.nombre && <p className="text-xs text-destructive">{errors.nombre.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="correo">Correo</Label>
              <Input id="correo" type="email" {...register("correo")} placeholder="nombre@correo.com" />
              {errors.correo && <p className="text-xs text-destructive">{errors.correo.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Rol</Label>
              <Controller
                control={control}
                name="rol"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona" />
                    </SelectTrigger>
                    <SelectContent>
                      {rolesDisponibles.map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            {rolSeleccionado === "community" ? (
              <p className="text-xs text-muted-foreground">
                El rol Community ya incluye enviar requisiciones, ver todos los guiones/videos y aprobarlos.
              </p>
            ) : (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" {...register("gestorRequisiciones")} className="mt-0.5 h-4 w-4 shrink-0 rounded border-border" />
                Permiso especial: Gestor de requisiciones (dar el mismo poder de Community a otro rol)
              </label>
            )}

            {error && <p className="rounded-md bg-red-50 p-2 text-xs text-destructive dark:bg-red-400/15">{error}</p>}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={invitar.isPending}>
                {invitar.isPending ? "Invitando..." : "Invitar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
