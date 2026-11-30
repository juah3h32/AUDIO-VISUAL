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

// Seguridad de cuentas (2026-11-30):
// - codigo de activacion de un solo uso (invitaciones y "reiniciar contraseña") — antes cualquiera
//   que supiera el correo podia crear la contraseña primero que el dueño.
// - sesion_version: al desactivar/reiniciar se incrementa y las cookies viejas dejan de valer.
// Todo es ADD COLUMN (no destructivo) e idempotente. La OLD app ignora estas columnas, asi que se
// puede correr ANTES del deploy.
const columnas = [
  "ALTER TABLE usuarios ADD COLUMN codigo_activacion_hash TEXT",
  "ALTER TABLE usuarios ADD COLUMN codigo_activacion_expira TEXT",
  "ALTER TABLE usuarios ADD COLUMN sesion_version INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE usuarios ADD COLUMN desactivado_en TEXT",
  "ALTER TABLE invitaciones ADD COLUMN codigo_hash TEXT",
  "ALTER TABLE invitaciones ADD COLUMN codigo_expira TEXT",
];

for (const sql of columnas) {
  try {
    await client.execute(sql);
    console.log("OK:", sql);
  } catch (err) {
    if (String(err.message ?? err).includes("duplicate column")) console.log("Ya existia:", sql);
    else throw err;
  }
}

// Invitaciones cuyo correo YA tiene cuenta: sobraban (activar no las borraba) y dejaban que una
// cuenta eliminada se volviera a crear sola con su rol viejo.
const sobrantes = await client.execute("SELECT correo FROM invitaciones WHERE correo IN (SELECT correo FROM usuarios)");
console.log(`Invitaciones sobrantes (ya activadas): ${sobrantes.rows.length}`);
if (!process.argv.includes("--dry-run")) {
  await client.execute("DELETE FROM invitaciones WHERE correo IN (SELECT correo FROM usuarios)");
  console.log("OK: invitaciones sobrantes borradas.");
}
