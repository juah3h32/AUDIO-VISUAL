// Carga los manuales de identidad de /Users/usuario/Documents/MANUALES a Marcas:
// sube logos/PDF/.ai a Drive (cuenta central, misma estructura que la app:
// AV Control/<marca>/Logos|Manual|Otros), los comparte por link y escribe marcas/assets_marca en
// Turso. Idempotente: no vuelve a subir un archivo que la marca ya tiene (mismo nombre).
// Uso: node scripts/cargar-manuales-marca.mjs [--dry-run]
import { createClient } from "@libsql/client";
import { OAuth2Client } from "google-auth-library";
import { readFileSync, statSync } from "node:fs";
import { basename, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { config } from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: join(__dirname, "..", ".env.local") });
const DRY = process.argv.includes("--dry-run");
const BASE = "/Users/usuario/Documents/MANUALES";

const MARCAS = [
  {
    nombre: "GRUPO ORTIZ",
    descripcion:
      "Desde 1959. Cultura de innovacion, creatividad, amor, integridad y excelencia. Morganite solo en mayusculas para titulos; Helony para textos largos.",
    colores: ["#FB670B", "#262626", "#535353", "#C5C5C5", "#FFFFFF"],
    tipografia: "Morganite ExtraBold (titulos) / Helony (textos)",
    archivos: [{ ruta: "GO/MANUAL DE MARCA_GO_V3 2.pdf", tipo: "pdf" }],
  },
  {
    nombre: "HOTEL PUNTA GALERÍA",
    descripcion: "Hotel Punta Galeria — cafeteria, restaurante y bar.",
    colores: ["#838C2F", "#626C1F", "#323F48", "#236D00", "#E5E0D8", "#C7B7A4"],
    tipografia: "Brisbane Semibold (encabezados) / Salford Sans (textos)",
    archivos: [
      { ruta: "HOTEL/Hotel PuntaGalería.png", tipo: "logo" },
      { ruta: "HOTEL/Hotel PuntaGalería Positivo.png", tipo: "logo" },
      { ruta: "HOTEL/Hotel PuntaGalería negativo.png", tipo: "logo" },
      { ruta: "HOTEL/Hotel PuntaGalería Verde.png", tipo: "logo" },
      { ruta: "HOTEL/Hotel PuntaGalería Azul.png", tipo: "logo" },
      { ruta: "HOTEL/Hotel PuntaGalería Caféteria-Restaurant-Bar.png", tipo: "logo" },
      { ruta: "HOTEL/AI/edit logo.ai", tipo: "otro" },
      { ruta: "HOTEL/Manual de marca HPG.pdf", tipo: "pdf" },
    ],
  },
  {
    nombre: "ICHIGO",
    descripcion: "Ichigo — manual de identidad.",
    colores: ["#FFD72E", "#236D2D", "#282828"],
    tipografia: "ITC Avant Garde Bold (encabezados) / ITC Avant Garde Book (textos)",
    archivos: [
      { ruta: "ICHIGO/Logo Ichigo 1.png", tipo: "logo" },
      { ruta: "ICHIGO/Logo Ichigo 2.png", tipo: "logo" },
      { ruta: "ICHIGO/Logo Ichigo negro.png", tipo: "logo" },
      { ruta: "ICHIGO/Logo Ichigo blanco.png", tipo: "logo" },
      { ruta: "ICHIGO/Icono Ichigo.png", tipo: "logo" },
      { ruta: "ICHIGO/Icono Ichigo negro.png", tipo: "logo" },
      { ruta: "ICHIGO/Icono Ichigo blanco.png", tipo: "logo" },
      { ruta: "ICHIGO/Ichigo - Manual de identidad.pdf", tipo: "pdf" },
    ],
  },
  {
    nombre: "PLAZA MADERO",
    descripcion: "El epicentro de la tecnologia.",
    colores: ["#D6B78D", "#7C90E5", "#222524", "#F5F7F0", "#CCFF50", "#9B8B78"],
    tipografia: "Menseal Regular (logo) / Articulat CF Regular (slogan)",
    archivos: [
      { ruta: "PLAZA MADERO/01.png", tipo: "logo" },
      { ruta: "PLAZA MADERO/02.png", tipo: "logo" },
      { ruta: "PLAZA MADERO/03.png", tipo: "logo" },
      { ruta: "PLAZA MADERO/04.png", tipo: "logo" },
      { ruta: "PLAZA MADERO/Identidad.pdf", tipo: "pdf" },
    ],
  },
  {
    nombre: "TODO PAL CAMPO",
    descripcion: "Todo Pal Campo — logos (sin manual PDF).",
    colores: ["#236D2D", "#FFD72E"],
    tipografia: null,
    archivos: [
      { ruta: "TODO PAL CAMPO/Fichas (4).png", tipo: "logo" },
      { ruta: "TODO PAL CAMPO/Logo TPC Verde.png", tipo: "logo" },
      { ruta: "TODO PAL CAMPO/Logo TPC Amarillo.png", tipo: "logo" },
    ],
  },
];

const SUBCARPETA = { logo: "Logos", pdf: "Manual", otro: "Otros" };
const MIME = { png: "image/png", pdf: "application/pdf", ai: "application/postscript" };

const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

