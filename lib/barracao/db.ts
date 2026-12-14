import "server-only";
import { neon } from "@neondatabase/serverless";
import type { Aluguel, Aporte } from "./calc";

const url = process.env.BARRACAO_DATABASE_URL;

export const sql = () => {
  if (!url) throw new Error("BARRACAO_DATABASE_URL não configurada");
  return neon(url);
};

let schemaPronto: Promise<unknown> | null = null;

export function garantirSchema() {
  schemaPronto ??= (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS barracao_aportes (
      id SERIAL PRIMARY KEY,
      data DATE NOT NULL,
      descricao TEXT NOT NULL DEFAULT '',
      valor NUMERIC(14,2) NOT NULL,
      selic NUMERIC(6,2) NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
    await db`CREATE TABLE IF NOT EXISTS barracao_alugueis (
      id SERIAL PRIMARY KEY,
      competencia DATE NOT NULL,
      inquilino TEXT NOT NULL DEFAULT '',
      bruto NUMERIC(14,2) NOT NULL,
      descontos NUMERIC(14,2) NOT NULL DEFAULT 0,
      observacao TEXT NOT NULL DEFAULT '',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  })().catch((e) => {
    schemaPronto = null;
    throw e;
  });
  return schemaPronto;
}

const iso = (d: unknown) =>
  d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);

export async function carregar(): Promise<{ aportes: Aporte[]; alugueis: Aluguel[] }> {
  await garantirSchema();
  const db = sql();
  const [ap, al] = await Promise.all([
    db`SELECT id, to_char(data, 'YYYY-MM-DD') AS data, descricao, valor, selic FROM barracao_aportes ORDER BY data, id`,
    db`SELECT id, to_char(competencia, 'YYYY-MM-DD') AS competencia, inquilino, bruto, descontos, observacao FROM barracao_alugueis ORDER BY competencia, id`,
  ]);
  return {
    aportes: ap.map((r) => ({
      id: Number(r.id),
      data: iso(r.data),
      descricao: String(r.descricao),
      valor: Number(r.valor),
      selic: Number(r.selic),
    })),
    alugueis: al.map((r) => ({
      id: Number(r.id),
      competencia: iso(r.competencia),
      inquilino: String(r.inquilino),
      bruto: Number(r.bruto),
      descontos: Number(r.descontos),
      liquido: Number(r.bruto) - Number(r.descontos),
      observacao: String(r.observacao),
    })),
  };
}
