"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { autenticado, COOKIE, senhaConfere, tokenEsperado } from "@/lib/barracao/auth";
import { garantirSchema, sql } from "@/lib/barracao/db";
import { selicDoMes } from "@/lib/barracao/selic";

export type Estado = { erro?: string; ok?: string } | undefined;

// "12.345,67", "12345.67", "R$ 5.500" -> número
const numero = (v: FormDataEntryValue | null) => {
  let s = String(v ?? "").replace(/[R$\s]/g, "");
  if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return Number(s);
};

const texto = (v: FormDataEntryValue | null) => String(v ?? "").trim().slice(0, 300);

async function exigirLogin() {
  if (!(await autenticado())) throw new Error("Não autorizado");
}

export async function entrar(_: Estado, form: FormData): Promise<Estado> {
  if (!tokenEsperado()) return { erro: "Senha do sistema não configurada no servidor." };
  if (!senhaConfere(String(form.get("senha") ?? ""))) return { erro: "Senha errada." };
  (await cookies()).set(COOKIE, tokenEsperado()!, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/barracao",
    maxAge: 60 * 60 * 24 * 180,
  });
  refresh();
  return undefined;
}

export async function sair() {
  (await cookies()).delete({ name: COOKIE, path: "/barracao" });
  refresh();
}

export async function adicionarAporte(_: Estado, form: FormData): Promise<Estado> {
  await exigirLogin();
  const mes = texto(form.get("mes")); // AAAA-MM
  const valor = numero(form.get("valor"));
  const descricao = texto(form.get("descricao"));
  if (!/^\d{4}-\d{2}$/.test(mes)) return { erro: "Informe o mês do investimento." };
  if (!(valor > 0)) return { erro: "Informe um valor maior que zero." };
  const data = `${mes}-01`;

  let selic = numero(form.get("selic"));
  if (!(selic > 0)) {
    const doBC = await selicDoMes(data);
    if (doBC === null) return { erro: "Não consegui buscar a Selic no Banco Central. Preencha a Selic do mês à mão." };
    selic = doBC;
  }

  await garantirSchema();
  await sql()`INSERT INTO barracao_aportes (data, descricao, valor, selic) VALUES (${data}, ${descricao}, ${valor}, ${selic})`;
  refresh();
  return { ok: `Investimento salvo (Selic ${selic.toFixed(2).replace(".", ",")}% a.a.).` };
}

export async function adicionarAluguel(_: Estado, form: FormData): Promise<Estado> {
  await exigirLogin();
  const mes = texto(form.get("mes"));
  const bruto = numero(form.get("bruto"));
  const descontosTxt = texto(form.get("descontos"));
  const descontos = descontosTxt ? numero(descontosTxt) : 0;
  if (!/^\d{4}-\d{2}$/.test(mes)) return { erro: "Informe o mês do aluguel." };
  if (!(bruto > 0)) return { erro: "Informe o valor do aluguel." };
  if (!(descontos >= 0)) return { erro: "Desconto inválido." };
  if (descontos > bruto) return { erro: "Os descontos passam do valor do aluguel." };

  await garantirSchema();
  await sql()`INSERT INTO barracao_alugueis (competencia, inquilino, bruto, descontos, observacao)
    VALUES (${`${mes}-01`}, ${texto(form.get("inquilino"))}, ${bruto}, ${descontos}, ${texto(form.get("observacao"))})`;
  refresh();
  return { ok: "Aluguel salvo." };
}

export async function excluir(tipo: "aporte" | "aluguel", id: number) {
  await exigirLogin();
  if (!Number.isInteger(id)) return;
  if (tipo === "aporte") await sql()`DELETE FROM barracao_aportes WHERE id = ${id}`;
  else await sql()`DELETE FROM barracao_alugueis WHERE id = ${id}`;
  refresh();
}
