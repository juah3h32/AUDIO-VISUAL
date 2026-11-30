import { esModoDemo } from "@/lib/modoDemo";
import { apiFetch } from "@/lib/apiClient";
import type { Invitacion } from "@/types";

export interface CodigoActivacion {
  codigo: string;
  codigoExpira: string;
}

const CODIGO_DEMO: CodigoActivacion = { codigo: "DEMO2345", codigoExpira: new Date(Date.now() + 72 * 3600_000).toISOString() };

/** Devuelve el codigo de activacion — se muestra UNA vez al admin para que se lo pase a la persona. */
export async function crearInvitacion(
  data: Omit<Invitacion, "creadoEn" | "creadoPorId" | "codigoExpira">
): Promise<CodigoActivacion> {
  if (esModoDemo) return CODIGO_DEMO;
  return apiFetch<CodigoActivacion>("/api/db/usuarios?sub=invitaciones", { method: "POST", body: JSON.stringify(data) });
}

export async function eliminarInvitacion(correo: string) {
  if (esModoDemo) return;
  await apiFetch(`/api/db/usuarios?sub=invitaciones&correo=${encodeURIComponent(correo)}`, { method: "DELETE" });
}
