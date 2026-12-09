import { aFecha, inicioDeSemana } from "@/lib/periodo";
import type { Entregable, Requisicion } from "@/types";

// Incluye sabado: tambien es dia de trabajo (se sube material ese dia), no solo Lun-Vie.
const DIAS_SEMANA = ["Lun", "Mar", "Mie", "Jue", "Vie", "Sab"];

/** El colaborador ya hizo su parte en cuanto sube el material — sin importar si despues
 * community lo aprueba directo, pide cambios ("correcciones") o lo aprueba/entrega. Mientras
 * haya un video/archivo cargado (urlRevision o urlFinal), ya se entrego — pendiente/en_proceso
 * son los unicos estados donde de verdad todavia no hay nada subido. */
export function yaEntregoMaterial(e: Entregable): boolean {
  // Mismo criterio que `yaSeEntrego` (periodo.ts): subir/enviar una vez = cumplida, aunque luego
  // pidan cambios. Antes fotos y diseños subidos no contaban y salian como atrasados.
  return (
    Boolean(e.urlRevision || e.urlFinal || e.fechaEnviado) ||
    ["en_revision", "correcciones", "aprobado", "entregado"].includes(e.estado) ||
    (e.fotos?.length ?? 0) > 0 ||
    (e.archivosDiseno?.length ?? 0) > 0
  );
}

/** Atrasado = ya paso el DIA COMPLETO de la fecha compromiso sin que se haya entregado material —
 * una tarea con compromiso HOY no cuenta como atrasada hasta que el dia termine (medianoche),
 * aunque ya sean las 11pm de ese mismo dia. Comparar directo `fechaCompromiso < ahora` marcaba
 * atrasado desde la medianoche del dia en que se creo, sin darle chance a cumplirla ese mismo
 * dia. Mismo criterio que ya usa `cargaDeTrabajo()` en rendimiento.ts (sumar un dia antes de
 * comparar), centralizado aqui para no repetir el calculo en cada pantalla. */
export function estaAtrasado(e: Entregable, ahora: Date = new Date()): boolean {
  if (!e.fechaCompromiso || yaEntregoMaterial(e)) return false;
  const limite = aFecha(e.fechaCompromiso);
  limite.setDate(limite.getDate() + 1);
  return ahora >= limite;
}

/** Fecha real de cuando se entrego el material — si todavia no hay fechaEntregado/fechaAprobado
 * (ej. recien subido, en revision) usa creadoEn como mejor aproximacion disponible. `creadoEn`
 * se escribe con `serverTimestamp()` — al leerlo de vuelta es un Timestamp de Firestore, NO un
 * string (a diferencia de fechaEntregado/fechaAprobado, que siempre se guardan como ISO) asi que
 * hay que normalizarlo con `aFecha()` antes de poder hacer `.slice()` sobre el resultado. */
export function fechaDeEntrega(e: Entregable): string | undefined {
  // Prioridad: cuando se subio el material (lo que hizo el colaborador) > aprobado > entregado.
  if (e.fechaEnviado) return e.fechaEnviado;
  if (e.fechaAprobado) return e.fechaAprobado;
  if (e.fechaEntregado) return e.fechaEntregado;
  return yaEntregoMaterial(e) ? aFecha(e.creadoEn).toISOString() : undefined;
}

function mismoDia(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Entregas y requisiciones reales por dia (Lun-Vie) de la semana de `ahora` — compartido entre
 * DashboardPage y ReportesPage para no duplicar el calculo. Nunca sale vacio (son 5 dias fijos). */
export function produccionSemanal(
  entregables: Entregable[],
  requisiciones: Requisicion[],
  ahora: Date = new Date()
): { dia: string; entregados: number; solicitudes: number }[] {
  const inicioSemana = inicioDeSemana(ahora);
  return DIAS_SEMANA.map((dia, i) => {
    const fechaDia = new Date(inicioSemana);
    fechaDia.setDate(fechaDia.getDate() + i);
    return {
      dia,
      entregados: entregables.filter((e) => {
        const fecha = fechaDeEntrega(e);
        return fecha && mismoDia(aFecha(fecha), fechaDia);
      }).length,
      solicitudes: requisiciones.filter((r) => mismoDia(aFecha(r.creadoEn), fechaDia)).length,
    };
  });
}

/** Agrupa entregables "cumplidos" (material ya entregado — en revision, aprobado o entregado)
 * por mes real. Compartido entre DashboardPage y ReportesPage para no duplicar el calculo. */
export function cumplidosPorMes(entregables: Entregable[]): { mes: string; total: number }[] {
  const mapa = new Map<string, number>();
  entregables.forEach((e) => {
    if (!yaEntregoMaterial(e)) return;
    const fecha = fechaDeEntrega(e);
    if (!fecha) return;
    const clave = fecha.slice(0, 7); // "2026-10"
    mapa.set(clave, (mapa.get(clave) ?? 0) + 1);
  });
  return [...mapa.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([clave, total]) => ({
      mes: new Date(`${clave}-02T00:00:00`).toLocaleDateString("es-MX", { month: "short" }),
      total,
    }));
}

/** Para cuando todavia no hay ni un solo cumplido — sin esto la grafica desaparecia por
 * completo (array vacio) en vez de mostrar su estructura (ejes, meses) para ver el diseño. */
export function mesesVacios(cantidad: number, ahora: Date = new Date()): { mes: string; total: number }[] {
  const meses: { mes: string; total: number }[] = [];
  for (let i = cantidad - 1; i >= 0; i--) {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 2);
    meses.push({ mes: d.toLocaleDateString("es-MX", { month: "short" }), total: 0 });
  }
  return meses;
}
