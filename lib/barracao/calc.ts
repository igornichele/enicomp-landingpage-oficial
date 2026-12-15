// Retorno do capital do barracão. Puro, sem acesso a banco, para poder testar.
//
// Custo: a soma dos gastos da obra (não rende nada, é o que precisa voltar).
// Retorno: os aluguéis recebidos, mais o rendimento do que for aplicado. Cada
// aplicação (lançada à parte, pode ser só uma parte do aluguel) rende todo mês
// a Selic do mês em que foi feita. O barracão se paga quando aluguéis +
// rendimento alcançam o custo. Sem Selic, só soma os aluguéis.

export type Lancamento = {
  id: number;
  data: string; // AAAA-MM-DD
  tipo: "saida" | "entrada"; // gasto da obra ou entrada de capital do sócio
  origem: "caixa" | "fora"; // caixa da obra ou pago por fora do caixa
  evento: string;
  fornecedor: string;
  valor: number;
};

export type Aluguel = {
  id: number;
  competencia: string; // AAAA-MM-01
  pagoEm: string | null; // AAAA-MM-DD
  inquilino: string;
  bruto: number;
  descontos: number;
  liquido: number;
  observacao: string;
};

export type Aplicacao = {
  id: number;
  data: string; // AAAA-MM-DD
  valor: number;
  selic: number; // % ao ano no mês da aplicação
  observacao: string;
};

export type Linha = {
  mes: number;
  previsto: boolean;
  aluguel: Aluguel | null;
  investimento: number; // custo da obra até o mês
  entrada: number; // aluguel líquido do mês
  aplicado: number; // quanto foi aplicado no mês
  selic: number | null; // Selic da aplicação do mês
  rendimento: number; // quanto as aplicações renderam no mês
  recuperado: number; // aluguéis + rendimento acumulados
  saldo: number; // recuperado - investimento
};

export type Previsao = { mes: number | null; meses: number | null }; // meses a partir do mês base

export type Resultado = {
  custo: number;
  recebido: number; // aluguéis líquidos
  rendimento: number; // rendimento acumulado das aplicações
  recuperado: number;
  aplicado: number; // total já aplicado
  aluguelReferencia: number;
  aplicacaoPrevista: number; // quanto a previsão supõe aplicar por mês
  aplicacaoPrevistaEstimada: boolean; // true = sem aplicação lançada ainda, supõe o aluguel inteiro
  selicAtual: number;
  mesBase: number;
  comSelic: Previsao;
  semSelic: Previsao;
  linhas: Linha[]; // realizadas + próximos meses previstos
};

const LIMITE_MESES = 12 * 60;

export const mesIndex = (iso: string) => {
  const [a, m] = iso.split("-").map(Number);
  return a * 12 + (m - 1);
};

