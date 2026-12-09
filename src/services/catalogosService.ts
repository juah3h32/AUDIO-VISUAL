import { esModoDemo } from "@/lib/modoDemo";
import { apiFetch } from "@/lib/apiClient";
import type { CodigoActivacion } from "@/services/invitacionesService";
import { DEMO_COLABORADORES, DEMO_EQUIPO_AV, DEMO_SALIDAS, DEMO_USUARIOS } from "@/data/demoData";
import { demoEntregablesActuales } from "@/services/entregablesService";
import type {
  Colaborador,
  Entregable,
  EquipoAV,
  EstadoAutorizacionSalida,
  Planta,
  SalidaGrabacion,
  Usuario,
} from "@/types";

/** Una salida solo se resuelve hacia autorizada o rechazada — nunca "de vuelta a pendiente". */
export type DecisionSalida = Exclude<EstadoAutorizacionSalida, "pendiente">;

export async function listarEntregables(): Promise<Entregable[]> {
  if (esModoDemo) return [...demoEntregablesActuales()];
  return apiFetch<Entregable[]>("/api/db/entregables");
}

/** Solo superadmin/lider: entregables descartados (ya no se subiran). */
export async function listarEntregablesDescartados(): Promise<Entregable[]> {
  if (esModoDemo) return [];
  return apiFetch<Entregable[]>("/api/db/entregables?descartados=1");
}

let demoSalidas: SalidaGrabacion[] = [...DEMO_SALIDAS];

export const listarSalidas = async (): Promise<SalidaGrabacion[]> => {
  if (esModoDemo) {
    return [...demoSalidas].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  }
  return apiFetch<SalidaGrabacion[]>("/api/db/salidas");
};

function siguienteFolioSalidaDemo(): string {
  const nums = demoSalidas.map((s) => parseInt(s.folio.replace("SAL-", ""), 10)).filter((n) => !isNaN(n));
  const max = nums.length ? Math.max(...nums) : 100;
  return `SAL-${max + 1}`;
}

export async function crearSalida(
  data: Omit<SalidaGrabacion, "id" | "folio" | "estadoAutorizacion" | "creadoEn">
): Promise<SalidaGrabacion> {
  if (esModoDemo) {
    const nueva: SalidaGrabacion = {
      ...data,
      id: `s-${Date.now()}`,
      folio: siguienteFolioSalidaDemo(),
      estadoAutorizacion: "pendiente",
      creadoEn: new Date().toISOString(),
    };
    demoSalidas = [nueva, ...demoSalidas];
    return nueva;
  }
  return apiFetch<SalidaGrabacion>("/api/db/salidas", { method: "POST", body: JSON.stringify(data) });
}

let demoPlantas: Planta[] = [];

export async function listarPlantas(): Promise<Planta[]> {
  if (esModoDemo) return [...demoPlantas];
  return apiFetch<Planta[]>("/api/db/plantas");
}

export async function crearPlanta(data: Omit<Planta, "id" | "creadoEn">): Promise<Planta> {
  if (esModoDemo) {
    const nueva: Planta = { ...data, id: `planta-${Date.now()}`, creadoEn: new Date().toISOString() };
    demoPlantas = [nueva, ...demoPlantas];
    return nueva;
  }
  return apiFetch<Planta>("/api/db/plantas", { method: "POST", body: JSON.stringify(data) });
}

export async function autorizarSalida(id: string, estadoAutorizacion: DecisionSalida): Promise<void> {
  if (esModoDemo) {
    demoSalidas = demoSalidas.map((s) => (s.id === id ? { ...s, estadoAutorizacion } : s));
    return;
  }
  await apiFetch(`/api/db/salidas?id=${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ estadoAutorizacion }),
  });
}

export async function actualizarSalida(
  id: string,
  cambios: Partial<Omit<SalidaGrabacion, "id" | "folio" | "creadoEn">>
): Promise<void> {
  if (esModoDemo) {
    demoSalidas = demoSalidas.map((s) => (s.id === id ? { ...s, ...cambios } : s));
    return;
  }
  await apiFetch(`/api/db/salidas?id=${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(cambios),
  });
}

