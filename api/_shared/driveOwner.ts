import { OAuth2Client } from "google-auth-library";

/**
 * Token de la cuenta central de Drive (OAuth con refresh token, scope `drive` completo — ver
 * `api/drive-authorize.ts`). Misma logica que `api/drive-upload-session.ts`; esa copia se deja
 * como esta para no tocar el flujo de entregables.
 */
let cache: { token: string; vence: number } | null = null;

export async function tokenPropietarioDrive(): Promise<string> {
  if (cache && cache.vence > Date.now() + 60_000) return cache.token;

  const clientId = process.env.GOOGLE_DRIVE_OWNER_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_OWNER_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_DRIVE_OWNER_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Faltan GOOGLE_DRIVE_OWNER_CLIENT_ID / GOOGLE_DRIVE_OWNER_CLIENT_SECRET / GOOGLE_DRIVE_OWNER_REFRESH_TOKEN."
    );
  }

  const cliente = new OAuth2Client(clientId, clientSecret);
  cliente.setCredentials({ refresh_token: refreshToken });
  const { token } = await cliente.getAccessToken();
  if (!token) throw new Error("Google no entrego token para la cuenta del dueño.");

  cache = { token, vence: Date.now() + 55 * 60 * 1000 };
  return token;
}

/** Params para que files.list/get funcionen tambien si la raiz vive en una Unidad compartida. */
export const TODAS_LAS_UNIDADES = "supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives";

export async function driveGet<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = new Error(`Drive respondio ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

/** Escapa un valor para meterlo entre comillas simples en una query `q` de Drive. */
export function escaparQ(valor: string): string {
  return valor.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}
