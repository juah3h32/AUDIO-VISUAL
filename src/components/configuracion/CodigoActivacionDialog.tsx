import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface DatosCodigo {
  nombre: string;
  correo: string;
  codigo: string;
  codigoExpira: string;
}

/** El codigo solo existe en este momento (en la base se guarda hasheado): si se cierra sin
 * copiarlo, hay que generar otro (reinvitar o reiniciar de nuevo). */
export function CodigoActivacionDialog({ datos, onClose }: { datos: DatosCodigo | null; onClose: () => void }) {
  const [copiado, setCopiado] = useState(false);
  if (!datos) return null;

  const vence = new Date(datos.codigoExpira).toLocaleString("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Mexico_City",
  });
  const mensaje =
    `Hola ${datos.nombre}. Entra a ${window.location.origin}/login con tu correo ${datos.correo}. ` +
    `Tu codigo de activacion es ${datos.codigo} (vence ${vence}). Con el creas tu contraseña.`;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(mensaje);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) {
          setCopiado(false);
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Codigo de activacion de {datos.nombre}</DialogTitle>
          <DialogDescription>
            Pasaselo por WhatsApp o en persona. Solo se muestra esta vez y vence {vence}.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
          <p className="select-all font-mono text-3xl font-semibold tracking-[0.3em] text-text-primary">{datos.codigo}</p>
          <p className="mt-1 text-xs text-muted-foreground">{datos.correo}</p>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={copiar}>
            {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copiado ? "Copiado" : "Copiar mensaje"}
          </Button>
          <Button type="button" onClick={onClose}>
            Listo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