export async function eliminarSalida(id: string): Promise<void> {
  if (esModoDemo) {
    demoSalidas = demoSalidas.filter((s) => s.id !== id);
    return;
  }
  await apiFetch(`/api/db/salidas?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

export const listarEquipoAV = async (): Promise<EquipoAV[]> => {
  if (esModoDemo) return [...DEMO_EQUIPO_AV];
  return apiFetch<EquipoAV[]>("/api/db/equipo?tipo=equipo_av");
};

export const listarUsuarios = async (): Promise<Usuario[]> => {
  if (esModoDemo) return [...DEMO_USUARIOS];
  return apiFetch<Usuario[]>("/api/db/usuarios");
};

let demoColaboradores: Colaborador[] = [...DEMO_COLABORADORES];

export const listarColaboradores = async (): Promise<Colaborador[]> => {
  if (esModoDemo) return [...demoColaboradores];
  return apiFetch<Colaborador[]>("/api/db/equipo");
};

/** No existia ninguna forma de dar de alta un colaborador — por eso la carga del equipo en
 * Inicio/Equipo se quedaba siempre en 0 en cuentas reales (la coleccion "colaboradores" nunca
 * se llenaba, a diferencia de modo demo que trae datos de muestra fijos). */
export async function crearColaborador(
  data: Omit<Colaborador, "id" | "tareasPendientes" | "cargaEstimada" | "cargaReal" | "proyectosAsignados">
): Promise<Colaborador> {
  const nuevo = { ...data, tareasPendientes: 0, cargaEstimada: 0, cargaReal: 0, proyectosAsignados: [] };
  if (esModoDemo) {
    const conId: Colaborador = { ...nuevo, id: `col-${Date.now()}` };
    demoColaboradores = [conId, ...demoColaboradores];
    return conId;
  }
  return apiFetch<Colaborador>("/api/db/equipo", { method: "POST", body: JSON.stringify(nuevo) });
}

export async function actualizarGestorRequisiciones(
  usuarioId: string,
  gestorRequisiciones: Usuario["gestorRequisiciones"]
) {
  if (esModoDemo) return;
  await apiFetch(`/api/db/usuarios?id=${encodeURIComponent(usuarioId)}`, {
    method: "PATCH",
    body: JSON.stringify({ gestorRequisiciones }),
  });
}

/** Especialidades/puesto que el lider asigna en Equipo. Cuenta real -> "usuarios" (lo que lee
 * todo el sistema); externo sin cuenta -> su registro en "colaboradores". */
export async function actualizarPerfilColaborador(
  colaborador: Pick<Colaborador, "id" | "tieneCuenta">,
  cambios: { especialidades: string[]; puesto: string }
) {
  if (esModoDemo) {
    if (colaborador.tieneCuenta) {
      const i = DEMO_USUARIOS.findIndex((u) => u.id === colaborador.id);
      if (i >= 0) DEMO_USUARIOS[i] = { ...DEMO_USUARIOS[i], ...cambios };
    } else {
      demoColaboradores = demoColaboradores.map((c) => (c.id === colaborador.id ? { ...c, ...cambios } : c));
    }
    return;
  }
  const params = new URLSearchParams({ tipo: "perfil", id: colaborador.id, tieneCuenta: colaborador.tieneCuenta ? "1" : "0" });
  await apiFetch(`/api/db/equipo?${params.toString()}`, { method: "PATCH", body: JSON.stringify(cambios) });
}

export async function actualizarRolUsuario(usuarioId: string, rol: Usuario["rol"]) {
  if (esModoDemo) return;
  await apiFetch(`/api/db/usuarios?id=${encodeURIComponent(usuarioId)}`, {
    method: "PATCH",
    body: JSON.stringify({ rol }),
  });
}

/** No hay "olvide mi contraseña" con correo (no hay servicio de envio configurado) — en su lugar
 * un admin reinicia la cuenta a "pendiente de activar" y recibe un codigo de un solo uso que le
 * pasa a la persona: entra a login con su correo + codigo y crea una contraseña nueva, sin perder
 * rol ni historial. Cierra todas sus sesiones abiertas. */
export async function reiniciarPasswordUsuario(usuarioId: string): Promise<CodigoActivacion> {
  if (esModoDemo) return { codigo: "DEMO2345", codigoExpira: new Date(Date.now() + 72 * 3600_000).toISOString() };
  return apiFetch<CodigoActivacion>(`/api/db/usuarios?id=${encodeURIComponent(usuarioId)}&action=reiniciar-password`, {
    method: "PATCH",
  });
}

export interface PendientesUsuario {
  entregables: number;
  proyectos: number;
  guiones: number;
  salidas: number;
  equipo: number;
  requisiciones: number;
  total: number;
}

/** Trabajo ABIERTO a nombre de la persona (lo cerrado se queda con ella como historial). */
export async function contarPendientesUsuario(usuarioId: string): Promise<PendientesUsuario> {
  if (esModoDemo) return { entregables: 0, proyectos: 0, guiones: 0, salidas: 0, equipo: 0, requisiciones: 0, total: 0 };
  return apiFetch<PendientesUsuario>(`/api/db/usuarios?id=${encodeURIComponent(usuarioId)}&action=pendientes`);
}

/** Desactiva (no borra): ya no entra, se cierran sus sesiones y su trabajo abierto pasa a
 * `reasignarA`. Historial y comentarios se conservan. Reversible con `reactivarUsuario`. */
export async function desactivarUsuario(usuarioId: string, reasignarA?: string): Promise<void> {
  if (esModoDemo) return;
  const params = new URLSearchParams({ id: usuarioId });
  if (reasignarA) params.set("reasignarA", reasignarA);
  await apiFetch(`/api/db/usuarios?${params.toString()}`, { method: "DELETE" });
}

export async function reactivarUsuario(usuarioId: string): Promise<void> {
  if (esModoDemo) return;
  await apiFetch(`/api/db/usuarios?id=${encodeURIComponent(usuarioId)}`, {
    method: "PATCH",
    body: JSON.stringify({ activo: true }),
  });
}
