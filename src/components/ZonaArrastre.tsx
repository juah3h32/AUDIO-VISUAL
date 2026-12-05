import { useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/** `accept` estilo <input type=file> ("video/*", "image/*,.pdf"). Vacio = todo. */
function aceptaArchivo(archivo: File, accept?: string): boolean {
  if (!accept) return true;
  const nombre = archivo.name.toLowerCase();
  const tipo = archivo.type.toLowerCase();
  return accept
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((regla) => {
      if (regla.startsWith(".")) return nombre.endsWith(regla);
      if (regla.endsWith("/*")) return tipo.startsWith(regla.slice(0, -1));
      return tipo === regla;
    });
}

/** Adapta archivos soltados a la firma de los handlers existentes (`onChange` de un input file):
 * leen `e.target.files` y limpian `e.target.value`. */
export function eventoDeArchivos(archivos: File[]): ChangeEvent<HTMLInputElement> {
  return { target: { files: archivos, value: "" } } as unknown as ChangeEvent<HTMLInputElement>;
}

/** Cuadro para subir material: tocar abre el selector, o arrastrar y soltar archivos encima.
 * Archivos con tipo no permitido (`accept`) se descartan con aviso. */
export function ZonaArrastre({
  accept,
  multiple = false,
  disabled = false,
  onClick,
  onArchivos,
  children,
  className,
}: {
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onArchivos: (archivos: File[]) => void;
  children: ReactNode;
  className?: string;
}) {
  const [encima, setEncima] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // dragenter/dragleave se disparan tambien al pasar por hijos — contador para no parpadear.
  const profundidad = useRef(0);

  const tieneArchivos = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  const onDrop = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    profundidad.current = 0;
    setEncima(false);
    if (disabled) return;
    const todos = Array.from(e.dataTransfer.files);
    const validos = todos.filter((f) => aceptaArchivo(f, accept));
    const usados = multiple ? validos : validos.slice(0, 1);
    const descartados = todos.length - validos.length;
    setAviso(
      descartados > 0
        ? `${descartados} archivo${descartados > 1 ? "s" : ""} no permitido${descartados > 1 ? "s" : ""} (tipo incorrecto).`
        : !multiple && validos.length > 1
          ? "Solo se sube un archivo a la vez — se tomo el primero."
          : null
    );
    if (usados.length > 0) onArchivos(usados);
  };

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => {
          setAviso(null);
          onClick();
        }}
        disabled={disabled}
        onDragEnter={(e) => {
          if (!tieneArchivos(e)) return;
          e.preventDefault();
          profundidad.current += 1;
          if (!disabled) setEncima(true);
        }}
        onDragOver={(e) => {
          if (!tieneArchivos(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = disabled ? "none" : "copy";
        }}
        onDragLeave={() => {
          profundidad.current = Math.max(0, profundidad.current - 1);
          if (profundidad.current === 0) setEncima(false);
        }}
        onDrop={onDrop}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed p-5 text-center text-sm transition-colors",
          encima
            ? "border-accent bg-accent/15 text-text-primary"
            : "border-border text-muted-foreground hover:bg-bg-secondary",
          disabled && "cursor-not-allowed opacity-60",
          className
        )}
      >
        <Upload className="h-5 w-5" />
        <span className="font-medium">{children}</span>
        {!disabled && (
          <span className="text-xs">
            {encima ? "Suelta aqui para subir" : `Toca para elegir o arrastra ${multiple ? "archivos" : "el archivo"} aqui`}
          </span>
        )}
      </button>
      {aviso && <p className="text-xs text-amber-600">{aviso}</p>}
    </div>
  );
}
