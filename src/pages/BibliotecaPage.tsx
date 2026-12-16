import { useEffect, useState } from "react";
import { BotonDescargar } from "@/components/BotonDescargar";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpDown,
  ChevronRight,
  ExternalLink,
  FolderTree,
  Wand2,
  File as FileIcon,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Palette,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SubirMaterialDialog } from "@/components/biblioteca/SubirMaterialDialog";
import { OrdenarDialog } from "@/components/biblioteca/OrdenarDialog";
import { formatoFecha, formatoTamano } from "@/components/biblioteca/formato";
import { cn } from "@/lib/utils";
import {
  borrarDeBiblioteca,
  buscarEnBiblioteca,
  crearEstructuraEn,
  esNativoGoogle,
  listarCarpeta,
  obtenerInfoBiblioteca,
  type InfoBiblioteca,
  type ItemBiblioteca,
  type RutaBiblioteca,
} from "@/services/bibliotecaService";

/**
 * Biblioteca de material por division. Todo vive en Drive (ver `api/biblioteca.ts`); aqui se
 * navega, se ve, se descarga y se sube sin salir de la app. La carpeta abierta va en la URL
 * (`?c=`) para que "atras" del navegador funcione y se pueda compartir el link.
 */
export function BibliotecaPage() {
  const [params, setParams] = useSearchParams();
  const carpetaId = params.get("c");
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [subirAbierto, setSubirAbierto] = useState(false);
  const [confirmarEstructura, setConfirmarEstructura] = useState(false);
  const [estructura, setEstructura] = useState<{ hechas: number; total: number; errores: string[] } | null>(null);
  /** Ruta de la carpeta abierta (la reporta VistaCarpeta): "Subir material" la usa para no
   * volver a preguntar division/tipo/estado/tema/mes si ya se esta dentro. */
  const [rutaActual, setRutaActual] = useState<RutaBiblioteca | null>(null);
  const qc = useQueryClient();

  useEffect(() => {
    const t = setTimeout(() => setBusqueda(texto.trim()), 400);
    return () => clearTimeout(t);
  }, [texto]);

  const info = useQuery({ queryKey: ["biblioteca", "info"], queryFn: obtenerInfoBiblioteca, staleTime: 10 * 60 * 1000 });

  const abrir = (id: string | null) => {
    setTexto("");
    setParams(id ? { c: id } : {});
  };

  /** Una llamada por carpeta (en serie): todo junto no cabe en el tiempo de una funcion. */
  const crearEstructuraEnTodas = async () => {
    if (!info.data) return;
    const divisiones = info.data.divisiones;
    const errores: string[] = [];
    setEstructura({ hechas: 0, total: divisiones.length, errores });
    for (let i = 0; i < divisiones.length; i++) {
      try {
        await crearEstructuraEn(divisiones[i].carpetaId);
      } catch (err) {
        errores.push(`${divisiones[i].nombre}: ${err instanceof Error ? err.message : "error"}`);
      }
      setEstructura({ hechas: i + 1, total: divisiones.length, errores: [...errores] });
    }
    qc.invalidateQueries({ queryKey: ["biblioteca"] });
  };

  // La ruta reportada puede ser de la carpeta anterior mientras carga la nueva: solo vale si su
  // ultimo tramo es la carpeta abierta.
  const [ordenarTodoAbierto, setOrdenarTodoAbierto] = useState(false);
  const rutaVigente = carpetaId && rutaActual?.[rutaActual.length - 1]?.id === carpetaId ? rutaActual : null;

  return (
    <div className="space-y-5">
      <PageHeader title="Biblioteca" description="Material por división: ver, descargar y subir. Todo queda ordenado en Drive.">
        {info.data && (
          <a href={info.data.raizUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ExternalLink className="h-3.5 w-3.5" /> Abrir en Drive
          </a>
        )}
        {info.data?.puedeBorrar && !carpetaId && (
          <Button size="sm" variant="outline" onClick={() => setOrdenarTodoAbierto(true)}>
            <Wand2 className="h-3.5 w-3.5" /> Ordenar toda la biblioteca
          </Button>
        )}
        {info.data?.puedeBorrar && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setConfirmarEstructura(true)}
            disabled={Boolean(estructura && estructura.hechas < estructura.total)}
          >
            <FolderTree className="h-3.5 w-3.5" />
            {estructura && estructura.hechas < estructura.total
              ? `Creando ${estructura.hechas}/${estructura.total}…`
              : "Crear estructura"}
          </Button>
        )}
        {info.data?.puedeSubir && (
          <Button size="sm" onClick={() => setSubirAbierto(true)}>
            <Upload className="h-3.5 w-3.5" /> Subir material
          </Button>
        )}
      </PageHeader>

      {estructura && estructura.hechas === estructura.total && (
        <div className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
          {estructura.errores.length === 0 ? (
            <span>Estructura lista en {estructura.total} carpetas.</span>
          ) : (
            <span className="text-destructive">
              Fallaron {estructura.errores.length}: {estructura.errores.join(" · ")}
            </span>
          )}{" "}
          <button type="button" className="underline text-muted-foreground" onClick={() => setEstructura(null)}>
            Cerrar
          </button>
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Buscar en toda la biblioteca (nombre de archivo)…"
          className="pl-9 pr-9"
        />
        {texto && (
          <button
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={() => setTexto("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {info.isLoading ? (
        <LoadingState label="Cargando biblioteca…" />
      ) : info.isError || !info.data ? (
        <ErrorState
          label={info.error instanceof Error ? info.error.message : "No se pudo cargar la biblioteca."}
          onRetry={() => info.refetch()}
        />
      ) : busqueda.length >= 2 ? (
        <Resultados info={info.data} texto={busqueda} onAbrirCarpeta={abrir} />
      ) : carpetaId ? (
        <VistaCarpeta info={info.data} carpetaId={carpetaId} onAbrirCarpeta={abrir} onRuta={setRutaActual} />
      ) : (
        <GridDivisiones info={info.data} onAbrir={abrir} />
      )}

      <ConfirmDialog
        open={confirmarEstructura}
        onOpenChange={setConfirmarEstructura}
        title="¿Crear la estructura en todas las carpetas?"
        description={
          <>
            En cada una de las {info.data?.divisiones.length ?? 0} carpetas se crean (solo las que falten): Videos y Fotos
            con RAW / Editado y dentro Maquinaria, Personal, Producto y Planta; además Diseños y Documentos. No se mueve ni
            borra nada.
          </>
        }
        confirmLabel="Crear"
        onConfirm={() => {
          setConfirmarEstructura(false);
          void crearEstructuraEnTodas();
        }}
      />

      {info.data?.puedeBorrar && (
        <OrdenarDialog
          divisionId=""
          divisionNombre="toda la biblioteca"
          todas={info.data.divisiones.map((d) => ({ carpetaId: d.carpetaId, nombre: d.nombre }))}
          open={ordenarTodoAbierto}
          onOpenChange={setOrdenarTodoAbierto}
        />
      )}

      {info.data && (
        <SubirMaterialDialog
          info={info.data}
          open={subirAbierto}
          onOpenChange={setSubirAbierto}
          rutaActual={rutaVigente}
        />
      )}
    </div>
  );
}

function GridDivisiones({ info, onAbrir }: { info: InfoBiblioteca; onAbrir: (id: string) => void }) {
  return (
    <div className="space-y-6">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {info.divisiones.map((d) => (
        <button
          key={d.clave}
          type="button"
          onClick={() => onAbrir(d.carpetaId)}
          className="group flex aspect-[4/3] flex-col justify-between rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-accent hover:bg-bg-secondary"
        >
          {d.numero ? (
            <span className="text-3xl font-bold leading-none text-accent/60 group-hover:text-accent">{d.numero}</span>
          ) : (
            <Folder className="h-7 w-7 text-accent/60 group-hover:text-accent" />
          )}
          <span>
            {d.numero && (
              <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">División {d.numero}</span>
            )}
            <span className="block text-base font-bold uppercase leading-tight text-text-primary">{d.nombre}</span>
          </span>
        </button>
      ))}
      {info.catalogoId && (
        <button
          type="button"
          onClick={() => onAbrir(info.catalogoId!)}
          className="group flex aspect-[4/3] flex-col justify-between rounded-lg border border-dashed border-border bg-card p-4 text-left transition-colors hover:border-accent hover:bg-bg-secondary"
        >
          <Folder className="h-7 w-7 text-accent/60 group-hover:text-accent" />
          <span>
            <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">Fotos de producto</span>
            <span className="block text-base font-bold uppercase leading-tight text-text-primary">Catálogo</span>
          </span>
        </button>
      )}
      {info.proyectosId && (
        <button
          type="button"
          onClick={() => onAbrir(info.proyectosId!)}
          className="group flex aspect-[4/3] flex-col justify-between rounded-lg border border-dashed border-border bg-card p-4 text-left transition-colors hover:border-accent hover:bg-bg-secondary"
        >
          <Folder className="h-7 w-7 text-accent/60 group-hover:text-accent" />
          <span>
            <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">Entregables</span>
            <span className="block text-base font-bold uppercase leading-tight text-text-primary">Proyectos AV</span>
          </span>
        </button>
      )}
    </div>
    </div>
  );
}


type OrdenVista = "nombre" | "recientes" | "antiguos" | "tamano";

const ORDEN_VISTA_LABELS: Record<OrdenVista, string> = {
  nombre: "Nombre (A-Z)",
  recientes: "Más nuevos primero",
  antiguos: "Más viejos primero",
  tamano: "Más pesados primero",
};

function ordenarArchivos(items: ItemBiblioteca[], orden: OrdenVista): ItemBiblioteca[] {
  const fecha = (i: ItemBiblioteca) => (i.modificado ? Date.parse(i.modificado) : 0);
  const copia = [...items];
  if (orden === "recientes") copia.sort((a, b) => fecha(b) - fecha(a));
  else if (orden === "antiguos") copia.sort((a, b) => fecha(a) - fecha(b));
  else if (orden === "tamano") copia.sort((a, b) => (b.tamano ?? 0) - (a.tamano ?? 0));
  else copia.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
  return copia;
}

function VistaCarpeta({
  info,
  carpetaId,
  onAbrirCarpeta,
  onRuta,
}: {
  info: InfoBiblioteca;
  carpetaId: string;
  onAbrirCarpeta: (id: string | null) => void;
  onRuta: (ruta: RutaBiblioteca | null) => void;
}) {
  const [ordenarAbierto, setOrdenarAbierto] = useState(false);
  const [ordenVista, setOrdenVista] = useState<OrdenVista>("nombre");
  const consulta = useInfiniteQuery({
    queryKey: ["biblioteca", "carpeta", carpetaId],
    queryFn: ({ pageParam }) => listarCarpeta(carpetaId, pageParam || undefined),
    initialPageParam: "",
    getNextPageParam: (ultima) => ultima.siguientePagina ?? undefined,
  });
  const rutaCargada = consulta.data?.pages[0]?.ruta ?? null;
  useEffect(() => {
    onRuta(rutaCargada);
  }, [rutaCargada, onRuta]);
  useEffect(() => () => onRuta(null), [onRuta]);

  if (consulta.isLoading) return <LoadingState />;
  if (consulta.isError || !consulta.data) {
    return (
      <ErrorState
        label={consulta.error instanceof Error ? consulta.error.message : "No se pudo abrir la carpeta."}
        onRetry={() => consulta.refetch()}
      />
    );
  }

  const ruta = consulta.data.pages[0].ruta;
  const items = consulta.data.pages.flatMap((p) => p.items);
  const carpetas = items.filter((i) => i.esCarpeta);
  const archivos = ordenarArchivos(
    items.filter((i) => !i.esCarpeta),
    ordenVista
  );
  // Ordenar: en la division o en CUALQUIER subcarpeta suya (antes solo en la division). Nunca en
  // "AV Control" (entregables con su propio orden): no es una division.
  const division = ruta[1] ? info.divisiones.find((d) => d.carpetaId === ruta[1].id) : undefined;
  const enSubcarpeta = carpetaId !== division?.carpetaId;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {archivos.length > 1 && (
          <Select value={ordenVista} onValueChange={(v) => setOrdenVista(v as OrdenVista)}>
            <SelectTrigger className="h-8 w-auto gap-2 text-xs" aria-label="Ordenar archivos por">
              <ArrowUpDown className="h-3.5 w-3.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ORDEN_VISTA_LABELS) as OrdenVista[]).map((o) => (
                <SelectItem key={o} value={o}>
                  {ORDEN_VISTA_LABELS[o]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {division && info.puedeBorrar && (
          <>
            <Button size="sm" variant="outline" onClick={() => setOrdenarAbierto(true)}>
              <Wand2 className="h-3.5 w-3.5" /> Ordenar esta carpeta
            </Button>
            <OrdenarDialog
              divisionId={division.carpetaId}
              divisionNombre={ruta[ruta.length - 1].nombre}
              desdeId={enSubcarpeta ? carpetaId : undefined}
              open={ordenarAbierto}
              onOpenChange={setOrdenarAbierto}
            />
          </>
        )}
      </div>
      <nav className="flex flex-wrap items-center gap-1 text-sm">
        {ruta.map((r, i) => {
          const ultimo = i === ruta.length - 1;
          return (
            <span key={r.id} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
              {ultimo ? (
                <span className="font-semibold text-text-primary">{r.nombre}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onAbrirCarpeta(i === 0 ? null : r.id)}
                  className="text-muted-foreground hover:text-text-primary hover:underline"
                >
                  {r.nombre}
                </button>
              )}
            </span>
          );
        })}
      </nav>

      {carpetas.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {carpetas.map((c) => {
            const { numero, nombre } = separarNumero(c.nombre);
            const Icono = iconoCarpeta(nombre);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onAbrirCarpeta(c.id)}
                className="group flex aspect-[4/3] flex-col justify-between rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-accent hover:bg-bg-secondary"
              >
                {numero ? (
                  <span className="text-3xl font-bold leading-none text-accent/60 group-hover:text-accent">{numero}</span>
                ) : (
                  <Icono className="h-7 w-7 text-accent/60 group-hover:text-accent" />
                )}
                <span className="block break-words text-base font-bold uppercase leading-tight text-text-primary">{nombre}</span>
              </button>
            );
          })}
        </div>
      )}

      {archivos.length > 0 ? (
        <GridArchivos info={info} items={archivos} />
      ) : carpetas.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Carpeta vacía.{info.puedeSubir ? " Usa “Subir material”: se sube a esta carpeta." : ""}
        </p>
      ) : null}

      {consulta.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => consulta.fetchNextPage()} disabled={consulta.isFetchingNextPage}>
            {consulta.isFetchingNextPage ? "Cargando…" : "Cargar más"}
          </Button>
        </div>
      )}
    </div>
  );
}

