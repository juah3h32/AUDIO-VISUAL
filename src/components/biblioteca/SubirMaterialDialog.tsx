import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUploadQueue } from "@/context/UploadQueueContext";
import { enParalelo, esCancelada, subirArchivoCentralizado } from "@/services/driveService";
import {
  carpetaAqui,
  carpetaDestino,
  productosDe,
  tipoSugerido,
  type InfoBiblioteca,
  type RutaBiblioteca,
} from "@/services/bibliotecaService";
import { formatoTamano } from "@/components/biblioteca/formato";
import { Input } from "@/components/ui/input";

/** Hasta este tamaño se suben varios a la vez (fotos); los pesados (videos) de uno en uno para no
 * saturar la conexion. */
const LIMITE_PARALELO_BYTES = 50 * 1024 * 1024;
const EN_PARALELO = 6;

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "YYYY-MM" de la fecha del archivo (lastModified: la camara/disco la conserva al copiar). */
function mesDeArchivo(f: File): string {
  const d = new Date(f.lastModified || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function etiquetaMes(ym: string): string {
  const [a, m] = ym.split("-");
  return `${MESES_CORTOS[Number(m) - 1]} ${a}`;
}

function mesActual(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

/** Lo que se deduce de la carpeta abierta. `fuera`: esta dentro de la Biblioteca pero no en la
 * estructura estandar (carpeta propia, "AV Control"...) — ahi se sube directo a esa carpeta. */
interface Ubicacion {
  division?: string;
  tipo?: string;
  estado?: string;
  tema?: string;
  producto?: string;
  /** "YYYY-MM" si la carpeta abierta ya es un mes. */
  mes?: string;
  fuera: boolean;
  /** Nombre legible de la carpeta abierta (para el aviso "se sube a..."). */
  rutaTexto: string;
}

/** Division/Tipo[/Estado[/Tema]][/AAAA[/MM MES]] -> campos del formulario ya llenos. */
function interpretarRuta(ruta: RutaBiblioteca, info: InfoBiblioteca): Ubicacion | null {
  if (ruta.length < 2) return null;
  const rutaTexto = ruta.slice(1).map((r) => r.nombre).join(" / ");
  const division = info.divisiones.find((d) => d.carpetaId === ruta[1].id);
  if (!division) return { fuera: true, rutaTexto };
  const u: Ubicacion = { division: division.clave, fuera: false, rutaTexto };
  const resto = ruta.slice(2).map((r) => r.nombre.trim());
  const fuera = { ...u, fuera: true };
  let i = 0;
  if (i >= resto.length) return u;
  const tipo = info.tipos.find((t) => normal(t.nombre) === normal(resto[i]));
  if (!tipo) return fuera;
  u.tipo = tipo.clave;
  i++;
  if (tipo.estados && i < resto.length) {
    const estado = tipo.estados.find((e) => normal(e.nombre) === normal(resto[i]));
    if (!estado) return fuera;
    u.estado = estado.clave;
    i++;
    const tema = i < resto.length ? info.temas.find((t) => normal(t.nombre) === normal(resto[i])) : undefined;
    if (tema) {
      u.tema = tema.clave;
      i++;
      // Producto/<nombre del producto>/...
      if (tema.clave === "producto" && i < resto.length && !/^\d{4}$/.test(resto[i])) {
        u.producto = resto[i];
        i++;
      }
    }
  }
  if (i < resto.length) {
    if (!/^\d{4}$/.test(resto[i])) return fuera;
    const anio = resto[i];
    i++;
    if (i < resto.length) {
      const m = resto[i].match(/^(\d{2})\b/);
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return fuera;
      u.mes = `${anio}-${m[1]}`;
      i++;
    }
  }
  return i < resto.length ? fuera : u;
}

/**
 * Sube uno o varios archivos a <division>/<tipo> de la Biblioteca. La subida corre en la cola
 * global (`UploadQueueContext`): se puede cerrar el dialogo y seguir navegando.
 */
export function SubirMaterialDialog({
  info,
  open,
  onOpenChange,
  rutaActual,
}: {
  info: InfoBiblioteca;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Carpeta abierta en la Biblioteca: de ahi se deduce a donde subir (sin volver a preguntar). */
  rutaActual?: RutaBiblioteca | null;
}) {
  const ubicacion = rutaActual ? interpretarRuta(rutaActual, info) : null;
  const claveRuta = rutaActual?.map((r) => r.id).join("/") ?? "";
  const qc = useQueryClient();
  const cola = useUploadQueue();
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [division, setDivision] = useState("");
  /** "aqui" = directo a la carpeta abierta; "estructura" = division/tipo/.../año/mes. */
  const [destinoModo, setDestinoModo] = useState<"aqui" | "estructura">("estructura");
  /** true = va a Catálogo/<division>/<producto> (fotos para catalogo, sin tipo ni fecha). */
  const [paraCatalogo, setParaCatalogo] = useState(false);
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState("");
  const [tema, setTema] = useState("ninguno");
  const [producto, setProducto] = useState("");
  /** "archivo" = cada archivo va a su propio año/mes; "manual" = todos al mes elegido. */
  const [modoFecha, setModoFecha] = useState<"archivo" | "manual">("archivo");
  const [mesManual, setMesManual] = useState(mesActual());
  const [error, setError] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);

  useEffect(() => {
    if (open) {
      setArchivos([]);
      setDestinoModo(ubicacion?.fuera ? "aqui" : "estructura");
      setParaCatalogo(false);
      setDivision(ubicacion?.division ?? "");
      setTipo(ubicacion?.tipo ?? "");
      setEstado(ubicacion?.estado ?? "");
      setTema(ubicacion?.tema ?? "ninguno");
      setProducto(ubicacion?.producto ?? "");
      setModoFecha(ubicacion?.mes ? "manual" : "archivo");
      setMesManual(ubicacion?.mes ?? mesActual());
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, claveRuta]);

  const elegir = (lista: FileList | null) => {
    if (!lista?.length) return;
    const nuevos = Array.from(lista);
    setArchivos((a) => [...a, ...nuevos]);
    if (!tipo) {
      const sugerido = tipoSugerido(nuevos[0]);
      setTipo(sugerido.tipo);
      if (sugerido.estado) setEstado(sugerido.estado);
    }
  };

  const pideProducto =
    open && !(destinoModo === "aqui" && Boolean(rutaActual?.length)) && (paraCatalogo || tema === "producto") && Boolean(division);
  const productos = useQuery({
    queryKey: ["biblioteca", "productos", division],
    queryFn: () => productosDe(division),
    enabled: pideProducto,
    staleTime: 5 * 60 * 1000,
  });
  const tipoActual = info.tipos.find((t) => t.clave === tipo);
  const pideEstado = Boolean(tipoActual?.estados);
  const mesDe = (f: File) => (modoFecha === "manual" ? mesManual : mesDeArchivo(f));
  const mesManualValido = /^\d{4}-\d{2}$/.test(mesManual) && mesManual <= mesActual() && mesManual >= "2000-01";
  const aqui = destinoModo === "aqui" && Boolean(rutaActual?.length);
  const listo =
    archivos.length > 0 &&
    (aqui ||
      (paraCatalogo && Boolean(division)) ||
      (Boolean(division) &&
    Boolean(tipo) &&
    (!pideEstado || Boolean(estado)) &&
    (modoFecha === "archivo" || mesManualValido)));

  const subir = async () => {
    if (!listo) return;
    setError(null);
    setPreparando(true);
    // Una carpeta destino por cada año/mes distinto (en serie: dos llamadas a la vez sobre la
    // misma carpeta padre podrian crear "2026" duplicada).
    const destinos = new Map<string, string>();
    let carpetaAbierta: string | null = null;
    try {
      if (aqui) carpetaAbierta = await carpetaAqui(rutaActual![rutaActual!.length - 1].id);
      else if (paraCatalogo)
        carpetaAbierta = await carpetaDestino({ division, catalogo: true, producto: producto.trim() || undefined });
      else for (const ym of new Set(archivos.map(mesDe))) {
        const [anio, mes] = ym.split("-").map(Number);
        destinos.set(
          ym,
          await carpetaDestino({
            division,
            tipo,
            ...(pideEstado
              ? {
                  estado,
                  tema: tema === "ninguno" ? undefined : tema,
                  producto: tema === "producto" && producto.trim() ? producto.trim() : undefined,
                }
              : {}),
            anio,
            mes,
          })
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo preparar la carpeta en Drive.");
      setPreparando(false);
      return;
    }
    setPreparando(false);
    onOpenChange(false);

    // UNA tarjeta para todo el lote (antes una por archivo: 200 fotos = 200 tarjetas) con su
    // progreso total y un solo "Cancelar". Chicos (fotos) de EN_PARALELO a la vez; pesados
    // (videos) de uno en uno: varios videos grandes juntos saturan la conexion.
    const tarea = cola.iniciarTarea(archivos.length === 1 ? archivos[0].name : `${archivos.length} archivos a la Biblioteca`);
    const senal = cola.senalDe(tarea);
    const totalBytes = archivos.reduce((a, f) => a + (f.size || 1), 0);
    const subidoBytes = new Array<number>(archivos.length).fill(0);
    let hechos = 0;
    const reportar = () =>
      cola.actualizarProgreso(tarea, Math.round((subidoBytes.reduce((a, b) => a + b, 0) / totalBytes) * 100), {
        hechos,
        total: archivos.length,
      });
    reportar();
    const subirUno = async (file: File, i: number) => {
      const ym = mesDe(file);
      const [anio, mes] = ym.split("-").map(Number);
      await subirArchivoCentralizado(file, {
        nombre: file.name,
        nombreCarpeta: "Biblioteca",
        carpetaIdDestino: carpetaAbierta ?? destinos.get(ym),
        compartir: false,
        signal: senal,
        // Modo archivo: su fecha real. Modo manual: dia 15 del mes elegido (no se sabe el dia).
        fecha: modoFecha === "archivo" && file.lastModified ? new Date(file.lastModified) : new Date(anio, mes - 1, 15, 12),
        onProgress: (p) => {
          subidoBytes[i] = ((file.size || 1) * p) / 100;
          reportar();
        },
      });
      subidoBytes[i] = file.size || 1;
      hechos++;
      reportar();
    };
    const indices = archivos.map((_, i) => i);
    const chicos = indices.filter((i) => archivos[i].size <= LIMITE_PARALELO_BYTES);
    const pesados = indices.filter((i) => archivos[i].size > LIMITE_PARALELO_BYTES);
    // Una foto que falla (aun tras reintentos) ya no tumba el lote: se sigue con las demas y al
    // final se dice cuantas faltaron. Cancelar si detiene todo.
    let fallo: unknown;
    let fallidas = 0;
    for (const [grupo, limite] of [[chicos, EN_PARALELO], [pesados, 1]] as const) {
      if (esCancelada(fallo) || grupo.length === 0) continue;
      const r = await enParalelo(grupo, limite, (i) => subirUno(archivos[i], i), { continuarSiFalla: true });
      fallo ??= r.error;
      if (esCancelada(r.error)) fallo = r.error;
      fallidas += r.fallidas;
    }
    if (fallidas === 0 && !esCancelada(fallo)) cola.marcarLista(tarea);
    else if (!esCancelada(fallo) || fallidas > 0) {
      const motivo = fallo instanceof Error ? fallo.message : "Fallo la subida.";
      cola.marcarError(
        tarea,
        archivos.length > 1 ? `Subieron ${hechos} de ${archivos.length}. Fallaron ${fallidas}: ${motivo}` : motivo
      );
    }
    qc.invalidateQueries({ queryKey: ["biblioteca"] });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Subir material</DialogTitle>
          <DialogDescription>Se guarda en Drive dentro de la carpeta y tipo que elijas. Si la subcarpeta del tipo no existe, se crea.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {ubicacion && (
            <div className="space-y-1.5 rounded-md border border-border bg-bg-secondary/50 px-3 py-2 text-xs">
              <p>
                <span className="text-muted-foreground">Estás en: </span>
                <span className="font-medium text-text-primary">{ubicacion.rutaTexto}</span>
              </p>
              {ubicacion.fuera ? (
                <div className="flex flex-wrap gap-3">
                  <label className="flex items-center gap-1.5">
                    <input type="radio" checked={destinoModo === "aqui"} onChange={() => setDestinoModo("aqui")} />
                    Subir a esta carpeta
                  </label>
                  {ubicacion.division && (
                    <label className="flex items-center gap-1.5">
                      <input type="radio" checked={destinoModo === "estructura"} onChange={() => setDestinoModo("estructura")} />
                      Acomodar por tipo y fecha
                    </label>
                  )}
                </div>
              ) : (
                <p className="text-muted-foreground">Ya quedó elegido según la carpeta; cámbialo abajo si hace falta.</p>
              )}
            </div>
          )}
          {!aqui && (
          <>
          {/* Catálogo: una sola carpeta con las fotos de producto de todas las divisiones. */}
          <div className="flex gap-1 rounded-md border border-border p-0.5">
            {([
              [false, "Biblioteca (tipo / año / mes)"],
              [true, "Catálogo (división / producto)"],
            ] as const).map(([valor, texto]) => (
              <button
                key={texto}
                type="button"
                onClick={() => setParaCatalogo(valor)}
                className={
                  "flex-1 rounded px-2.5 py-1.5 text-xs font-medium transition-colors " +
                  (paraCatalogo === valor ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-bg-secondary")
                }
              >
                {texto}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Carpeta</Label>
              <Select value={division} onValueChange={setDivision}>
                <SelectTrigger>
                  <SelectValue placeholder="Elige carpeta" />
                </SelectTrigger>
                <SelectContent>
                  {info.divisiones.map((d) => (
                    <SelectItem key={d.clave} value={d.clave}>
                      {d.numero ? `${d.numero} · ${d.nombre}` : d.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!paraCatalogo && <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select
                value={tipo}
                onValueChange={(v) => {
                  setTipo(v);
                  setEstado("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Elige tipo" />
                </SelectTrigger>
                <SelectContent>
                  {info.tipos.map((t) => (
                    <SelectItem key={t.clave} value={t.clave}>
                      {t.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>}
          </div>

          {!paraCatalogo && pideEstado && tipoActual?.estados && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Estado</Label>
                <Select value={estado} onValueChange={setEstado}>
                  <SelectTrigger>
                    <SelectValue placeholder="RAW o editado" />
                  </SelectTrigger>
                  <SelectContent>
                    {tipoActual.estados.map((e) => (
                      <SelectItem key={e.clave} value={e.clave}>
                        {e.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tema</Label>
                <Select value={tema} onValueChange={setTema}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguno">Sin tema</SelectItem>
                    {info.temas.map((t) => (
                      <SelectItem key={t.clave} value={t.clave}>
                        {t.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {(paraCatalogo || pideEstado) && pideProducto && (
            <div className="space-y-1.5 rounded-md border border-border bg-bg-secondary/40 p-3">
              <Label htmlFor="producto-biblioteca">
                {paraCatalogo ? "Producto (Catálogo / división / producto)" : "Producto (crea su carpeta)"}
              </Label>
              <Input
                id="producto-biblioteca"
                value={producto}
                onChange={(e) => setProducto(e.target.value)}
                placeholder="Ej. ARPILLA 50X80, RAFIA NEGRA, STRETCH 18 MICRAS"
                maxLength={60}
              />
              {(productos.data?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {productos.data!.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setProducto(p)}
                      className={
                        "rounded-full border px-2.5 py-0.5 text-xs transition-colors " +
                        (producto.trim().toUpperCase() === p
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
                {productos.isLoading
                  ? "Buscando productos ya creados..."
                  : paraCatalogo
                    ? "Elige uno existente o escribe uno nuevo. Vacío = queda en la carpeta de la división."
                    : "Elige uno existente o escribe uno nuevo. Vacío = queda en Producto sin subcarpeta."}
              </p>
            </div>
          )}

          {!paraCatalogo && <div className="space-y-1.5">
            <Label>Fecha del material (año / mes)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={modoFecha} onValueChange={(v) => setModoFecha(v as "archivo" | "manual")}>
                <SelectTrigger className="w-auto min-w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="archivo">Según cada archivo (grabación)</SelectItem>
                  <SelectItem value="manual">Elegir mes para todos</SelectItem>
                </SelectContent>
              </Select>
              {modoFecha === "manual" && (
                <Input
                  type="month"
                  value={mesManual}
                  max={mesActual()}
                  min="2000-01"
                  onChange={(e) => setMesManual(e.target.value)}
                  className="w-auto"
                />
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Se guarda en .../año/mes. Si la fecha de un archivo sale mal (ej. se copió de otro lado), usa “Elegir mes”.
            </p>
          </div>}
          </>
          )}

          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              elegir(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              elegir(e.dataTransfer.files);
            }}
            className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground hover:bg-bg-secondary"
          >
            <Upload className="h-5 w-5" />
            Toca para elegir o arrastra archivos aquí
          </button>

          {archivos.length > 0 && (
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {archivos.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  {!aqui && !paraCatalogo && <span className="shrink-0 text-muted-foreground">{etiquetaMes(mesDe(f))}</span>}
                  <span className="shrink-0 text-muted-foreground">{formatoTamano(f.size)}</span>
                  <button
                    type="button"
                    aria-label={`Quitar ${f.name}`}
                    onClick={() => setArchivos((a) => a.filter((_, j) => j !== i))}
                    className="shrink-0 text-muted-foreground hover:text-text-primary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={subir} disabled={!listo || preparando}>
            {preparando ? "Preparando…" : `Subir ${archivos.length || ""}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
