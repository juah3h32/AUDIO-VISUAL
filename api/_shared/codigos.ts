import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";

/** Sin 0/O/1/I/L para que se pueda dictar por telefono o WhatsApp sin confusiones. */
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LARGO = 8;
export const VIGENCIA_CODIGO_MS = 72 * 60 * 60 * 1000;

/**
 * Codigo de activacion de un solo uso. No hay servicio de correo, asi que el admin lo ve UNA vez
 * al invitar / reiniciar contraseña y se lo pasa a la persona por fuera. Sin el, saber el correo
 * ya no basta para crear la contraseña de otra cuenta.
 */
export async function generarCodigo(): Promise<{ codigo: string; hash: string; expira: string }> {
  let codigo = "";
  for (let i = 0; i < LARGO; i++) codigo += ALFABETO[randomInt(ALFABETO.length)];
  return {
    codigo,
    hash: await bcrypt.hash(codigo, 10),
    expira: new Date(Date.now() + VIGENCIA_CODIGO_MS).toISOString(),
  };
}

export function normalizarCodigo(codigo: string): string {
  return codigo.replace(/[\s-]/g, "").toUpperCase();
}

export async function codigoValido(codigo: string, hash: unknown, expira: unknown): Promise<boolean> {
  if (typeof hash !== "string" || !hash || typeof expira !== "string") return false;
  if (new Date(expira).getTime() < Date.now()) return false;
  return bcrypt.compare(normalizarCodigo(codigo), hash);
}
