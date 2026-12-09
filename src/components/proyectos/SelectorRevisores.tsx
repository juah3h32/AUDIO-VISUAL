import { Check } from "lucide-react";
import { useUsuarios } from "@/hooks/useCatalogos";
import { esGestorRequisiciones } from "@/lib/roles";
import { cn } from "@/lib/utils";

/** Revisores posibles: community / gestores activos que no son superadmin ni lider (esos ya ven todo). */
export function useRevisoresPosibles() {
  const { data: usuarios = [] } = useUsuarios();
  return usuarios.filter(
    (u) => u.activo && esGestorRequisiciones(u) && u.rol !== "superadmin" && u.rol !== "lider_audiovisual"
  );
}

interface Props {
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

/** Chips para marcar quien revisa / pide correcciones en un proyecto. */
export function SelectorRevisores({ value, onChange, disabled }: Props) {
  const posibles = useRevisoresPosibles();
  if (posibles.length === 0) {
    return <p className="text-xs text-muted-foreground">No hay usuarios Community activos.</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {posibles.map((u) => {
        const marcado = value.includes(u.id);
        return (
          <button
            key={u.id}
            type="button"
            disabled={disabled}
            aria-pressed={marcado}
            onClick={() => onChange(marcado ? value.filter((id) => id !== u.id) : [...value, u.id])}
            className={cn(
              "flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50",
              marcado
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-bg-secondary text-muted-foreground hover:border-accent/50"
            )}
          >
            {marcado && <Check className="h-3 w-3" />}
            {u.nombre}
          </button>
        );
      })}
    </div>
  );
}