function Resultados({
  info,
  texto,
  onAbrirCarpeta,
}: {
  info: InfoBiblioteca;
  texto: string;
  onAbrirCarpeta: (id: string | null) => void;
}) {
  const consulta = useQuery({ queryKey: ["biblioteca", "buscar", texto], queryFn: () => buscarEnBiblioteca(texto) });
  if (consulta.isLoading) return <LoadingState label="Buscando…" />;
  if (consulta.isError || !consulta.data) {
    return <ErrorState label="No se pudo buscar." onRetry={() => consulta.refetch()} />;
  }
  const { items } = consulta.data;
  if (!items.length) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Sin resultados para “{texto}”.{" "}
        <button type="button" className="underline" onClick={() => onAbrirCarpeta(null)}>
          Ver divisiones
        </button>
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {items.length} resultado{items.length === 1 ? "" : "s"}
        {items.length >= 100 ? " (se muestran los primeros 100)" : ""}
      </p>
      <GridArchivos info={info} items={items} mostrarDivision />
    </div>
  );
}

/** "08 AGOSTO" -> { numero: "08", nombre: "AGOSTO" } (mismo criterio que el servidor). */
function separarNumero(texto: string): { numero: string; nombre: string } {
  const m = texto.trim().match(/^(\d{1,3})[\s._-]+(.+)$/);
  return m ? { numero: m[1], nombre: m[2].trim() } : { numero: "", nombre: texto.trim() };
}

