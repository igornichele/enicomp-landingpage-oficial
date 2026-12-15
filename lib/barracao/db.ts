import "server-only";
import { neon } from "@neondatabase/serverless";
import { type Aluguel, type Aplicacao, type Contrato, type Lancamento } from "./calc";
import { inpc12Meses } from "./selic";
import { selicDoMes } from "./selic";

const url = process.env.BARRACAO_DATABASE_URL;

export const sql = () => {
  if (!url) throw new Error("BARRACAO_DATABASE_URL não configurada");
  return neon(url);
};

let schemaPronto: Promise<unknown> | null = null;

export function garantirSchema() {
  schemaPronto ??= (async () => {
    const db = sql();
    await db`CREATE TABLE IF NOT EXISTS barracao_lancamentos (
      id SERIAL PRIMARY KEY,
      data DATE NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('saida', 'entrada')),
      origem TEXT NOT NULL DEFAULT 'caixa' CHECK (origem IN ('caixa', 'fora')),
      evento TEXT NOT NULL DEFAULT '',
      fornecedor TEXT NOT NULL DEFAULT '',
      valor NUMERIC(14,2) NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
    await db`CREATE TABLE IF NOT EXISTS barracao_selic (
      mes DATE PRIMARY KEY,
      taxa NUMERIC(6,2) NOT NULL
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
    await db`ALTER TABLE barracao_alugueis ADD COLUMN IF NOT EXISTS pago_em DATE`;
    await db`CREATE TABLE IF NOT EXISTS barracao_contrato (
      id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      inicio DATE NOT NULL,
      fim DATE NOT NULL,
      valor_ano1 NUMERIC(14,2) NOT NULL,
      valor_ano2 NUMERIC(14,2) NOT NULL,
      indice TEXT NOT NULL DEFAULT 'INPC',
      inquilino TEXT NOT NULL DEFAULT ''
    )`;
    await db`ALTER TABLE barracao_contrato ADD COLUMN IF NOT EXISTS indice_previsto NUMERIC(6,2)`;
    await db`CREATE TABLE IF NOT EXISTS barracao_aplicacoes (
      id SERIAL PRIMARY KEY,
      data DATE NOT NULL,
      valor NUMERIC(14,2) NOT NULL,
      selic NUMERIC(6,2) NOT NULL,
      observacao TEXT NOT NULL DEFAULT '',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  })().catch((e) => {
    schemaPronto = null;
    throw e;
  });
  return schemaPronto;
}

// Grava a Selic dos meses que ainda não têm (busca no Banco Central).
export async function garantirSelic(mesesISO: string[]) {
  const db = sql();
  const unicos = [...new Set(mesesISO.map((d) => `${d.slice(0, 7)}-01`))];
  if (!unicos.length) return;
  const existentes = await db`SELECT to_char(mes, 'YYYY-MM-DD') AS mes FROM barracao_selic`;
  const tem = new Set(existentes.map((r) => String(r.mes)));
  for (const mes of unicos.filter((m) => !tem.has(m))) {
    const taxa = await selicDoMes(mes);
    if (taxa !== null) await db`INSERT INTO barracao_selic (mes, taxa) VALUES (${mes}, ${taxa}) ON CONFLICT (mes) DO NOTHING`;
  }
}

export async function carregar(): Promise<{
  lancamentos: Lancamento[];
  alugueis: Aluguel[];
  aplicacoes: Aplicacao[];
  selicAtual: number;
  contrato: Contrato | null;
  indiceAnual: number | null; // variação dos últimos 12 meses (Banco Central)
}> {
  await garantirSchema();
  const db = sql();
  // Selic do mês atual (usada na previsão), gravada uma vez por mês
  await garantirSelic([new Date().toISOString().slice(0, 10)]);
  const [la, al, ap, se, co, inpc] = await Promise.all([
    db`SELECT id, to_char(data, 'YYYY-MM-DD') AS data, tipo, origem, evento, fornecedor, valor FROM barracao_lancamentos ORDER BY data, id`,
    db`SELECT id, to_char(competencia, 'YYYY-MM-DD') AS competencia, to_char(pago_em, 'YYYY-MM-DD') AS pago_em, inquilino, bruto, descontos, observacao FROM barracao_alugueis ORDER BY competencia, id`,
    db`SELECT id, to_char(data, 'YYYY-MM-DD') AS data, valor, selic, observacao FROM barracao_aplicacoes ORDER BY data, id`,
    db`SELECT taxa FROM barracao_selic ORDER BY mes DESC LIMIT 1`,
    db`SELECT to_char(inicio, 'YYYY-MM-DD') AS inicio, to_char(fim, 'YYYY-MM-DD') AS fim, valor_ano1, valor_ano2, indice, inquilino, indice_previsto FROM barracao_contrato WHERE id = 1`,
    inpc12Meses(),
  ]);
  return {
    selicAtual: se.length ? Number(se[0].taxa) : 0,
    indiceAnual: inpc,
    contrato: co.length
      ? {
          inicio: String(co[0].inicio),
          fim: String(co[0].fim),
          valorAno1: Number(co[0].valor_ano1),
          valorAno2: Number(co[0].valor_ano2),
          indice: String(co[0].indice),
          inquilino: String(co[0].inquilino),
          indicePrevisto: co[0].indice_previsto === null ? null : Number(co[0].indice_previsto),
        }
      : null,
    lancamentos: la.map((r) => ({
      id: Number(r.id),
      data: String(r.data),
      tipo: r.tipo === "entrada" ? "entrada" : "saida",
      origem: r.origem === "fora" ? "fora" : "caixa",
      evento: String(r.evento),
      fornecedor: String(r.fornecedor),
      valor: Number(r.valor),
    })),
    alugueis: al.map((r) => ({
      id: Number(r.id),
      competencia: String(r.competencia),
      pagoEm: r.pago_em ? String(r.pago_em) : null,
      inquilino: String(r.inquilino),
      bruto: Number(r.bruto),
      descontos: Number(r.descontos),
      liquido: Number(r.bruto) - Number(r.descontos),
      observacao: String(r.observacao),
    })),
    aplicacoes: ap.map((r) => ({
      id: Number(r.id),
      data: String(r.data),
      valor: Number(r.valor),
      selic: Number(r.selic),
      observacao: String(r.observacao),
    })),
  };
}
