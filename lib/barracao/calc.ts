// Cálculo do payback do barracão. Puro, sem acesso a banco, para poder testar.
//
// Dois jeitos de olhar:
// 1. Simples: quanto falta recuperar do que foi investido, dividido pelo aluguel.
// 2. Com Selic: cada aporte rende, mês a mês, a Selic do mês em que foi feito
//    (o que o dinheiro teria rendido se tivesse ficado aplicado). O aluguel
//    abate esse saldo corrigido, proporcionalmente entre os aportes. Se paga
//    quando o saldo zera.

export type Aporte = {
  id: number;
  data: string; // AAAA-MM-DD
  descricao: string;
  valor: number;
  selic: number; // % ao ano no mês do aporte
};

export type Aluguel = {
  id: number;
  competencia: string; // AAAA-MM-01
  inquilino: string;
  bruto: number;
  descontos: number;
  liquido: number;
  observacao: string;
  pagoEm: string | null; // AAAA-MM-DD
};

// Um lançamento das planilhas de obra: gasto (saída) ou entrada de capital do sócio.
export type Lancamento = {
  id: number;
  data: string; // AAAA-MM-DD
  tipo: "saida" | "entrada";
  origem: "caixa" | "fora"; // caixa da obra ou pago por fora do caixa
  evento: string;
  fornecedor: string;
  valor: number;
};

// O investimento é a soma dos gastos de cada mês, com a Selic daquele mês.
export function aportesPorMes(lancamentos: Lancamento[], selic: Map<number, number>): Aporte[] {
  const porMes = new Map<number, { valor: number; n: number }>();
  for (const l of lancamentos) {
    if (l.tipo !== "saida") continue;
    const k = mesIndex(l.data);
    const atual = porMes.get(k) ?? { valor: 0, n: 0 };
    porMes.set(k, { valor: atual.valor + l.valor, n: atual.n + 1 });
  }
  return [...porMes.entries()]
    .sort(([a], [b]) => a - b)
    .map(([k, { valor, n }]) => ({
      id: k,
      data: `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}-01`,
      descricao: `${n} ${n === 1 ? "gasto" : "gastos"}`,
      valor: Math.round(valor * 100) / 100,
      selic: selic.get(k) ?? ultimaSelicAte(selic, k),
    }));
}

const ultimaSelicAte = (selic: Map<number, number>, k: number) => {
  const antes = [...selic.keys()].filter((m) => m <= k).sort((a, b) => b - a)[0];
  const qualquer = [...selic.keys()].sort((a, b) => a - b)[0];
  return selic.get(antes ?? qualquer) ?? 0;
};

export type Previsao = {
  meses: number | null; // meses a partir do mês base; null = não se paga
  mes: number | null; // índice absoluto do mês em que se paga
};

export type Resultado = {
  totalInvestido: number;
  totalRecebido: number;
  aluguelReferencia: number;
  mesBase: number; // último mês já registrado (aporte ou aluguel)
  simples: Previsao & { falta: number; paybackTotalMeses: number | null };
  selic: Previsao & {
    saldoCorrigido: number; // quanto falta, já com o custo da Selic
    jurosMes: number; // quanto o saldo renderia na Selic no próximo mês
    coberturaJuros: number; // aluguel / juros do mês
    jaPagouEm: number | null; // mês em que zerou, se já zerou no histórico
  };
  valorHoje: Map<number, number>; // aporte.id -> quanto valeria se tivesse ficado na Selic
  saldoSelicPorMes: Map<number, number>; // mês -> saldo corrigido ainda a recuperar
  projecaoSelicPorMes: Map<number, number>; // meses futuros -> saldo corrigido previsto
};

const LIMITE_MESES = 12 * 60;

export const mesIndex = (iso: string) => {
  const [a, m] = iso.split("-").map(Number);
  return a * 12 + (m - 1);
};

export const mesExtenso = (idx: number) => {
  const nomes = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  return `${nomes[idx % 12]}/${Math.floor(idx / 12)}`;
};