/** Icono segun el nombre de la carpeta estandar (Videos, Fotos...); el resto, carpeta. */
function iconoCarpeta(nombre: string) {
  const n = nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (/VIDEO|RAW \(S-LOG\)|EDITADOS/.test(n)) return Film;
  if (/FOTO|EDITADAS/.test(n)) return ImageIcon;
  if (/DISENO/.test(n)) return Palette;
  if (/DOCUMENTO/.test(n)) return FileText;
  return Folder;
}

function iconoDe(mime: string) {
  if (mime.startsWith("video/")) return Film;
  if (mime.startsWith("image/")) return ImageIcon;
  if (mime === "application/pdf" || mime.includes("document")) return FileText;
  return FileIcon;
}

const DIA = 24 * 60 * 60 * 1000;

/** Fecha del material en Drive (modifiedTime; al subir desde la app = fecha de grabacion). */
function antiguedad(iso: string | null): { texto: string; clase: string } | null {
  if (!iso) return null;
  const dias = (Date.now() - new Date(iso).getTime()) / DIA;
  if (dias <= 60) return { texto: "Nuevo", clase: "bg-emerald-600 text-white" };
  if (dias >= 365) return { texto: `${Math.floor(dias / 365)}+ año${dias >= 730 ? "s" : ""}`, clase: "bg-black/60 text-white" };
  return null;
}

