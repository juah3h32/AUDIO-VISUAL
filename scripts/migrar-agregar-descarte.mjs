import { createClient } from "@libsql/client";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { config } from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: join(__dirname, "..", ".env.local") });
const client = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

// Descartar entregable (ya no se subira) sin borrarlo. Idempotente.
for (const col of ["descartado_en", "motivo_descarte"]) {
  try {
    await client.execute(`ALTER TABLE entregables ADD COLUMN ${col} TEXT;`);
    console.log(`OK: ${col} agregada.`);
  } catch (err) {
    if (String(err.message ?? err).includes("duplicate column")) console.log(`OK: ${col} ya existia.`);
    else throw err;
  }
}
