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

// Revisores por proyecto (JSON de uids). La community solo ve entregables/guiones de los
// proyectos donde esta asignada. ADD COLUMN sin default no toca filas existentes. Idempotente.
try {
  await client.execute("ALTER TABLE proyectos ADD COLUMN revisores_ids TEXT;");
  console.log("OK: columna revisores_ids agregada a proyectos.");
} catch (err) {
  if (String(err.message ?? err).includes("duplicate column")) {
    console.log("OK: columna revisores_ids ya existia, nada que hacer.");
  } else {
    throw err;
  }
}
