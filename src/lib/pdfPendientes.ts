import { jsPDF } from "jspdf";

export type TonoEstado = "pendiente" | "en_proceso" | "en_revision" | "correcciones";

export interface FilaPendiente {
  num: number;
  nombre: string;
  proyecto: string;
  tipo: string;
  responsable: string;
  prioridad: string;
  /** true = critica/alta, se resalta. */
  prioridadAlta: boolean;
  estado: string;
  tonoEstado: TonoEstado;
  /** Fecha de entrega ya formateada. */
  fecha: string;
  /** Dias que faltan (+) o de retraso (-); null = sin fecha. */
  d: number | null;
  /** Ya se subio material y espera revision: NO cuenta como atrasado, es tema de revision. */
  entregado: boolean;
  /** Le pidieron correcciones: vuelve a ser trabajo del responsable, pero no cuenta como atrasado
   * (la entrega original ya se hizo). */
  correccion: boolean;
  /** Dia en que se pidieron las correcciones, ya formateado (ej. "15 dic"). */
  fechaCorreccion?: string;
}

/** Salida a grabar/visita programada (pendiente = de hoy en adelante, no rechazada). */
export interface SalidaPdf {
  /** Ej. "lun 15 dic" */
  fecha: string;
  /** Dias que faltan (0 = hoy). */
  d: number;
  hora: string;
  jornada: string;
  lugar: string;
  actividad: string;
  personal: string;
  autorizada: boolean;
}

export interface DatosPdfPendientes {
  filas: FilaPendiente[];
  /** undefined = no se pidieron salidas en el reporte. */
  salidas?: SalidaPdf[];
  /** Ej. "Esta semana · 14 – 20 dic 2026" */
  periodoTxt: string;
  /** Ej. "Todos los responsables · incluye atrasados" */
  filtroTxt: string;
  fechaGen: string;
}

type RGB = [number, number, number];

// Paleta de la app (DESIGN_SYSTEM.md): negro + verde lima, grises suaves.
const C = {
  texto: [17, 24, 39] as RGB,
  gris: [107, 114, 128] as RGB,
  grisClaro: [156, 163, 175] as RGB,
  borde: [229, 231, 235] as RGB,
  panel: [246, 248, 251] as RGB,
  lima: [193, 235, 31] as RGB,
  negro: [0, 0, 0] as RGB,
  rojo: [220, 38, 38] as RGB,
  rojoFondo: [254, 242, 242] as RGB,
};

/** [fondo, texto] de cada pastilla. */
const PILL_ESTADO: Record<TonoEstado, [RGB, RGB]> = {
  pendiente: [[243, 244, 246], [75, 85, 99]],
  en_proceso: [[219, 234, 254], [29, 78, 216]],
  en_revision: [[254, 243, 199], [180, 83, 9]],
  correcciones: [[254, 226, 226], [185, 28, 28]],
};

function pillSituacion({ d, entregado, correccion, fechaCorreccion }: Pick<FilaPendiente, "d" | "entregado" | "correccion" | "fechaCorreccion">): [RGB, RGB, string] {
  if (correccion) return [[252, 231, 243], [190, 24, 93], fechaCorreccion ? `Corr. ${fechaCorreccion}` : "Corrección"];
  if (entregado) return [[224, 231, 255], [55, 48, 163], "Entregado"];
  if (d === null) return [[243, 244, 246], [107, 114, 128], "Sin fecha"];
  if (d < 0) return [[220, 38, 38], [255, 255, 255], `Atrasado ${-d} d`];
  if (d === 0) return [[249, 115, 22], [255, 255, 255], "Vence hoy"];
  if (d <= 2) return [[254, 243, 199], [180, 83, 9], `Faltan ${d} d`];
  return [[236, 252, 203], [63, 98, 18], `Faltan ${d} d`];
}

type Clave = "num" | "nombre" | "proyecto" | "tipo" | "responsable" | "prioridad" | "estado" | "fecha" | "situacion";
interface Col {
  clave: Clave;
  titulo: string;
  frac: number;
}

const COLS_COMPLETAS: Col[] = [
  { clave: "num", titulo: "#", frac: 0.03 },
  { clave: "nombre", titulo: "Entregable", frac: 0.23 },
  { clave: "proyecto", titulo: "Proyecto", frac: 0.15 },
  { clave: "tipo", titulo: "Tipo", frac: 0.085 },
  { clave: "responsable", titulo: "Responsable", frac: 0.13 },
  { clave: "prioridad", titulo: "Prioridad", frac: 0.07 },
  { clave: "estado", titulo: "Estado", frac: 0.105 },
  { clave: "fecha", titulo: "Entrega", frac: 0.09 },
  { clave: "situacion", titulo: "Situación", frac: 0.11 },
];

