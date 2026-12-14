import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const COOKIE = "barracao_sessao";

const hash = (s: string) => createHash("sha256").update(`barracao:${s}`).digest("hex");

export const tokenEsperado = () => {
  const senha = process.env.BARRACAO_SENHA;
  return senha ? hash(senha) : null;
};

export const senhaConfere = (tentativa: string) => {
  const esperado = tokenEsperado();
  if (!esperado) return false;
  const a = Buffer.from(hash(tentativa));
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function autenticado() {
  const esperado = tokenEsperado();
  if (!esperado) return false;
  const v = (await cookies()).get(COOKIE)?.value;
  return v === esperado;
}
