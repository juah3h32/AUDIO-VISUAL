/**
 * Saca la paleta dominante de un logo (PNG/JPG en Drive) para armar la identidad de la marca
 * cuando no hay manual. Se lee via /api/drive-thumbnail (mismo origen: el canvas no queda
 * "tainted"). Ignora pixeles transparentes; agrupa tonos parecidos (antialias) en uno solo.
 */
function hex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function distancia(a: number[], b: number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export async function coloresDeImagen(src: string, max = 6): Promise<string[]> {
  const img = new Image();
  img.decoding = "async";
  await new Promise<void>((ok, mal) => {
    img.onload = () => ok();
    img.onerror = () => mal(new Error("No se pudo leer el logo."));
    img.src = src;
  });
  const lado = 120;
  const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * escala));
  const h = Math.max(1, Math.round(img.naturalHeight * escala));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Cubetas de 16 niveles por canal; se guarda el promedio real de cada cubeta.
  const cubetas = new Map<number, { n: number; r: number; g: number; b: number }>();
  let opacos = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    opacos++;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const c = cubetas.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n++;
    c.r += r;
    c.g += g;
    c.b += b;
    cubetas.set(k, c);
  }
  if (opacos === 0) return [];
  const ordenadas = [...cubetas.values()]
    .map((c) => ({ n: c.n, rgb: [c.r / c.n, c.g / c.n, c.b / c.n] }))
    .sort((a, b) => b.n - a.n);

  // Fusiona tonos casi iguales; descarta colores de menos de 1.5% (bordes/antialias).
  const elegidos: { n: number; rgb: number[] }[] = [];
  for (const c of ordenadas) {
    const cerca = elegidos.find((e) => distancia(e.rgb, c.rgb) < 48);
    if (cerca) cerca.n += c.n;
    else elegidos.push({ ...c });
  }
  // Un tono que cae en la linea entre dos colores mas dominantes es mezcla del borde
  // (antialias verde->amarillo, etc.), no un color de la marca.
  const finales: { n: number; rgb: number[] }[] = [];
  for (const c of elegidos.filter((e) => e.n / opacos >= 0.015).sort((a, b) => b.n - a.n)) {
    let esMezcla = false;
    for (let i = 0; i < finales.length && !esMezcla; i++) {
      for (let j = i + 1; j < finales.length && !esMezcla; j++) {
        if (distanciaASegmento(c.rgb, finales[i].rgb, finales[j].rgb) < 28) esMezcla = true;
      }
    }
    if (!esMezcla) finales.push(c);
  }
  return finales.slice(0, max).map((c) => hex(c.rgb[0], c.rgb[1], c.rgb[2]));
}

function distanciaASegmento(p: number[], a: number[], b: number[]): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const largo = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  if (largo === 0) return distancia(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / largo));
  return distancia(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
}