/** Para muchas filas: tablas lado a lado con lo esencial. */
const COLS_COMPACTAS: Col[] = [
  { clave: "num", titulo: "#", frac: 0.06 },
  { clave: "nombre", titulo: "Entregable", frac: 0.36 },
  { clave: "responsable", titulo: "Responsable", frac: 0.18 },
  { clave: "fecha", titulo: "Entrega", frac: 0.18 },
  { clave: "situacion", titulo: "Situación", frac: 0.22 },
];

const W = 960; // 16:9
const H = 540;
const M = 30;
const GAP = 16;
const FS_MAX = 11;

/**
 * Reporte de pendientes en UNA sola diapositiva 16:9 (960x540 pt), con el estilo de la app.
 * Elige el acomodo con la letra mas grande posible: tabla completa (varios renglones) → tabla
 * completa (un renglon) → 2 o 3 tablas lado a lado con columnas esenciales.
 * Puro (sin React) para poder probarlo fuera del navegador.
 */
export function armarPdfPendientes({ filas, salidas, periodoTxt, filtroTxt, fechaGen }: DatosPdfPendientes): jsPDF {
  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: [W, H] });
  const color = (c: RGB) => pdf.setTextColor(c[0], c[1], c[2]);
  const relleno = (c: RGB) => pdf.setFillColor(c[0], c[1], c[2]);
  const linea = (c: RGB) => pdf.setDrawColor(c[0], c[1], c[2]);

  const cortar = (txt: string, ancho: number) => {
    if (pdf.getTextWidth(txt) <= ancho) return txt;
    let t = txt;
    while (t.length > 1 && pdf.getTextWidth(t + "…") > ancho) t = t.slice(0, -1);
    return t + "…";
  };

  // ---- Cabecera ----
  relleno(C.lima);
  pdf.roundedRect(M, M, 26, 5, 2.5, 2.5, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  color(C.gris);
  pdf.text("AV CONTROL  ·  GRUPO ORTIZ", M + 34, M + 5, { baseline: "middle", charSpace: 0.6 });

  pdf.setFontSize(24);
  color(C.texto);
  pdf.text("Pendientes de entrega", M, M + 34);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text(periodoTxt, M, M + 52);
  const anchoPeriodo = pdf.getTextWidth(periodoTxt);
  pdf.setFontSize(9);
  color(C.gris);
  // No debe encimarse con las tarjetas KPI (hasta 7 tarjetas de 66 + 6 huecos de 8 = 510 pt a la derecha)
  pdf.text(cortar(`   ·   ${filtroTxt}`, W - M - 520 - (M + anchoPeriodo)), M + anchoPeriodo, M + 52);

  // KPIs (tarjetas a la derecha)
  // Atrasos solo de lo que NO se ha entregado; correcciones y en revision se cuentan aparte.
  const porEntregar = filas.filter((f) => !f.entregado && !f.correccion);
  const atrasados = porEntregar.filter((f) => f.d !== null && f.d < 0).length;
  const hoy = porEntregar.filter((f) => f.d === 0).length;
  const prox = porEntregar.filter((f) => f.d !== null && f.d > 0 && f.d <= 7).length;
  const kpis: [string, number, RGB][] = [
    ["Por entregar", porEntregar.length, C.lima],
    ["Atrasados", atrasados, C.rojo],
    ["Vencen hoy", hoy, [249, 115, 22]],
    ["Próx. 7 días", prox, [59, 130, 246]],
    ["Correcciones", filas.filter((f) => f.correccion).length, [219, 39, 119]],
    ["En revisión", filas.filter((f) => f.entregado).length, [99, 102, 241]],
  ];
  if (salidas) kpis.push(["Salidas", salidas.length, [20, 184, 166]]);
  const kW = salidas ? 66 : 74;
  const kH = 48;
  const kGap = 8;
  let kx = W - M - kpis.length * kW - (kpis.length - 1) * kGap;
  for (const [t, v, c] of kpis) {
    relleno(C.panel);
    pdf.roundedRect(kx, M + 6, kW, kH, 8, 8, "F");
    relleno(c);
    pdf.circle(kx + 12, M + 19, 3, "F");
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    color(C.gris);
    pdf.text(t, kx + 19, M + 19, { baseline: "middle" });
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(18);
    color(v > 0 && c === C.rojo ? C.rojo : C.texto);
    pdf.text(String(v), kx + 10, M + 44);
    kx += kW + kGap;
  }

  // ---- Pie ----
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  color(C.grisClaro);
  pdf.text(`Generado el ${fechaGen}`, M, H - 16);
  pdf.text("Entregado = ya se subió, falta revisión · Corr. = cambios pedidos ese día (cuenta en esa semana) · sin descartados ni pruebas", W - M, H - 16, {
    align: "right",
  });

  const yTabla = M + 72;
  const yFin = H - 30;
  let disponible = yFin - yTabla; // lo ajusta el acomodo final si hay salidas
  const anchoTotal = W - 2 * M;

  // ---- Salidas a grabar: bloque abajo de la tabla ----
  const lista = salidas ?? [];
  const colsSal: [string, number][] = [
    ["Fecha", 0.13],
    ["Hora", 0.06],
    ["Jornada", 0.21],
    ["Planta / lugar", 0.15],
    ["Actividad", 0.17],
    ["Personal", 0.18],
    ["Autorización", 0.1],
  ];
  /** titulo + encabezado + filas */
  const altoSalidas = (fs: number) => fs * 2.2 + fs * 1.9 + lista.length * fs * 1.85;

  const dibujarSalidas = (fs: number, yIni: number) => {
    let y = yIni;
    relleno([20, 184, 166]);
    pdf.circle(M + 3, y + fs * 0.75, 3, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(fs * 1.05);
    color(C.texto);
    pdf.text(`Salidas a grabar (${lista.length})`, M + 11, y + fs * 0.75, { baseline: "middle" });
    y += fs * 2.2;

    const padX = Math.max(3, fs * 0.5);
    const altoEnc = fs * 1.9;
    relleno(C.panel);
    pdf.roundedRect(M, y, anchoTotal, altoEnc, Math.min(6, altoEnc / 2), Math.min(6, altoEnc / 2), "F");
    pdf.setFontSize(fs * 0.82);
    color(C.gris);
    let x = M;
    for (const [t, f] of colsSal) {
      pdf.text(cortar(t.toUpperCase(), f * anchoTotal - 2 * padX), x + padX, y + altoEnc / 2, { baseline: "middle", charSpace: 0.3 });
      x += f * anchoTotal;
    }
    y += altoEnc;

    const rowH = fs * 1.85;
    const pillH = fs * 1.4;
    pdf.setLineWidth(0.5);
    lista.forEach((sd, i) => {
      if (i < lista.length - 1) {
        linea(C.borde);
        pdf.line(M, y + rowH, M + anchoTotal, y + rowH);
      }
      const celdas = [
        sd.d === 0 ? `Hoy · ${sd.fecha}` : sd.d === 1 ? `Mañana · ${sd.fecha}` : sd.fecha,
        sd.hora,
        sd.jornada,
        sd.lugar,
        sd.actividad,
        sd.personal,
      ];
      let cx = M;
      celdas.forEach((t, j) => {
        const w = colsSal[j][1] * anchoTotal;
        pdf.setFontSize(fs);
        pdf.setFont("helvetica", j === 2 || (j === 0 && sd.d <= 1) ? "bold" : "normal");
        color(j === 0 && sd.d <= 1 ? [15, 118, 110] : j === 3 || j === 4 ? C.gris : C.texto);
        pdf.text(cortar(t, w - 2 * padX), cx + padX, y + rowH / 2, { baseline: "middle" });
        cx += w;
      });
      const [fondo, txt]: [RGB, RGB] = sd.autorizada ? [[220, 252, 231], [21, 128, 61]] : [[254, 243, 199], [180, 83, 9]];
      const label = sd.autorizada ? "Autorizada" : "Por autorizar";
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(fs * 0.88);
      const tw = pdf.getTextWidth(label);
      const pw = tw + fs * 1.1;
      relleno(fondo);
      pdf.roundedRect(cx + padX - fs * 0.2, y + (rowH - pillH) / 2, pw, pillH, pillH / 2, pillH / 2, "F");
      color(txt);
      pdf.text(label, cx + padX - fs * 0.2 + (pw - tw) / 2, y + rowH / 2, { baseline: "middle" });
      y += rowH;
    });
  };
  /** Letra mas grande (<= 10) con la que las salidas caben en `alto`. */
  const fsSalidasPara = (alto: number) => {
    let fs = 10;
    while (altoSalidas(fs) > alto && fs > 3) fs -= 0.25;
    return fs;
  };

  if (filas.length === 0) {
    const alto = lista.length ? 90 : 120;
    relleno(C.panel);
    pdf.roundedRect(M, yTabla, W - 2 * M, alto, 12, 12, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    color(C.texto);
    pdf.text("Sin entregables pendientes en este periodo", W / 2, yTabla + alto / 2 - 4, { align: "center" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    color(C.gris);
    pdf.text("No hay entregables sin entregar con estos filtros.", W / 2, yTabla + alto / 2 + 14, { align: "center" });
    if (lista.length) {
      const yS = yTabla + alto + 18;
      dibujarSalidas(fsSalidasPara(yFin - yS), yS);
    }
    return pdf;
  }

  const texto = (f: FilaPendiente, c: Col): string => {
    switch (c.clave) {
      case "num":
        return String(f.num);
      case "situacion":
        return pillSituacion(f)[2];
      default:
        return f[c.clave];
    }
  };
  const esPill = (c: Col) => c.clave === "estado" || c.clave === "situacion";
  const negrita = (c: Col) => c.clave === "nombre" || esPill(c);

  /** Arma lineas y altos de una tabla con letra `fs`. */
  const medir = (sub: FilaPendiente[], cols: Col[], ancho: number, fs: number, unaLinea: boolean) => {
    pdf.setFontSize(fs);
    const padY = fs * (unaLinea ? 0.3 : 0.55);
    const padX = Math.max(3, fs * 0.5);
    const lh = fs * 1.2;
    const pillH = fs * 1.45;
    const altoEnc = fs * 2.1;
    let total = altoEnc;
    const armadas = sub.map((f) => {
      const lineas = cols.map((c) => {
        pdf.setFont("helvetica", negrita(c) ? "bold" : "normal");
        const w = c.frac * ancho - 2 * padX - (esPill(c) ? fs : 0);
        const t = texto(f, c);
        return unaLinea || esPill(c) ? [cortar(t, w)] : (pdf.splitTextToSize(t, w) as string[]);
      });
      const alto = Math.max(pillH, Math.max(...lineas.map((l) => l.length)) * lh) + padY * 2;
      total += alto;
      return { f, lineas, alto };
    });
    return { armadas, total, padX, padY, lh, pillH, altoEnc, fs };
  };
  type Medida = ReturnType<typeof medir>;

  const ajustar = (sub: FilaPendiente[], cols: Col[], ancho: number, unaLinea: boolean, fsMin: number): Medida | null => {
    for (let fs = FS_MAX; fs >= fsMin; fs -= 0.25) {
      const m = medir(sub, cols, ancho, fs, unaLinea);
      if (m.total <= disponible) return m;
    }
    return null;
  };

  const dibujar = (m: Medida, cols: Col[], x0: number, ancho: number, extraPorFila: number) => {
    const { armadas, padX, padY, lh, pillH, altoEnc, fs } = m;
    let y = yTabla;

    // Encabezado: texto gris en mayusculas sobre panel redondeado
    relleno(C.panel);
    pdf.roundedRect(x0, y, ancho, altoEnc, Math.min(6, altoEnc / 2), Math.min(6, altoEnc / 2), "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(fs * 0.82);
    color(C.gris);
    let x = x0;
    for (const c of cols) {
      pdf.text(cortar(c.titulo.toUpperCase(), c.frac * ancho - 2 * padX), x + padX, y + altoEnc / 2, {
        baseline: "middle",
        charSpace: 0.3,
      });
      x += c.frac * ancho;
    }
    y += altoEnc;

    pdf.setLineWidth(0.5);
    armadas.forEach(({ f, lineas, alto: a0 }, i) => {
      const alto = a0 + extraPorFila;
      const atrasado = !f.entregado && !f.correccion && f.d !== null && f.d < 0;
      if (atrasado) {
        relleno(C.rojoFondo);
        pdf.rect(x0, y, ancho, alto, "F");
        relleno(C.rojo);
        pdf.rect(x0, y, 2, alto, "F");
      }
      if (i < armadas.length - 1) {
        linea(C.borde);
        pdf.line(x0, y + alto, x0 + ancho, y + alto);
      }
      const yTexto = y + padY + extraPorFila / 2;
      let cx = x0;
      lineas.forEach((l, j) => {
        const c = cols[j];
        const wCol = c.frac * ancho;
        pdf.setFontSize(fs);
        pdf.setFont("helvetica", negrita(c) ? "bold" : "normal");
        if (esPill(c)) {
          const [fondo, txt] =
            c.clave === "estado" ? PILL_ESTADO[f.tonoEstado] : (pillSituacion(f).slice(0, 2) as [RGB, RGB]);
          pdf.setFontSize(fs * 0.88);
          const tw = pdf.getTextWidth(l[0]);
          const pw = Math.min(wCol - 2 * padX + fs * 0.4, tw + fs * 1.1);
          relleno(fondo);
          pdf.roundedRect(cx + padX - fs * 0.2, yTexto, pw, pillH, pillH / 2, pillH / 2, "F");
          color(txt);
          pdf.text(l[0], cx + padX - fs * 0.2 + (pw - tw) / 2, yTexto + pillH / 2, { baseline: "middle" });
        } else {
          if (c.clave === "prioridad" && f.prioridadAlta) {
            color(C.rojo);
            pdf.setFont("helvetica", "bold");
          } else if (c.clave === "num" || c.clave === "tipo" || c.clave === "proyecto") color(C.gris);
          else color(C.texto);
          // centrar verticalmente texto de una linea con la pastilla
          const off = l.length === 1 ? (pillH - lh) / 2 : 0;
          pdf.text(l, cx + padX, yTexto + off + (lh - fs) / 2, { baseline: "top", lineHeightFactor: lh / fs });
        }
        cx += wCol;
      });
      y += alto;
    });
  };

  /** Mejor acomodo de los entregables en `disponible`: letra resultante y como dibujarlo. */
  const planear = (): { fs: number; dibujarTodo: () => void } | null => {
    // 1 y 2: una sola tabla completa
    const m1 = ajustar(filas, COLS_COMPLETAS, anchoTotal, false, 7) ?? ajustar(filas, COLS_COMPLETAS, anchoTotal, true, 6);
    if (m1) {
      const extra = Math.max(0, Math.min(m1.fs * 0.6, (disponible - m1.total) / m1.armadas.length));
      return { fs: m1.fs, dibujarTodo: () => dibujar(m1, COLS_COMPLETAS, M, anchoTotal, extra) };
    }
    // 3: 2 o 3 tablas lado a lado
    let mejor: { medidas: Medida[]; ancho: number } | null = null;
    for (const k of [2, 3]) {
      const ancho = (anchoTotal - GAP * (k - 1)) / k;
      const porTabla = Math.ceil(filas.length / k);
      const grupos = Array.from({ length: k }, (_, g) => filas.slice(g * porTabla, (g + 1) * porTabla)).filter((g) => g.length);
      const base = ajustar(grupos[0], COLS_COMPACTAS, ancho, true, 1);
      if (!base) continue;
      const medidas = grupos.map((g) => medir(g, COLS_COMPACTAS, ancho, base.fs, true));
      if (!mejor || base.fs > mejor.medidas[0].fs) mejor = { medidas, ancho };
      if (base.fs >= 5.5) break;
    }
    if (!mejor) return null;
    const { medidas, ancho } = mejor;
    return {
      fs: medidas[0].fs,
      dibujarTodo: () => medidas.forEach((m, g) => dibujar(m, COLS_COMPACTAS, M + g * (ancho + GAP), ancho, 0)),
    };
  };

  if (!lista.length) {
    planear()?.dibujarTodo();
    return pdf;
  }

  // Con salidas: se reparte el alto para que ninguna de las dos partes quede con letra mucho mas
  // chica que la otra (las salidas pueden ir hasta 1.5 pt mas grandes, son pocas filas).
  let mejor: { fsS: number; disp: number; plan: { fs: number; dibujarTodo: () => void }; nota: number } | null = null;
  for (let fsS = 10; fsS >= 4; fsS -= 0.5) {
    const disp = yFin - altoSalidas(fsS) - 14 - yTabla;
    if (disp < 50) continue;
    disponible = disp;
    const plan = planear();
    if (!plan) continue;
    const nota = Math.min(fsS, plan.fs + 1.5);
    if (!mejor || nota > mejor.nota + 1e-6) mejor = { fsS, disp, plan, nota };
    if (plan.fs + 1.5 >= fsS) break; // bajar mas las salidas ya no mejora nada
  }
  if (mejor) {
    disponible = mejor.disp;
    mejor.plan.dibujarTodo();
    dibujarSalidas(mejor.fsS, yFin - altoSalidas(mejor.fsS));
  }
  return pdf;
}