export const mesLabel = (idx: number) => {
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${nomes[idx % 12]}/${Math.floor(idx / 12)}`;
};

export const mesExtenso = (idx: number) => {
  const nomes = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  return `${nomes[idx % 12]}/${Math.floor(idx / 12)}`;
};

export const taxaMensal = (selicAA: number) => Math.pow(1 + selicAA / 100, 1 / 12) - 1;

// A previsão usa o valor contratado (bruto do último aluguel): os descontos
// (ligação de água, esgoto...) costumam ser pontuais.
export const aluguelDeReferencia = (alugueis: Aluguel[]) =>
  [...alugueis].sort((a, b) => a.competencia.localeCompare(b.competencia)).at(-1)?.bruto ?? 0;

export function gastosPorMes(lancamentos: Lancamento[]) {
  const porMes = new Map<number, { valor: number; n: number }>();
  for (const l of lancamentos) {
    if (l.tipo !== "saida") continue;
    const k = mesIndex(l.data);
    const atual = porMes.get(k) ?? { valor: 0, n: 0 };
    porMes.set(k, { valor: atual.valor + l.valor, n: atual.n + 1 });
  }
  return [...porMes.entries()].sort(([a], [b]) => a - b).map(([mes, v]) => ({ mes, ...v }));
}

export function calcular(
  lancamentos: Lancamento[],
  alugueis: Aluguel[],
  aplicacoesLancadas: Aplicacao[],
  opts: { selicAtual: number; aluguelRef?: number; mesesPrevistos?: number },
): Resultado | null {
  const gastos = gastosPorMes(lancamentos);
  if (!gastos.length) return null;
  const custo = gastos.reduce((s, g) => s + g.valor, 0);
  const custoAte = (m: number) => gastos.filter((g) => g.mes <= m).reduce((s, g) => s + g.valor, 0);
  const ultimoGasto = gastos.at(-1)!.mes;
  const aluguelRef = opts.aluguelRef ?? aluguelDeReferencia(alugueis);
  const mesesPrevistos = opts.mesesPrevistos ?? 12;

  const aluguelPorMes = new Map<number, Aluguel[]>();
  for (const a of alugueis) {
    const k = mesIndex(a.competencia);
    aluguelPorMes.set(k, [...(aluguelPorMes.get(k) ?? []), a]);
  }
  const aplicPorMes = new Map<number, Aplicacao[]>();
  for (const a of aplicacoesLancadas) {
    const k = mesIndex(a.data);
    aplicPorMes.set(k, [...(aplicPorMes.get(k) ?? []), a]);
  }
  const mesesReais = [...aluguelPorMes.keys(), ...aplicPorMes.keys()];
  const mesBase = mesesReais.length ? Math.max(...mesesReais) : ultimoGasto;

  // previsão de aplicação mensal: a média aplicada por mês desde o primeiro
  // aluguel; sem nenhuma aplicação lançada, supõe o aluguel inteiro
  const aplicadoTotal = aplicacoesLancadas.reduce((s, a) => s + a.valor, 0);
  const mesesDesde = mesesReais.length ? mesBase - Math.min(...mesesReais) + 1 : 0;
  const estimada = aplicacoesLancadas.length === 0;
  const aplicacaoPrevista = estimada ? aluguelRef : aplicadoTotal / Math.max(1, mesesDesde);

  const aplicacoes: { valor: number; taxa: number }[] = [];
  let recebido = 0;
  let rendimentoAcum = 0;
  let previstas = 0;
  const linhas: Linha[] = [];
  let comSelic: number | null = null;
  let semSelic: number | null = null;

  const passo = (entrada: number, novas: { valor: number; selic: number }[]) => {
    // o que já estava aplicado rende a Selic do mês em que foi aplicado
    let rendimento = 0;
    for (const a of aplicacoes) {
      const r = a.valor * a.taxa;
      a.valor += r;
      rendimento += r;
    }
    rendimentoAcum += rendimento;
    for (const n of novas) if (n.valor > 0) aplicacoes.push({ valor: n.valor, taxa: taxaMensal(n.selic) });
    recebido += entrada;
    return rendimento;
  };

  const registrar = (m: number, previsto: boolean, aluguel: Aluguel | null, entrada: number, aplicado: number, selic: number | null, rendimento: number) => {
    const investimento = custoAte(m);
    const rec = recebido + rendimentoAcum;
    if (!previsto || previstas < mesesPrevistos) {
      linhas.push({ mes: m, previsto, aluguel, investimento, entrada, aplicado, selic, rendimento, recuperado: rec, saldo: rec - investimento });
      if (previsto) previstas++;
    }
    if (comSelic === null && m >= ultimoGasto && rec >= custo - 0.005) comSelic = m;
    if (semSelic === null && m >= ultimoGasto && recebido >= custo - 0.005) semSelic = m;
  };

  if (mesesReais.length) {
    for (let m = Math.min(...mesesReais); m <= mesBase; m++) {
      const doMes = aluguelPorMes.get(m) ?? [];
      const aplic = aplicPorMes.get(m) ?? [];
      const entrada = doMes.reduce((s, a) => s + a.liquido, 0);
      const aplicado = aplic.reduce((s, a) => s + a.valor, 0);
      const rendimento = passo(entrada, aplic);
      registrar(m, false, doMes[0] ?? null, entrada, aplicado, aplic[0]?.selic ?? null, rendimento);
    }
  }
  const real = { recebido, rendimento: rendimentoAcum };

  // previsão: aluguel de referência todo mês e a aplicação prevista na Selic atual
  if (aluguelRef > 0) {
    for (let m = mesBase + 1; m <= mesBase + LIMITE_MESES; m++) {
      if (comSelic !== null && semSelic !== null && previstas >= mesesPrevistos) break;
      const rendimento = passo(aluguelRef, [{ valor: aplicacaoPrevista, selic: opts.selicAtual }]);
      registrar(m, true, null, aluguelRef, aplicacaoPrevista, opts.selicAtual, rendimento);
    }
  }

  const prev = (m: number | null): Previsao => (m === null ? { mes: null, meses: null } : { mes: m, meses: Math.max(0, m - mesBase) });
  return {
    custo,
    recebido: real.recebido,
    rendimento: real.rendimento,
    recuperado: real.recebido + real.rendimento,
    aplicado: aplicadoTotal,
    aluguelReferencia: aluguelRef,
    aplicacaoPrevista,
    aplicacaoPrevistaEstimada: estimada,
    selicAtual: opts.selicAtual,
    mesBase,
    comSelic: prev(comSelic),
    semSelic: prev(semSelic),
    linhas,
  };
}

// Quanto uma aplicação vale hoje, rendendo a Selic do mês dela.
export const valorHoje = (a: Aplicacao, hoje = new Date()) => {
  const meses = Math.max(0, hoje.getFullYear() * 12 + hoje.getMonth() - mesIndex(a.data));
  return a.valor * Math.pow(1 + taxaMensal(a.selic), meses);
};