export const mesLabel = (idx: number) => {
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${nomes[idx % 12]}/${Math.floor(idx / 12)}`;
};

export const taxaMensal = (selicAA: number) => Math.pow(1 + selicAA / 100, 1 / 12) - 1;

type Tranche = { id: number; saldo: number; taxa: number };

function simular(aportes: Aporte[], alugueis: Aluguel[], aluguelRef: number) {
  const porMesAporte = new Map<number, Aporte[]>();
  for (const a of aportes) {
    const k = mesIndex(a.data);
    porMesAporte.set(k, [...(porMesAporte.get(k) ?? []), a]);
  }
  const porMesAluguel = new Map<number, number>();
  for (const r of alugueis) {
    const k = mesIndex(r.competencia);
    porMesAluguel.set(k, (porMesAluguel.get(k) ?? 0) + r.liquido);
  }

  if (aportes.length === 0) return null;
  const meses = [...porMesAporte.keys(), ...porMesAluguel.keys()];
  const inicio = Math.min(...meses);
  // O histórico vai até o último aluguel lançado; gastos depois dele entram
  // na projeção, no mês em que aconteceram. Sem aluguel, até o último gasto.
  const mesBase = porMesAluguel.size ? Math.max(...porMesAluguel.keys()) : Math.max(...porMesAporte.keys());

  const tranches: Tranche[] = [];
  const total = () => tranches.reduce((s, t) => s + t.saldo, 0);
  let jaPagouEm: number | null = null;

  const passo = (m: number, aluguel: number) => {
    // o saldo de cada aporte rende a Selic do seu mês
    for (const t of tranches) if (t.saldo > 0) t.saldo *= 1 + t.taxa;
    for (const a of porMesAporte.get(m) ?? []) {
      tranches.push({ id: a.id, saldo: a.valor, taxa: taxaMensal(a.selic) });
    }
    // o aluguel abate os aportes na proporção do saldo de cada um
    const devendo = tranches.filter((t) => t.saldo > 0);
    const soma = devendo.reduce((s, t) => s + t.saldo, 0);
    if (aluguel > 0 && soma > 0) {
      const abate = Math.min(aluguel, soma);
      for (const t of devendo) t.saldo -= abate * (t.saldo / soma);
    }
  };

  const ultimoAporte = Math.max(...porMesAporte.keys());
  const saldoPorMes = new Map<number, number>();
  for (let m = inicio; m <= mesBase; m++) {
    passo(m, porMesAluguel.get(m) ?? 0);
    saldoPorMes.set(m, total());
    if (jaPagouEm === null && m >= ultimoAporte && total() <= 0.005) jaPagouEm = m;
  }

  // gastos posteriores ao último aluguel ainda não entraram nas tranches
  const posteriores = aportes.filter((a) => mesIndex(a.data) > mesBase);
  const saldoCorrigido = Math.max(0, total()) + posteriores.reduce((s, a) => s + a.valor, 0);
  const jurosMes =
    tranches.reduce((s, t) => s + Math.max(0, t.saldo) * t.taxa, 0) +
    posteriores.reduce((s, a) => s + a.valor * taxaMensal(a.selic), 0);

  const projecao = new Map<number, number>();
  let mesPaga: number | null = jaPagouEm;
  if (mesPaga === null && aluguelRef > 0) {
    // projeção: aluguel de referência todo mês até zerar
    for (let m = mesBase + 1; m <= mesBase + LIMITE_MESES; m++) {
      passo(m, aluguelRef);
      projecao.set(m, Math.max(0, total()));
      if (m >= ultimoAporte && total() <= 0.005) {
        mesPaga = m;
        break;
      }
    }
  }

  return { mesBase, saldoCorrigido, jurosMes, mesPaga, jaPagouEm, saldoPorMes, projecao };
}

// A projeção usa o valor contratado (bruto do último mês): os descontos
// (ligação de água, esgoto...) costumam ser pontuais.
export const aluguelDeReferencia = (alugueis: Aluguel[]) =>
  [...alugueis].sort((a, b) => a.competencia.localeCompare(b.competencia)).at(-1)?.bruto ?? 0;

export function calcular(
  aportes: Aporte[],
  alugueis: Aluguel[],
  opts: { aluguelRef?: number; hoje?: Date } = {},
): Resultado | null {
  if (aportes.length === 0) return null;
  const hoje = opts.hoje ?? new Date();
  const aluguelReferencia = opts.aluguelRef ?? aluguelDeReferencia(alugueis);

  const totalInvestido = aportes.reduce((s, a) => s + a.valor, 0);
  const totalRecebido = alugueis.reduce((s, r) => s + r.liquido, 0);

  const sim = simular(aportes, alugueis, aluguelReferencia)!;
  const falta = Math.max(0, totalInvestido - totalRecebido);
  const mesesSimples = falta === 0 ? 0 : aluguelReferencia > 0 ? Math.ceil(falta / aluguelReferencia) : null;

  const hojeIdx = hoje.getFullYear() * 12 + hoje.getMonth();
  const valorHoje = new Map<number, number>();
  for (const a of aportes) {
    const n = Math.max(0, hojeIdx - mesIndex(a.data));
    valorHoje.set(a.id, a.valor * Math.pow(1 + taxaMensal(a.selic), n));
  }

  return {
    totalInvestido,
    totalRecebido,
    aluguelReferencia,
    mesBase: sim.mesBase,
    simples: {
      falta,
      meses: mesesSimples,
      mes: mesesSimples === null ? null : sim.mesBase + mesesSimples,
      paybackTotalMeses: aluguelReferencia > 0 ? Math.ceil(totalInvestido / aluguelReferencia) : null,
    },
    selic: {
      saldoCorrigido: sim.saldoCorrigido,
      jurosMes: sim.jurosMes,
      coberturaJuros: sim.jurosMes > 0 ? aluguelReferencia / sim.jurosMes : Infinity,
      jaPagouEm: sim.jaPagouEm,
      meses: sim.mesPaga === null ? null : Math.max(0, sim.mesPaga - sim.mesBase),
      mes: sim.mesPaga,
    },
    valorHoje,
    saldoSelicPorMes: sim.saldoPorMes,
    projecaoSelicPorMes: sim.projecao,
  };
}

// Como a previsão mudou a cada aporte: recalcula considerando só o que
// existia até o mês daquele aporte.
export function historicoPrevisoes(aportes: Aporte[], alugueis: Aluguel[]) {
  const ordenados = [...aportes].sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id);
  return ordenados.map((aporte, i) => {
    const ate = mesIndex(aporte.data);
    const ap = ordenados.slice(0, i + 1);
    const al = alugueis.filter((r) => mesIndex(r.competencia) <= ate);
    // antes do primeiro aluguel, projeta com o primeiro valor contratado
    const primeiro = [...alugueis].sort((a, b) => a.competencia.localeCompare(b.competencia))[0];
    const aluguelRef = al.length ? aluguelDeReferencia(al) : (primeiro?.bruto ?? 0);
    const r = calcular(ap, al, { aluguelRef });
    return { aporte, investidoAcumulado: ap.reduce((s, a) => s + a.valor, 0), resultado: r };
  });
}