function GridArchivos({
  info,
  items,
  mostrarDivision,
}: {
  info: InfoBiblioteca;
  items: ItemBiblioteca[];
  mostrarDivision?: boolean;
}) {
  const qc = useQueryClient();
  const [viendo, setViendo] = useState<ItemBiblioteca | null>(null);
  const [aBorrar, setABorrar] = useState<ItemBiblioteca | null>(null);
  const [errorBorrar, setErrorBorrar] = useState<string | null>(null);
  const nombreDivision = (clave?: string) => info.divisiones.find((d) => d.clave === clave)?.nombre;

  const confirmarBorrar = async () => {
    if (!aBorrar) return;
    setErrorBorrar(null);
    try {
      await borrarDeBiblioteca(aBorrar.id);
      qc.invalidateQueries({ queryKey: ["biblioteca"] });
    } catch (err) {
      setErrorBorrar(err instanceof Error ? err.message : "No se pudo borrar.");
    }
    setABorrar(null);
  };

  return (
    <>
      {errorBorrar && <p className="text-sm text-destructive">{errorBorrar}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((a) => {
          const Icono = iconoDe(a.mimeType);
          const nativo = esNativoGoogle(a.mimeType);
          const previsualizable = a.mimeType.startsWith("video/") || a.mimeType.startsWith("image/");
          return (
            <div key={a.id} className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
              <button
                type="button"
                onClick={() => (previsualizable ? setViendo(a) : window.open(a.verEnDrive, "_blank", "noreferrer"))}
                className="group/mini relative aspect-[4/3] w-full overflow-hidden bg-bg-secondary"
                aria-label={`Ver ${a.nombre}`}
              >
                {/* Caja fija 4:3 para que la cuadricula no se descuadre: la foto vertical u
                    horizontal se ve completa (contain) y el hueco se rellena con la misma foto
                    desenfocada. El icono queda detras por si la miniatura no carga. */}
                <Icono className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" />
                {a.miniatura && (
                  <>
                    <img
                      src={`/api/drive-thumbnail?id=${encodeURIComponent(a.id)}&size=400`}
                      alt=""
                      aria-hidden
                      loading="lazy"
                      className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-xl"
                      onError={(e) => (e.currentTarget.style.display = "none")}
                    />
                    <img
                      src={`/api/drive-thumbnail?id=${encodeURIComponent(a.id)}&size=400`}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-contain transition-transform duration-200 group-hover/mini:scale-[1.03]"
                      onError={(e) => (e.currentTarget.style.display = "none")}
                    />
                  </>
                )}
                {(() => {
                  const edad = antiguedad(a.modificado);
                  return edad ? (
                    <span className={cn("absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium", edad.clase)}>
                      {edad.texto}
                    </span>
                  ) : null;
                })()}
                {a.mimeType.startsWith("video/") && (
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    VIDEO
                  </span>
                )}
              </button>
              <div className="flex flex-1 flex-col gap-1 p-2.5">
                <p className="line-clamp-2 break-all text-xs font-medium text-text-primary" title={a.nombre}>
                  {a.nombre}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {[mostrarDivision ? nombreDivision(a.division) : null, formatoTamano(a.tamano), formatoFecha(a.modificado)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div className="mt-auto flex items-center gap-1 pt-1">
                  {!nativo && (
                    <BotonDescargar
                      fileId={a.id}
                      nombre={a.nombre}
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-7 flex-1 px-2")}
                      aria-label={`Descargar ${a.nombre}`}
                    >
                      Bajar
                    </BotonDescargar>
                  )}
                  <a
                    href={a.verEnDrive}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-7 px-2")}
                    aria-label="Abrir en Drive"
                    title="Abrir en Drive"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  {info.puedeBorrar && (
                    <button
                      type="button"
                      onClick={() => setABorrar(a)}
                      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-7 px-2 text-destructive")}
                      aria-label={`Borrar ${a.nombre}`}
                      title="Mandar a papelera"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Dialog open={Boolean(viendo)} onOpenChange={(v) => !v && setViendo(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="break-all pr-6 text-sm">{viendo?.nombre}</DialogTitle>
            <DialogDescription>{formatoTamano(viendo?.tamano)}</DialogDescription>
          </DialogHeader>
          {viendo?.mimeType.startsWith("video/") ? (
            <video
              key={viendo.id}
              src={`/api/drive-video?id=${encodeURIComponent(viendo.id)}`}
              controls
              autoPlay
              playsInline
              className="max-h-[65dvh] w-full rounded-md bg-black"
            />
          ) : viendo ? (
            <img
              src={
                viendo.miniatura
                  ? `/api/drive-thumbnail?id=${encodeURIComponent(viendo.id)}&size=2000`
                  : `/api/drive-video?id=${encodeURIComponent(viendo.id)}`
              }
              alt={viendo.nombre}
              className="max-h-[65dvh] w-full rounded-md object-contain"
            />
          ) : null}
          {viendo && (
            <div className="flex justify-end gap-2">
              <a href={viendo.verEnDrive} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                <ExternalLink className="h-3.5 w-3.5" /> Drive
              </a>
              {!esNativoGoogle(viendo.mimeType) && (
                <BotonDescargar fileId={viendo.id} nombre={viendo.nombre} className={buttonVariants({ size: "sm" })} />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(aBorrar)}
        onOpenChange={(v) => !v && setABorrar(null)}
        title={`¿Borrar "${aBorrar?.nombre}"?`}
        description="Va a la papelera de Drive. Se puede recuperar desde Drive durante 30 días."
        confirmLabel="Borrar"
        destructive
        onConfirm={confirmarBorrar}
      />
    </>
  );
}
