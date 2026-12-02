import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUploadQueue } from "@/context/UploadQueueContext";
import { subirArchivoCentralizado } from "@/services/driveService";
import { carpetaDestino, tipoSugerido, type InfoBiblioteca } from "@/services/bibliotecaService";
import { formatoTamano } from "@/components/biblioteca/formato";
import { Input } from "@/components/ui/input";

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

/**
 * Sube uno o varios archivos a <division>/<tipo> de la Biblioteca. La subida corre en la cola
 * global (`UploadQueueContext`): se puede cerrar el dialogo y seguir navegando.
 */
export function SubirMaterialDialog({
  info,
  open,
  onOpenChange,
  divisionInicial,
}: {
  info: InfoBiblioteca;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  divisionInicial?: string;
}) {
  const qc = useQueryClient();
  const cola = useUploadQueue();
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [division, setDivision] = useState(divisionInicial ?? "");
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState("");
  const [tema, setTema] = useState("ninguno");
  /** "archivo" = cada archivo va a su propio año/mes; "manual" = todos al mes elegido. */
  const [modoFecha, setModoFecha] = useState<"archivo" | "manual">("archivo");
  const [mesManual, setMesManual] = useState(mesActual());
  const [error, setError] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);

  useEffect(() => {
    if (open) {
      setArchivos([]);
      setDivision(divisionInicial ?? "");
      setTipo("");
      setEstado("");
      setTema("ninguno");
      setModoFecha("archivo");
      setMesManual(mesActual());
      setError(null);
    }
  }, [open, divisionInicial]);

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

  const tipoActual = info.tipos.find((t) => t.clave === tipo);
  const pideEstado = Boolean(tipoActual?.estados);
  const mesDe = (f: File) => (modoFecha === "manual" ? mesManual : mesDeArchivo(f));
  const mesManualValido = /^\d{4}-\d{2}$/.test(mesManual) && mesManual <= mesActual() && mesManual >= "2000-01";
  const listo =
    archivos.length > 0 &&
    Boolean(division) &&
    Boolean(tipo) &&
    (!pideEstado || Boolean(estado)) &&
    (modoFecha === "archivo" || mesManualValido);

  const subir = async () => {
    if (!listo) return;
    setError(null);
    setPreparando(true);
    // Una carpeta destino por cada año/mes distinto (en serie: dos llamadas a la vez sobre la
    // misma carpeta padre podrian crear "2026" duplicada).
    const destinos = new Map<string, string>();
    try {
      for (const ym of new Set(archivos.map(mesDe))) {
        const [anio, mes] = ym.split("-").map(Number);
        destinos.set(
          ym,
          await carpetaDestino({
            division,
            tipo,
            ...(pideEstado ? { estado, tema: tema === "ninguno" ? undefined : tema } : {}),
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

    // En serie: varios videos grandes en paralelo saturan la conexion y ninguno avanza.
    for (const file of archivos) {
      const tarea = cola.iniciarTarea(file.name);
      const ym = mesDe(file);
      const [anio, mes] = ym.split("-").map(Number);
      try {
        await subirArchivoCentralizado(file, {
          nombre: file.name,
          nombreCarpeta: "Biblioteca",
          carpetaIdDestino: destinos.get(ym),
          compartir: false,
          // Modo archivo: su fecha real. Modo manual: dia 15 del mes elegido (no se sabe el dia).
          fecha: modoFecha === "archivo" && file.lastModified ? new Date(file.lastModified) : new Date(anio, mes - 1, 15, 12),
          onProgress: (p) => cola.actualizarProgreso(tarea, p),
        });
        cola.marcarLista(tarea);
      } catch (err) {
        cola.marcarError(tarea, err instanceof Error ? err.message : "Fallo la subida.");
      }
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
            <div className="space-y-1.5">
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
            </div>
          </div>

          {pideEstado && tipoActual?.estados && (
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

          <div className="space-y-1.5">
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
          </div>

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
                  <span className="shrink-0 text-muted-foreground">{etiquetaMes(mesDe(f))}</span>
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
