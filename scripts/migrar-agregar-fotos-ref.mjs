import { createClient } from "@libsql/client";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { config } from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: join(__dirname, "..", ".env.local") });

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

// Observaciones de fotografia amarradas a la FOTO (su URL), no a su numero en la galeria — antes
// "Foto 3" quedaba apuntando a otra foto al borrar/reordenar. ADD COLUMN sin default no toca
// filas existentes. Idempotente.
try {
  await client.execute("ALTER TABLE entregables_comentarios ADD COLUMN fotos_ref TEXT;");
  console.log("OK: columna fotos_ref agregada a entregables_comentarios.");
} catch (err) {
  if (String(err.message ?? err).includes("duplicate column")) {
    console.log("OK: columna fotos_ref ya existia, nada que hacer.");
  } else {
    throw err;
  }
}
