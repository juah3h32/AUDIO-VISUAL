import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Star } from "lucide-react";
import { useProyectos } from "@/hooks/useProyectos";
import { useEntregables, useUsuarios } from "@/hooks/useCatalogos";
import { useColaboradoresDelEquipo } from "@/hooks/useColaboradoresDelEquipo";
import { useGuiones } from "@/hooks/useGuiones";
import { especialidadesPara } from "@/lib/especialidades";
import { cargaDeTrabajo, entregablesPorResponsable } from "@/lib/rendimiento";
import { useCrearEntregable } from "@/hooks/useEntregables";
import { CATEGORIA_CONTENIDO_LABELS, esCategoriaFotografia, PRIORIDAD_LABELS } from "@/lib/labels";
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
import type { CategoriaContenido, Prioridad } from "@/types";
import { obtenerInfoBiblioteca, productosDe } from "@/services/bibliotecaService";

/** Sentinel del Select — Radix no acepta value="" en un SelectItem. Se convierte a
 * `undefined` (sin proyecto/requisicion) justo antes de crear el entregable. */
const SIN_PROYECTO = "sin-proyecto";
const SIN_GUION = "sin-guion";

const schema = z
  .object({
    // El nombre se valida a mano en `onSubmit` (ver mas abajo).
    proyectoId: z.string().min(1, "Elige un proyecto o “Sin proyecto”"),
    responsableId: z.string().min(1, "Elige a quién se asigna"),
    tipo: z.custom<CategoriaContenido>((v) => typeof v === "string" && v.length > 0, "Elige el tipo de trabajo"),
    fechaCompromiso: z.string().min(1, "Elige la fecha de entrega"),
    prioridad: z.custom<Prioridad>((v) => typeof v === "string" && v.length > 0, "Elige la prioridad"),
    guionId: z.string().optional(),
    urlPaginaWeb: z.string().optional(),
  })
  // Solo "Cambios en pagina web" pide el link — las demas categorias ni muestran el campo.
  .superRefine((values, ctx) => {
    if (values.tipo === "pagina_web" && !values.urlPaginaWeb?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["urlPaginaWeb"], message: "Pega el link de la página" });
    }
  });

type FormValues = z.infer<typeof schema>;

