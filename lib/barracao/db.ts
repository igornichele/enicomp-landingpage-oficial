import "server-only";
import { neon } from "@neondatabase/serverless";
import { mesIndex, type Aluguel, type Lancamento } from "./calc";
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
  selic: Map<number, number>;
}> {
  await garantirSchema();
  const db = sql();
  const [la, al, se] = await Promise.all([
    db`SELECT id, to_char(data, 'YYYY-MM-DD') AS data, tipo, origem, evento, fornecedor, valor FROM barracao_lancamentos ORDER BY data, id`,
    db`SELECT id, to_char(competencia, 'YYYY-MM-DD') AS competencia, to_char(pago_em, 'YYYY-MM-DD') AS pago_em, inquilino, bruto, descontos, observacao FROM barracao_alugueis ORDER BY competencia, id`,
    db`SELECT to_char(mes, 'YYYY-MM-DD') AS mes, taxa FROM barracao_selic`,
  ]);
  const lancamentos: Lancamento[] = la.map((r) => ({
    id: Number(r.id),
    data: String(r.data),
    tipo: r.tipo === "entrada" ? "entrada" : "saida",
    origem: r.origem === "fora" ? "fora" : "caixa",
    evento: String(r.evento),
    fornecedor: String(r.fornecedor),
    valor: Number(r.valor),
  }));

  // mês de gasto sem Selic gravada (lançamento novo): busca agora
  const selic = new Map(se.map((r) => [mesIndex(String(r.mes)), Number(r.taxa)]));
  const faltando = lancamentos.filter((l) => l.tipo === "saida" && !selic.has(mesIndex(l.data))).map((l) => l.data);
  if (faltando.length) {
    await garantirSelic(faltando);
    const novo = await db`SELECT to_char(mes, 'YYYY-MM-DD') AS mes, taxa FROM barracao_selic`;
    for (const r of novo) selic.set(mesIndex(String(r.mes)), Number(r.taxa));
  }

  return {
    lancamentos,
    selic,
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
  };
}
