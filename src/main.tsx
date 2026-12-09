import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/context/AuthContext";
import { UploadQueueProvider } from "@/context/UploadQueueContext";
import { UploadQueuePanel } from "@/components/UploadQueuePanel";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import App from "./App";
import "./index.css";
import { recargarPorVersionNueva } from "@/lib/recargaChunk";

// Tras cada deploy, una pestaña ya abierta pide chunks con hash viejo que ya no existen: en vez
// de "Algo salio mal" al cambiar de pagina, se recarga sola con la version nueva.
window.addEventListener("vite:preloadError", (e) => {
  // Evita que Vite lance el error (y se pinte en rojo) — recarga con la version nueva.
  // Si ya se recargo hace <15s, se deja pasar el error (evita bucle de recargas).
  if (recargarPorVersionNueva()) e.preventDefault();
});

// Pestañas abiertas por dias seguian con la version vieja (service worker en cache): filtros y
// pantallas viejas aunque ya hubiera deploy nuevo. Se busca version nueva cada 15 min y al volver
// a la pestaña; cuando el SW nuevo toma control, se recarga una sola vez.
if ("serviceWorker" in navigator) {
  const habiaControl = Boolean(navigator.serviceWorker.controller);
  let recargando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!habiaControl || recargando) return;
    recargando = true;
    // Sin cortar una subida ni lo que alguien esta escribiendo (observacion, etc.).
    const seguro = () => {
      const subiendo = (window as unknown as { __subidasActivas?: boolean }).__subidasActivas;
      const el = document.activeElement;
      const escribiendo = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      return !subiendo && (!escribiendo || document.visibilityState === "hidden");
    };
    const intentar = () => (seguro() ? window.location.reload() : setTimeout(intentar, 5000));
    intentar();
  });
  const buscarVersion = () =>
    navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => undefined);
  setInterval(buscarVersion, 15 * 60_000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") buscarVersion();
  });
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: 1 } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <UploadQueueProvider>
            <App />
            <UploadQueuePanel />
          </UploadQueueProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
);