async function token() {
  const c = new OAuth2Client(process.env.GOOGLE_DRIVE_OWNER_CLIENT_ID, process.env.GOOGLE_DRIVE_OWNER_CLIENT_SECRET);
  c.setCredentials({ refresh_token: process.env.GOOGLE_DRIVE_OWNER_REFRESH_TOKEN });
  const { token: t } = await c.getAccessToken();
  if (!t) throw new Error("Sin token de Drive (cuenta central).");
  return t;
}

async function carpeta(nombre, padre, t) {
  const q = [
    `name='${nombre.replace(/'/g, "\\'")}'`,
    "mimeType='application/vnd.google-apps.folder'",
    "trashed=false",
    padre ? `'${padre}' in parents` : "'root' in parents",
  ].join(" and ");
  const r = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives`,
    { headers: { Authorization: `Bearer ${t}` } }
  );
  if (!r.ok) throw new Error(`buscar carpeta ${nombre}: ${r.status}`);
  const id = (await r.json()).files?.[0]?.id;
  if (id) return id;
  const c = await fetch("https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true", {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: nombre, mimeType: "application/vnd.google-apps.folder", ...(padre ? { parents: [padre] } : {}) }),
  });
  if (!c.ok) throw new Error(`crear carpeta ${nombre}: ${c.status}`);
  return (await c.json()).id;
}

async function subir(ruta, nombreDrive, padre, t) {
  const ext = ruta.split(".").pop().toLowerCase();
  const tipoMime = MIME[ext] ?? "application/octet-stream";
  const bytes = readFileSync(ruta);
  const s = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id&supportsAllDrives=true", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${t}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": tipoMime,
      "X-Upload-Content-Length": String(bytes.length),
    },
    body: JSON.stringify({ name: nombreDrive, parents: [padre], mimeType: tipoMime }),
  });
  if (!s.ok) throw new Error(`sesion ${nombreDrive}: ${s.status} ${await s.text()}`);
  const url = s.headers.get("location");
  const up = await fetch(url, { method: "PUT", headers: { "Content-Length": String(bytes.length), "Content-Type": tipoMime }, body: bytes });
  if (!up.ok) throw new Error(`subida ${nombreDrive}: ${up.status} ${await up.text()}`);
  const { id } = await up.json();
  const p = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/permissions?supportsAllDrives=true`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
  });
  if (!p.ok) console.warn(`  ! no se pudo compartir ${nombreDrive}: ${p.status}`);
  return id;
}

const t = DRY ? null : await token();
const raiz = DRY ? null : await carpeta("AV Control", process.env.BIBLIOTECA_DRIVE_FOLDER_ID?.trim() || null, t);
const ahora = new Date().toISOString();

for (const m of MARCAS) {
  const ex = await db.execute({ sql: "SELECT id FROM marcas WHERE upper(nombre) = upper(?)", args: [m.nombre] });
  let marcaId = ex.rows[0]?.id ? String(ex.rows[0].id) : null;
  console.log(`\n== ${m.nombre} ${marcaId ? "(existe, se actualiza)" : "(nueva)"}`);
  if (!DRY) {
    if (marcaId) {
      await db.execute({
        sql: "UPDATE marcas SET descripcion = ?, colores = ?, tipografia = COALESCE(?, tipografia), actualizado_en = ? WHERE id = ?",
        args: [m.descripcion, JSON.stringify(m.colores), m.tipografia, ahora, marcaId],
      });
    } else {
      marcaId = randomUUID();
      await db.execute({
        sql: "INSERT INTO marcas (id, nombre, descripcion, colores, tipografia, manual_url, creado_en, actualizado_en) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)",
        args: [marcaId, m.nombre, m.descripcion, JSON.stringify(m.colores), m.tipografia, ahora, ahora],
      });
    }
  }
  const yaTiene = marcaId
    ? new Set((await db.execute({ sql: "SELECT nombre FROM assets_marca WHERE marca_id = ?", args: [marcaId] })).rows.map((r) => String(r.nombre)))
    : new Set();
  const carpetaMarca = DRY ? null : await carpeta(m.nombre, raiz, t);
  for (const a of m.archivos) {
    const ruta = join(BASE, a.ruta);
    const nombre = basename(ruta);
    const mb = (statSync(ruta).size / 1048576).toFixed(1);
    if (yaTiene.has(nombre)) {
      console.log(`  = ya estaba: ${nombre}`);
      continue;
    }
    console.log(`  + ${a.tipo}: ${nombre} (${mb} MB)`);
    if (DRY) continue;
    const sub = await carpeta(SUBCARPETA[a.tipo], carpetaMarca, t);
    const id = await subir(ruta, a.tipo === "pdf" ? `${m.nombre} - Manual de identidad.pdf` : nombre, sub, t);
    const url = `https://drive.google.com/file/d/${id}/view`;
    await db.execute({
      sql: "INSERT INTO assets_marca (id, marca_id, tipo, nombre, url, file_id) VALUES (?, ?, ?, ?, ?, ?)",
      args: [id, marcaId, a.tipo, nombre, url, id],
    });
    if (a.tipo === "pdf") {
      await db.execute({ sql: "UPDATE marcas SET manual_url = ? WHERE id = ?", args: [url, marcaId] });
    }
    console.log(`    ok ${id}`);
  }
}
console.log("\nListo.");
