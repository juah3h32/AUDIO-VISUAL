import { useQuery } from "@tanstack/react-query";
import {
  Database,
  ExternalLink,
  FileText,
  Film,
  Folder,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Palette,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { obtenerInfoBiblioteca } from "@/services/bibliotecaService";

/**
 * Mapa (solo superadmin) de DONDE queda cada cosa que se sube en la app. Refleja las rutas
 * reales del codigo: `api/drive-upload-session.ts` (AV Control/<carpeta>/<subcarpeta>, dentro de
 * BIBLIOTECA_DRIVE_FOLDER_ID) y `api/biblioteca.ts` (Division/Tipo/Estado/Tema/AAAA/MM MES).
 * Si cambia una subcarpeta en el codigo, hay que cambiarla aqui tambien.
 */

type Nodo = { nombre: string; nota?: string; icono?: LucideIcon; hijos?: Nodo[]; tono?: string };

const ARBOL_BIBLIOTECA: Nodo[] = [
  {
    nombre: "01 DIVISIÓN (una carpeta por división)",
    tono: "text-sky-600 dark:text-sky-400",
    hijos: [
      {
        nombre: "Videos",
        icono: Film,
        hijos: [
          { nombre: "RAW (S-Log)", nota: "Maquinaria · Personal · Producto (→ nombre del producto) · Planta → AAAA → MM MES" },
          { nombre: "Editados", nota: "Maquinaria · Personal · Producto (→ nombre del producto) · Planta → AAAA → MM MES" },
        ],
      },
      {
        nombre: "Fotos",
        icono: ImageIcon,
        hijos: [
          { nombre: "RAW", nota: "tema (Producto → nombre del producto) → año → mes" },
          { nombre: "Editadas", nota: "tema (Producto → nombre del producto) → año → mes" },
        ],
      },
      { nombre: "Diseños", icono: Palette, nota: "año → mes" },
      { nombre: "Documentos", icono: FileText, nota: "año → mes" },
    ],
  },
  {
    nombre: "Catálogo",
    tono: "text-pink-600 dark:text-pink-400",
    nota: "fotos de producto de todas las divisiones",
    hijos: [{ nombre: "<División>", hijos: [{ nombre: "<Producto>", icono: ImageIcon, nota: "sin año/mes" }] }],
  },
];

const ARBOL_AV_CONTROL: Nodo[] = [
  {
    nombre: "<Nombre del proyecto>",
    tono: "text-orange-600 dark:text-orange-400",
    nota: "Entregables",
    hijos: [
      { nombre: "Videos", icono: Film, nota: "video principal, versión alterna, correcciones" },
      { nombre: "Fotografias", icono: ImageIcon, nota: "galería de fotos y fotos corregidas" },
      { nombre: "Fotografias sin fondo", icono: ImageIcon, nota: "PNG transparentes" },
      { nombre: "Portadas", icono: ImageIcon, nota: "portadas del video (opción 1, 2...)" },
      { nombre: "Diseños", icono: Palette, nota: "archivos de diseño gráfico" },
      { nombre: "Guion", icono: FileText, nota: "guion en PDF" },
      { nombre: "Material de apoyo", icono: FolderOpen, nota: "brief, referencias, footage" },
    ],
  },
  {
    nombre: "<Nombre de la marca>",
    tono: "text-violet-600 dark:text-violet-400",
    nota: "Marcas",
    hijos: [
      { nombre: "Logos", icono: ImageIcon },
      { nombre: "Manual", icono: FileText },
      { nombre: "Tipografia", icono: FileText },
    ],
  },
  { nombre: "Sistema", icono: Settings2, nota: "foto de la frase del día (Inicio)" },
  { nombre: "Sin proyecto", nota: "entregables que no tienen proyecto asignado" },
];

const QUE_VA_DONDE: { accion: string; ruta: string }[] = [
  { accion: "Subir video de un entregable", ruta: "AV Control / Proyecto / Videos" },
  { accion: "Subir fotos de un entregable", ruta: "AV Control / Proyecto / Fotografias" },
  { accion: "Subir portada del video", ruta: "AV Control / Proyecto / Portadas" },
  { accion: "Subir diseño", ruta: "AV Control / Proyecto / Diseños" },
  { accion: "Guion PDF / Material de apoyo", ruta: "AV Control / Proyecto / Guion · Material de apoyo" },
  { accion: "Logo, manual o tipografía de una marca", ruta: "AV Control / Marca / Logos · Manual · Tipografia" },
  { accion: "Subir material en Biblioteca", ruta: "División / Tipo / RAW-Editado / Tema [/ Producto] / Año / Mes" },
  { accion: "Subir fotos para catálogo", ruta: "Catálogo / División / Producto" },
  { accion: "Subir estando dentro de una carpeta", ruta: "Esa misma carpeta" },
];

function Rama({ nodo, nivel = 0 }: { nodo: Nodo; nivel?: number }) {
  const Icono = nodo.icono ?? Folder;
  return (
    <li className={cn(nivel > 0 && "border-l border-border pl-3")}>
      <div className="flex items-start gap-1.5 py-0.5">
        <Icono className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", nodo.tono ?? "text-muted-foreground")} />
        <div className="min-w-0 text-xs">
          <span className={cn("font-medium text-text-primary", nodo.tono)}>{nodo.nombre}</span>
          {nodo.nota && <span className="ml-1.5 text-muted-foreground">{nodo.nota}</span>}
        </div>
      </div>
      {nodo.hijos && (
        <ul className="ml-1.5 space-y-0.5">
          {nodo.hijos.map((h) => (
            <Rama key={h.nombre} nodo={h} nivel={nivel + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Caja({
  titulo,
  subtitulo,
  icono: Icono,
  color,
  href,
  children,
}: {
  titulo: string;
  subtitulo: string;
  icono: LucideIcon;
  color: string;
  href?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card">
      <div className={cn("flex items-center gap-2 rounded-t-xl px-3 py-2.5", color)}>
        <Icono className="h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">{titulo}</p>
          <p className="text-[11px] leading-tight opacity-80">{subtitulo}</p>
        </div>
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-7 gap-1 bg-white/80 px-2 text-xs text-black")}
          >
            <ExternalLink className="h-3 w-3" /> Abrir
          </a>
        )}
      </div>
      <div className="flex-1 p-3">{children}</div>
    </div>
  );
}

export function MapaAlmacenamiento() {
  const info = useQuery({ queryKey: ["biblioteca", "info"], queryFn: obtenerInfoBiblioteca, staleTime: 10 * 60 * 1000 });
  const raizUrl = info.data?.raizUrl;
  const avControlUrl = info.data?.proyectosId ? `https://drive.google.com/drive/folders/${info.data.proyectosId}` : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDrive className="h-5 w-5" /> Dónde se guarda el material
        </CardTitle>
        <CardDescription>
          Todo archivo que se sube en la app queda en el Drive central de la empresa (no en el Drive de quien lo sube). Los
          datos (estados, comentarios, fechas, guiones escritos) viven en la base de datos.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Esquema general */}
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl bg-bg-secondary/50 p-3 text-xs">
          <span className="rounded-full bg-card px-3 py-1 font-medium ring-1 ring-border">App AV Control</span>
          <span className="text-muted-foreground">sube a</span>
          <span className="rounded-full bg-sky-100 px-3 py-1 font-semibold text-sky-800 dark:bg-sky-400/15 dark:text-sky-300">
            Drive central · Biblioteca
          </span>
          <span className="text-muted-foreground">y guarda datos en</span>
          <span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
            Base de datos
          </span>
        </div>

        <div className="grid gap-3 lg:grid-cols-3">
          <Caja
            titulo="Biblioteca"
            subtitulo="Material por división (sección Biblioteca)"
            icono={HardDrive}
            color="bg-sky-50 text-sky-900 dark:bg-sky-400/10 dark:text-sky-200"
            href={raizUrl}
          >
            <ul className="space-y-1">
              {ARBOL_BIBLIOTECA.map((n) => (
                <Rama key={n.nombre} nodo={n} />
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-muted-foreground">
              "Ordenar toda la biblioteca" acomoda aquí lo que esté suelto.
            </p>
          </Caja>

          <Caja
            titulo="AV Control"
            subtitulo="Dentro de Biblioteca · entregables y marcas"
            icono={FolderOpen}
            color="bg-orange-50 text-orange-900 dark:bg-orange-400/10 dark:text-orange-200"
            href={avControlUrl}
          >
            <ul className="space-y-1">
              {ARBOL_AV_CONTROL.map((n) => (
                <Rama key={n.nombre} nodo={n} />
              ))}
            </ul>
          </Caja>

          <Caja
            titulo="Base de datos"
            subtitulo="Datos, no archivos"
            icono={Database}
            color="bg-emerald-50 text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-200"
          >
            <ul className="space-y-1.5 text-xs">
              {[
                ["Entregables", "estado, fechas, responsable, links a Drive"],
                ["Observaciones", "comentarios con minuto, quién y cuándo"],
                ["Guiones", "texto, versiones y aprobación"],
                ["Proyectos y marcas", "nombres, colores, links"],
                ["Grabaciones y salidas", "agenda, modelos, lugar"],
                ["Requisiciones", "solicitudes y su estado"],
                ["Usuarios", "roles y accesos"],
              ].map(([t, d]) => (
                <li key={t} className="flex gap-1.5">
                  <Database className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    <span className="font-medium text-text-primary">{t}</span>{" "}
                    <span className="text-muted-foreground">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Caja>
        </div>

        <div className="overflow-hidden rounded-xl border border-border">
          <p className="border-b border-border bg-bg-secondary/50 px-3 py-2 text-xs font-semibold">Qué va a dónde</p>
          <ul className="divide-y divide-border text-xs">
            {QUE_VA_DONDE.map((f) => (
              <li key={f.accion} className="grid grid-cols-1 gap-0.5 px-3 py-2 sm:grid-cols-[1fr_1.4fr] sm:gap-3">
                <span className="text-text-primary">{f.accion}</span>
                <span className="font-mono text-[11px] text-muted-foreground">{f.ruta}</span>
              </li>
            ))}
          </ul>
        </div>
        {info.isError && (
          <p className="text-xs text-muted-foreground">No se pudieron cargar los links directos a Drive; el mapa sigue siendo válido.</p>
        )}
      </CardContent>
    </Card>
  );
}
