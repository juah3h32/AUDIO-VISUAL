import { useEffect, createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

export interface TareaSubida {
  id: string;
  nombre: string;
  progreso: number;
  estado: "subiendo" | "lista" | "error" | "cancelada";
  error?: string;
  /** Lotes: cuantos archivos van terminados de cuantos (ej. 10 de 100). */
  hechos?: number;
  total?: number;
}

interface UploadQueueValue {
  tareas: TareaSubida[];
  iniciarTarea: (nombre: string) => string;
  actualizarProgreso: (id: string, progreso: number, conteo?: { hechos: number; total: number }) => void;
  marcarLista: (id: string) => void;
  marcarError: (id: string, error: string) => void;
  quitarTarea: (id: string) => void;
  /** Senal para pasar a `subirArchivoCentralizado({ signal })`: se dispara al cancelar. */
  senalDe: (id: string) => AbortSignal | undefined;
  /** Corta la subida en curso (lo que ya termino de subir se queda). */
  cancelarTarea: (id: string) => void;
}

const UploadQueueContext = createContext<UploadQueueValue | null>(null);

/**
 * Cola de subidas GLOBAL (vive en la raiz de la app, no dentro de un dialogo) — para que subir
 * un video/foto siga corriendo aunque la persona cierre el dialogo de revision y se vaya a hacer
 * otra cosa (ver otro entregable, subir algo mas). La subida en si ya era una promesa de JS que
 * segu[i]a corriendo igual aunque se desmontara el componente; lo unico que faltaba era un lugar
 * FUERA de ese componente donde reportar el progreso — eso es esta cola, mostrada por
 * `UploadQueuePanel` como tarjetas flotantes.
 *
 * Cada tarea trae su AbortController: "Cancelar" en la tarjeta corta los bytes que se estan
 * mandando. Una tarea cancelada ya no se pisa con lista/error cuando la subida termina de caer.
 */
export function UploadQueueProvider({ children }: { children: ReactNode }) {
  const [tareas, setTareas] = useState<TareaSubida[]>([]);
  const controles = useRef(new Map<string, AbortController>());
  // Para main.tsx: no recargar por version nueva mientras hay una subida en curso.
  useEffect(() => {
    (window as unknown as { __subidasActivas?: boolean }).__subidasActivas = tareas.some((t) => t.estado === "subiendo");
  }, [tareas]);

  const programarQuitar = useCallback((id: string) => {
    setTimeout(() => setTareas((actual) => actual.filter((t) => t.id !== id)), 4000);
  }, []);

  const iniciarTarea = useCallback((nombre: string) => {
    const id = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    controles.current.set(id, new AbortController());
    setTareas((actual) => [...actual, { id, nombre, progreso: 0, estado: "subiendo" }]);
    return id;
  }, []);

  const actualizarProgreso = useCallback((id: string, progreso: number, conteo?: { hechos: number; total: number }) => {
    setTareas((actual) =>
      actual.map((t) => (t.id === id && t.estado === "subiendo" ? { ...t, progreso, ...(conteo ?? {}) } : t))
    );
  }, []);

  const marcarLista = useCallback(
    (id: string) => {
      controles.current.delete(id);
      setTareas((actual) =>
        actual.map((t) => (t.id === id && t.estado !== "cancelada" ? { ...t, progreso: 100, estado: "lista" } : t))
      );
      programarQuitar(id);
    },
    [programarQuitar]
  );

  const marcarError = useCallback((id: string, error: string) => {
    controles.current.delete(id);
    setTareas((actual) => actual.map((t) => (t.id === id && t.estado !== "cancelada" ? { ...t, estado: "error", error } : t)));
  }, []);

  const quitarTarea = useCallback((id: string) => {
    controles.current.delete(id);
    setTareas((actual) => actual.filter((t) => t.id !== id));
  }, []);

  const senalDe = useCallback((id: string) => controles.current.get(id)?.signal, []);

  const cancelarTarea = useCallback(
    (id: string) => {
      controles.current.get(id)?.abort();
      controles.current.delete(id);
      setTareas((actual) => actual.map((t) => (t.id === id && t.estado === "subiendo" ? { ...t, estado: "cancelada" } : t)));
      programarQuitar(id);
    },
    [programarQuitar]
  );

  return (
    <UploadQueueContext.Provider
      value={{ tareas, iniciarTarea, actualizarProgreso, marcarLista, marcarError, quitarTarea, senalDe, cancelarTarea }}
    >
      {children}
    </UploadQueueContext.Provider>
  );
}

export function useUploadQueue() {
  const ctx = useContext(UploadQueueContext);
  if (!ctx) throw new Error("useUploadQueue debe usarse dentro de UploadQueueProvider");
  return ctx;
}
