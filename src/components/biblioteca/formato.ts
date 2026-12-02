export function formatoTamano(bytes: number | null | undefined): string {
  if (!bytes) return "";
  const unidades = ["B", "KB", "MB", "GB"];
  let valor = bytes;
  let i = 0;
  while (valor >= 1024 && i < unidades.length - 1) {
    valor /= 1024;
    i++;
  }
  return `${valor < 10 && i > 0 ? valor.toFixed(1) : Math.round(valor)} ${unidades[i]}`;
}

export function formatoFecha(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" });
}
