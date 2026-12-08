import { useState, type ReactNode } from "react";
import { Download, Loader2 } from "lucide-react";
import { descargarArchivoDrive } from "@/lib/descargarArchivo";

/** Boton "Descargar" para archivos de Drive — reemplaza los `<a href=/api/drive-video?download=1>`
 * que se cortaban con videos grandes (ver lib/descargarArchivo.ts). Muestra el % mientras baja. */
export function BotonDescargar({
  fileId,
  nombre,
  className,
  children,
  iconClassName = "h-3.5 w-3.5",
  ...rest
}: {
  fileId: string;
  nombre: string;
  className?: string;
  children?: ReactNode;
  iconClassName?: string;
  title?: string;
  "aria-label"?: string;
}) {
  const [pct, setPct] = useState<number | null>(null);
  const bajando = pct !== null;
  return (
    <button
      type="button"
      disabled={bajando}
      onClick={async (ev) => {
        ev.stopPropagation();
        setPct(0);
        try {
          await descargarArchivoDrive(fileId, nombre, setPct);
        } catch (err) {
          window.alert(`No se pudo descargar "${nombre}": ${(err as Error).message}`);
        } finally {
          setPct(null);
        }
      }}
      className={className}
      title={rest.title ?? `Descargar ${nombre}`}
      aria-label={rest["aria-label"]}
    >
      {bajando ? <Loader2 className={`${iconClassName} animate-spin`} /> : <Download className={iconClassName} />}
      {bajando ? `${pct}%` : children ?? "Descargar"}
    </button>
  );
}
