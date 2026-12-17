import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Folder, FolderCheck, Image as ImageIcon, Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { extraerCarpetaIdDrive } from "@/services/driveService";
import { imagenesDeCarpeta, listarCarpeta, obtenerInfoBiblioteca, type RutaBiblioteca } from "@/services/bibliotecaService";

/**
 * Solo superadmin: vincular a un entregable de fotografia las fotos que YA estan en una carpeta
 * de la Biblioteca (subidas a mano a Drive). Se navega la Biblioteca o se pega el link de la
 * carpeta; se muestra cuantas fotos tiene y se vinculan todas (agregar o reemplazar la galeria).
 */
export function VincularCarpetaDialog({
  open,
  onOpenChange,
  hayFotos,
  onVincular,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** La galeria ya tiene fotos: se pregunta si agregar o reemplazar. */
  hayFotos: boolean;
  onVincular: (datos: { fileIds: string[]; carpetaId: string; reemplazar: boolean }) => Promise<void>;
}) {
  const info = useQuery({ queryKey: ["biblioteca", "info"], queryFn: obtenerInfoBiblioteca, enabled: open, staleTime: 10 * 60 * 1000 });
  /** Carpeta que se esta navegando (null = raiz de la Biblioteca). */
  const [navegando, setNavegando] = useState<string | null>(null);
  /** Carpeta elegida para vincular. */
  const [elegida, setElegida] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [reemplazar, setReemplazar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNavegando(null);
      setElegida(null);
      setLink("");
      setReemplazar(false);
      setError(null);
    }
  }, [open]);

  const carpeta = useQuery({
    queryKey: ["biblioteca", "carpeta-vincular", navegando],
    queryFn: () => listarCarpeta(navegando!),
    enabled: open && Boolean(navegando),
  });
  const imagenes = useQuery({
    queryKey: ["biblioteca", "imagenes", elegida],
    queryFn: () => imagenesDeCarpeta(elegida!),
    enabled: open && Boolean(elegida),
    retry: false,
  });

  const raiz: { id: string; nombre: string; etiqueta?: string }[] = [
    ...(info.data?.divisiones ?? []).map((d) => ({ id: d.carpetaId, nombre: d.numero ? `${d.numero} ${d.nombre}` : d.nombre })),
    ...(info.data?.catalogoId ? [{ id: info.data.catalogoId, nombre: "Catálogo" }] : []),
    ...(info.data?.proyectosId ? [{ id: info.data.proyectosId, nombre: "AV Control", etiqueta: "Proyectos" }] : []),
  ];
  const subcarpetas = navegando
    ? (carpeta.data?.items ?? []).filter((i) => i.esCarpeta).map((i) => ({ id: i.id, nombre: i.nombre }))
    : raiz;
  const ruta: RutaBiblioteca = navegando ? carpeta.data?.ruta ?? [] : [];

  const usarLink = () => {
    const id = extraerCarpetaIdDrive(link.trim());
    if (!id) {
      setError("Pega el link de una CARPETA de Drive (…/drive/folders/…).");
      return;
    }
    setError(null);
    setElegida(id);
  };

  const total = imagenes.data?.imagenes.length ?? 0;
  const vincular = async () => {
    if (!elegida || total === 0) return;
    setGuardando(true);
    setError(null);
    try {
      await onVincular({ fileIds: imagenes.data!.imagenes.map((i) => i.id), carpetaId: elegida, reemplazar });
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo vincular.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !guardando && onOpenChange(v)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Vincular fotos ya subidas</DialogTitle>
          <DialogDescription>
            Elige la carpeta de la Biblioteca donde ya están las fotos. Se agregan al entregable tal cual, sin volver a subirlas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Pegar link de la carpeta de Drive"
              onKeyDown={(e) => e.key === "Enter" && usarLink()}
            />
            <Button type="button" variant="outline" onClick={usarLink} disabled={!link.trim()}>
              <Link2 className="h-4 w-4" /> Usar
            </Button>
          </div>

          <div className="rounded-md border border-border">
            <div className="flex flex-wrap items-center gap-1 border-b border-border bg-bg-secondary/50 px-2.5 py-1.5 text-xs">
              <button type="button" onClick={() => setNavegando(null)} className="font-medium hover:underline">
                Biblioteca
              </button>
              {ruta.slice(1).map((r) => (
                <span key={r.id} className="flex items-center gap-1">
                  <ChevronRight className="h-3 w-3 text-muted-foreground" />
                  <button type="button" onClick={() => setNavegando(r.id)} className="hover:underline">
                    {r.nombre}
                  </button>
                </span>
              ))}
              {navegando && (
                <Button
                  type="button"
                  size="sm"
                  variant={elegida === navegando ? "default" : "outline"}
                  className="ml-auto h-6 gap-1 px-2 text-[11px]"
                  onClick={() => setElegida(navegando)}
                >
                  <FolderCheck className="h-3 w-3" /> Usar esta carpeta
                </Button>
              )}
            </div>
            <ul className="max-h-60 overflow-y-auto p-1">
              {(info.isLoading || carpeta.isLoading) && (
                <li className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando…
                </li>
              )}
              {subcarpetas.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setNavegando(c.id)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-bg-secondary",
                      elegida === c.id && "bg-accent/15"
                    )}
                  >
                    <Folder className="h-4 w-4 shrink-0 text-accent/70" />
                    <span className="truncate">{c.nombre}</span>
                    <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
              {navegando && !carpeta.isLoading && subcarpetas.length === 0 && (
                <li className="px-2 py-2 text-xs text-muted-foreground">Sin subcarpetas. Usa “Usar esta carpeta”.</li>
              )}
            </ul>
          </div>

          {elegida && (
            <div className="rounded-md border border-border p-3 text-sm">
              {imagenes.isLoading ? (
                <span className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Contando fotos…
                </span>
              ) : imagenes.isError ? (
                <span className="text-destructive">
                  {imagenes.error instanceof Error ? imagenes.error.message : "No se pudo leer la carpeta."}
                </span>
              ) : (
                <div className="space-y-2">
                  <p className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-accent" />
                    <span>
                      <span className="font-semibold">{total} fotos</span> en{" "}
                      {imagenes.data?.ruta.slice(1).map((r) => r.nombre).join(" / ") || "la carpeta"} <span className="text-xs text-muted-foreground">(incluye subcarpetas)</span>
                    </span>
                  </p>
                  {total > 0 && (
                    <div className="flex gap-1 overflow-hidden">
                      {imagenes.data!.imagenes.slice(0, 6).map((i) => (
                        <img
                          key={i.id}
                          src={`/api/drive-thumbnail?id=${encodeURIComponent(i.id)}&size=160`}
                          alt=""
                          loading="lazy"
                          className="h-14 w-14 shrink-0 rounded object-cover ring-1 ring-border"
                        />
                      ))}
                    </div>
                  )}
                  {hayFotos && total > 0 && (
                    <div className="flex gap-3 text-xs">
                      <label className="flex items-center gap-1.5">
                        <input type="radio" checked={!reemplazar} onChange={() => setReemplazar(false)} /> Agregar a las que ya tiene
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input type="radio" checked={reemplazar} onChange={() => setReemplazar(true)} /> Reemplazar la galería
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="button" onClick={vincular} disabled={!elegida || total === 0 || guardando}>
            {guardando ? "Vinculando…" : total > 0 ? `Vincular ${total} fotos` : "Vincular"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
