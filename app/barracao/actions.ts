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

export async function adicionarLancamento(_: Estado, form: FormData): Promise<Estado> {
  await exigirLogin();
  const data = texto(form.get("data")); // AAAA-MM-DD
  const tipo = form.get("tipo") === "entrada" ? "entrada" : "saida";
  const origem = form.get("origem") === "fora" ? "fora" : "caixa";
  const valor = numero(form.get("valor"));
  const evento = texto(form.get("evento")).toUpperCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data." };
  if (!(valor > 0)) return { erro: "Informe um valor maior que zero." };
  if (!evento) return { erro: "Informe o que foi (evento)." };

  await garantirSchema();
  await sql()`INSERT INTO barracao_lancamentos (data, tipo, origem, evento, fornecedor, valor)
    VALUES (${data}, ${tipo}, ${tipo === "entrada" ? "caixa" : origem}, ${evento}, ${texto(form.get("fornecedor")).toUpperCase()}, ${valor})`;
  refresh();
  return { ok: tipo === "saida" ? "Gasto lançado. A previsão já foi recalculada." : "Entrada de capital lançada." };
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
  const pagoEmTxt = texto(form.get("pago_em"));
  const pagoEm = /^\d{4}-\d{2}-\d{2}$/.test(pagoEmTxt) ? pagoEmTxt : null;
  await sql()`INSERT INTO barracao_alugueis (competencia, pago_em, inquilino, bruto, descontos, observacao)
    VALUES (${`${mes}-01`}, ${pagoEm}, ${texto(form.get("inquilino"))}, ${bruto}, ${descontos}, ${texto(form.get("observacao"))})`;
  refresh();
  return { ok: "Aluguel salvo. Previsão recalculada." };
}

export async function adicionarAplicacao(_: Estado, form: FormData): Promise<Estado> {
  await exigirLogin();
  const data = texto(form.get("data"));
  const valor = numero(form.get("valor"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data da aplicação." };
  if (!(valor > 0)) return { erro: "Informe quanto foi aplicado." };
  let selic = numero(form.get("selic"));
  if (!(selic > 0)) {
    const doBC = await selicDoMes(data);
    if (doBC === null) return { erro: "Não consegui buscar a Selic no Banco Central. Preencha a Selic à mão." };
    selic = doBC;
  }
  await garantirSchema();
  await sql()`INSERT INTO barracao_aplicacoes (data, valor, selic, observacao) VALUES (${data}, ${valor}, ${selic}, ${texto(form.get("observacao"))})`;
  refresh();
  return { ok: `Aplicação salva a ${selic.toFixed(2).replace(".", ",")}% a.a. Previsão recalculada.` };
}

export async function salvarPremissas(_: Estado, form: FormData): Promise<Estado> {
  await exigirLogin();
  const inicio = texto(form.get("inicio"));
  const fim = texto(form.get("fim"));
  const ano1 = numero(form.get("valor_ano1"));
  const ano2 = numero(form.get("valor_ano2"));
  const indice = texto(form.get("indice")).toUpperCase() || "INPC";
  const previstoTxt = texto(form.get("indice_previsto"));
  const previsto = previstoTxt ? numero(previstoTxt) : null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim)) return { erro: "Informe início e fim do contrato." };
  if (!(ano1 > 0) || !(ano2 > 0)) return { erro: "Informe os aluguéis do 1º e do 2º ano." };
  if (previsto !== null && !Number.isFinite(previsto)) return { erro: "INPC previsto inválido." };
  await garantirSchema();
  await sql()`INSERT INTO barracao_contrato (id, inicio, fim, valor_ano1, valor_ano2, indice, indice_previsto, inquilino)
    VALUES (1, ${inicio}, ${fim}, ${ano1}, ${ano2}, ${indice}, ${previsto}, ${texto(form.get("inquilino"))})
    ON CONFLICT (id) DO UPDATE SET inicio = EXCLUDED.inicio, fim = EXCLUDED.fim, valor_ano1 = EXCLUDED.valor_ano1,
      valor_ano2 = EXCLUDED.valor_ano2, indice = EXCLUDED.indice, indice_previsto = EXCLUDED.indice_previsto, inquilino = EXCLUDED.inquilino`;
  refresh();
  return { ok: "Premissas salvas. Previsão recalculada." };
}

export async function excluir(tipo: "lancamento" | "aluguel" | "aplicacao", id: number) {
  await exigirLogin();
  if (!Number.isInteger(id)) return;
  if (tipo === "lancamento") await sql()`DELETE FROM barracao_lancamentos WHERE id = ${id}`;
  else if (tipo === "aplicacao") await sql()`DELETE FROM barracao_aplicacoes WHERE id = ${id}`;
  else await sql()`DELETE FROM barracao_alugueis WHERE id = ${id}`;
  refresh();
}