export function NuevoEntregableDialog() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [errorNombre, setErrorNombre] = useState<string | null>(null);
  const [revisoresIds, setRevisoresIds] = useState<string[]>([]);
  // Fotografia de producto: las fotos van directo a Biblioteca/Catálogo/<division>/<producto>.
  const [catDivision, setCatDivision] = useState("");
  const [catProducto, setCatProducto] = useState("");
  const { data: proyectos = [] } = useProyectos();
  const { data: usuarios = [] } = useUsuarios();
  const crear = useCrearEntregable();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { proyectoId: SIN_PROYECTO, guionId: SIN_GUION, prioridad: "media" },
  });

  const { data: equipo = [] } = useColaboradoresDelEquipo();
  const { data: entregables = [] } = useEntregables();
  const { data: guiones = [] } = useGuiones();
  const tipo = useWatch({ control, name: "tipo" });
  const proyectoId = useWatch({ control, name: "proyectoId" });

  // Solo tiene sentido en video (fotografia/diseño no llevan dialogo) — mismo criterio que
  // RevisarEntregableDialog.tsx. Un guion aprobado "suelto" (sin proyecto) solo aplica cuando
  // tampoco se eligio proyecto aqui.
  const puedeVincularGuion =
    Boolean(tipo) && tipo !== "diseno_grafico" && tipo !== "pagina_web" && !esCategoriaFotografia(tipo);
  const proyectoParaGuion = proyectoId && proyectoId !== SIN_PROYECTO ? proyectoId : undefined;
  const guionesAprobados = useMemo(
    () => guiones.filter((g) => g.estado === "aprobado" && g.proyectoId === proyectoParaGuion),
    [guiones, proyectoParaGuion]
  );

  // Primero quien tiene la especialidad para este tipo de trabajo; entre iguales, el menos cargado.
  const colaboradores = useMemo(() => {
    const porResponsable = entregablesPorResponsable(entregables);
    return usuarios
      .filter((u) => u.activo && (u.rol === "colaborador_audiovisual" || u.rol === "lider_audiovisual"))
      .map((u) => {
        const perfil = equipo.find((c) => c.id === u.id);
        return {
          ...u,
          fuertes: especialidadesPara(tipo, perfil?.especialidades ?? u.especialidades),
          carga: cargaDeTrabajo(porResponsable.get(u.id) ?? []).activas,
        };
      })
      .sort((a, b) => Number(b.fuertes.length > 0) - Number(a.fuertes.length > 0) || a.carga - b.carga);
  }, [usuarios, equipo, entregables, tipo]);

  const esProducto = tipo === "fotografia_producto";
  const infoBiblioteca = useQuery({
    queryKey: ["biblioteca", "info"],
    queryFn: obtenerInfoBiblioteca,
    enabled: open && esProducto,
    staleTime: 10 * 60 * 1000,
  });
  const productosCat = useQuery({
    queryKey: ["biblioteca", "productos", catDivision],
    queryFn: () => productosDe(catDivision),
    enabled: open && esProducto && Boolean(catDivision),
    staleTime: 5 * 60 * 1000,
  });

  const onSubmit = async (values: FormValues) => {
    setError(null);
    setErrorNombre(null);

    if (nombre.trim().length < 3) {
      setErrorNombre("Escribe al menos 3 caracteres");
      return;
    }

    const compartido = {
      ...(values.proyectoId !== SIN_PROYECTO ? { proyectoId: values.proyectoId } : {}),
      responsableId: values.responsableId,
      tipo: values.tipo,
      fechaCompromiso: values.fechaCompromiso,
      prioridad: values.prioridad,
      ...(values.guionId && values.guionId !== SIN_GUION ? { guionId: values.guionId } : {}),
      ...(values.tipo === "pagina_web" && values.urlPaginaWeb ? { urlPaginaWeb: values.urlPaginaWeb.trim() } : {}),
      ...(revisoresIds.length > 0 ? { revisoresIds } : {}),
      ...(values.tipo === "fotografia_producto" && catDivision
        ? { destinoCatalogo: { division: catDivision, ...(catProducto.trim() ? { producto: catProducto.trim() } : {}) } }
        : {}),
    };

    try {
      await crear.mutateAsync({ nombre: nombre.trim(), ...compartido });
      reset({ proyectoId: SIN_PROYECTO, guionId: SIN_GUION, prioridad: "media" });
      setNombre("");
      setRevisoresIds([]);
      setCatDivision("");
      setCatProducto("");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "error desconocido");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" /> Nuevo entregable
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo entregable</DialogTitle>
          <DialogDescription>Asigna el trabajo a un colaborador del equipo. Los campos con * son obligatorios.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Lo primero: que tipo de trabajo es (de eso depende el responsable sugerido). */}
          <div className="space-y-1.5">
            <Label>Tipo de trabajo *</Label>
            <Controller
              control={control}
              name="tipo"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona el tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORIA_CONTENIDO_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.tipo && <p className="text-xs text-destructive">{errors.tipo.message}</p>}
          </div>

          {esProducto && (
            <div className="space-y-2 rounded-md border border-border bg-bg-secondary/40 p-3">
              <Label>Guardar fotos en Catálogo (opcional)</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                <Select value={catDivision || "ninguna"} onValueChange={(v) => setCatDivision(v === "ninguna" ? "" : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="División" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguna">No, carpeta del proyecto</SelectItem>
                    {(infoBiblioteca.data?.divisiones ?? []).map((d) => (
                      <SelectItem key={d.carpetaId} value={d.carpetaId}>
                        {d.numero ? `${d.numero} · ${d.nombre}` : d.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={catProducto}
                  onChange={(e) => setCatProducto(e.target.value)}
                  placeholder="Producto (ej. ARPILLA 50X80)"
                  maxLength={60}
                  disabled={!catDivision}
                />
              </div>
              {catDivision && (productosCat.data?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {productosCat.data!.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCatProducto(p)}
                      className={
                        "rounded-full border px-2.5 py-0.5 text-xs transition-colors " +
                        (catProducto.trim().toUpperCase() === p
                          ? "border-accent bg-accent/15 font-medium text-text-primary"
                          : "border-border text-muted-foreground hover:bg-bg-secondary hover:text-text-primary")
                      }
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">
                {catDivision
                  ? `Las fotos se guardan en Catálogo / ${
                      infoBiblioteca.data?.divisiones.find((d) => d.carpetaId === catDivision)?.nombre ?? "división"
                    }${catProducto.trim() ? ` / ${catProducto.trim().toUpperCase()}` : ""}.`
                  : infoBiblioteca.isError
                    ? "No se pudieron cargar las divisiones de la Biblioteca."
                    : "Sin elegir: las fotos van a la carpeta del proyecto, como siempre."}
              </p>
            </div>
          )}


          <div className="space-y-1.5">
            <Label htmlFor="nombre">Nombre del entregable *</Label>
            <Input
              id="nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Video institucional planta - corte 1"
            />
            {errorNombre && <p className="text-xs text-destructive">{errorNombre}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>Proyecto (opcional)</Label>
            <Controller
              control={control}
              name="proyectoId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona proyecto" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SIN_PROYECTO}>Sin proyecto (trabajo directo)</SelectItem>
                    {proyectos.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.proyectoId && <p className="text-xs text-destructive">{errors.proyectoId.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>Revisores (responsables de correcciones)</Label>
            <SelectorRevisores value={revisoresIds} onChange={setRevisoresIds} />
            <p className="text-xs text-muted-foreground">
              {proyectoId && proyectoId !== SIN_PROYECTO
                ? `Revisan los del proyecto${(() => {
                    const ids = proyectos.find((p) => p.id === proyectoId)?.revisoresIds ?? [];
                    const nombres = ids.map((id) => usuarios.find((u) => u.id === id)?.nombre).filter(Boolean);
                    return nombres.length ? ` (${nombres.join(", ")})` : " (ninguno)";
                  })()}. Marca aqui solo si quieres sumar a alguien mas.`
                : "Sin proyecto: marca quien lo revisa. Sin marcar = ninguna community lo ve."}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <Label>Responsable *</Label>
              <Controller
                control={control}
                name="responsableId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Asignar a" />
                    </SelectTrigger>
                    <SelectContent>
                      {colaboradores.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {/* `min-w-0` + `truncate` en cada parte — nombre + carga + especialidades
                              en una sola linea desbordaba el popover en pantallas de 360-375px. */}
                          <span className="flex min-w-0 max-w-[min(70vw,22rem)] items-center gap-1.5">
                            {c.fuertes.length > 0 && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />}
                            <span className="truncate">{c.nombre}</span>
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                              · {c.carga} {c.carga === 1 ? "tarea" : "tareas"}
                              {c.fuertes.length > 0 && ` · ${c.fuertes.join(", ")}`}
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.responsableId && <p className="text-xs text-destructive">{errors.responsableId.message}</p>}
              {!tipo && <p className="text-[11px] text-muted-foreground">Elige primero el tipo de trabajo: marcamos con ★ a quien tiene esa especialidad.</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Fecha compromiso *</Label>
              <Controller
                control={control}
                name="fechaCompromiso"
                render={({ field }) => <DatePicker value={field.value} onChange={field.onChange} />}
              />
              {errors.fechaCompromiso && <p className="text-xs text-destructive">{errors.fechaCompromiso.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Prioridad *</Label>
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

          {tipo === "pagina_web" && (
            <div className="space-y-1.5">
              <Label htmlFor="urlPaginaWeb">Link de la página *</Label>
              <Input id="urlPaginaWeb" {...register("urlPaginaWeb")} placeholder="https://grupo-ortiz.com/..." />
              {errors.urlPaginaWeb && <p className="text-xs text-destructive">{errors.urlPaginaWeb.message}</p>}
            </div>
          )}

          {puedeVincularGuion && guionesAprobados.length > 0 && (
            <div className="space-y-1.5">
              <Label>Guion ya aprobado (opcional)</Label>
              <Controller
                control={control}
                name="guionId"
                render={({ field }) => (
                  <Select value={field.value ?? SIN_GUION} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Sin guion" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SIN_GUION}>Sin guion</SelectItem>
                      {guionesAprobados.map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {g.titulo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-[11px] text-muted-foreground">
                Si ya tienes el guion listo, anexalo aqui para que quien lo revise lo vea y genere la voz.
              </p>
            </div>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={crear.isPending}>
              {crear.isPending ? "Creando..." : "Crear y asignar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
