// Retorno do capital do barracão. Puro, sem acesso a banco, para poder testar.
//
// Custo: a soma dos gastos da obra (não rende nada, é o que precisa voltar).
// Retorno: o aluguel de cada mês é aplicado e rende, todo mês, a Selic do mês
// em que foi aplicado. O barracão se paga quando aluguéis + rendimento
// alcançam o custo. Sem Selic, só soma os aluguéis.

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
  aplicado: number; // quanto foi para a Selic (padrão: o líquido)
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
  selic: number; // Selic da aplicação do mês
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
  aluguelReferencia: number;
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
  opts: { selicAtual: number; aluguelRef?: number; mesesPrevistos?: number },
): Resultado | null {
  const gastos = gastosPorMes(lancamentos);
  if (!gastos.length) return null;
  const custo = gastos.reduce((s, g) => s + g.valor, 0);
  const custoAte = (m: number) => gastos.filter((g) => g.mes <= m).reduce((s, g) => s + g.valor, 0);
  const ultimoGasto = gastos.at(-1)!.mes;
  const aluguelRef = opts.aluguelRef ?? aluguelDeReferencia(alugueis);
  const mesesPrevistos = opts.mesesPrevistos ?? 12;

  const porMes = new Map<number, Aluguel[]>();
  for (const a of alugueis) {
    const k = mesIndex(a.competencia);
    porMes.set(k, [...(porMes.get(k) ?? []), a]);
  }
  const mesesAluguel = [...porMes.keys()].sort((a, b) => a - b);
  const mesBase = mesesAluguel.length ? mesesAluguel.at(-1)! : ultimoGasto;

  const aplicacoes: { valor: number; taxa: number }[] = [];
  let caixa = 0; // aluguel recebido e não aplicado
  let recebido = 0;
  let rendimentoAcum = 0;
  let previstas = 0;
  const linhas: Linha[] = [];
  let comSelic: number | null = null;
  let semSelic: number | null = null;

  const recuperado = () => aplicacoes.reduce((s, a) => s + a.valor, 0) + caixa;

  const passo = (entrada: number, aplicado: number, selic: number) => {
    // o que já estava aplicado rende a Selic do mês em que foi aplicado
    let rendimento = 0;
    for (const a of aplicacoes) {
      const r = a.valor * a.taxa;
      a.valor += r;
      rendimento += r;
    }
    rendimentoAcum += rendimento;
    if (aplicado > 0) aplicacoes.push({ valor: aplicado, taxa: taxaMensal(selic) });
    caixa += entrada - aplicado;
    recebido += entrada;
    return rendimento;
  };

  const registrar = (m: number, previsto: boolean, aluguel: Aluguel | null, entrada: number, aplicado: number, selic: number, rendimento: number) => {
    const investimento = custoAte(m);
    const rec = recuperado();
    if (!previsto || previstas < mesesPrevistos) {
      linhas.push({ mes: m, previsto, aluguel, investimento, entrada, aplicado, selic, rendimento, recuperado: rec, saldo: rec - investimento });
      if (previsto) previstas++;
    }
    if (comSelic === null && m >= ultimoGasto && rec >= custo - 0.005) comSelic = m;
    if (semSelic === null && m >= ultimoGasto && recebido >= custo - 0.005) semSelic = m;
  };

  if (mesesAluguel.length) {
    for (let m = mesesAluguel[0]; m <= mesBase; m++) {
      const doMes = porMes.get(m) ?? [];
      const entrada = doMes.reduce((s, a) => s + a.liquido, 0);
      const aplicado = doMes.reduce((s, a) => s + a.aplicado, 0);
      const selic = doMes[0]?.selic ?? opts.selicAtual;
      const rendimento = passo(entrada, aplicado, selic);
      registrar(m, false, doMes[0] ?? null, entrada, aplicado, selic, rendimento);
    }
  }
  const real = { recebido, rendimento: rendimentoAcum, recuperado: recuperado() };

  // previsão: aluguel de referência todo mês, aplicado na Selic atual
  if (aluguelRef > 0) {
    for (let m = mesBase + 1; m <= mesBase + LIMITE_MESES; m++) {
      if (comSelic !== null && semSelic !== null && previstas >= mesesPrevistos) break;
      const rendimento = passo(aluguelRef, aluguelRef, opts.selicAtual);
      registrar(m, true, null, aluguelRef, aluguelRef, opts.selicAtual, rendimento);
    }
  }

  const prev = (m: number | null): Previsao => (m === null ? { mes: null, meses: null } : { mes: m, meses: Math.max(0, m - mesBase) });
  return {
    custo,
    recebido: real.recebido,
    rendimento: real.rendimento,
    recuperado: real.recuperado,
    aluguelReferencia: aluguelRef,
    selicAtual: opts.selicAtual,
    mesBase,
    comSelic: prev(comSelic),
    semSelic: prev(semSelic),
    linhas,
  };
}

// Como a previsão mudou a cada aluguel aplicado.
export function historicoPrevisoes(lancamentos: Lancamento[], alugueis: Aluguel[], selicAtual: number) {
  const ordenados = [...alugueis].sort((a, b) => a.competencia.localeCompare(b.competencia) || a.id - b.id);
  return ordenados.map((aluguel, i) => {
    const ate = mesIndex(aluguel.competencia);
    const ate_ = ordenados.slice(0, i + 1);
    const r = calcular(
      lancamentos.filter((l) => mesIndex(l.data) <= ate),
      ate_,
      { selicAtual: aluguel.selic || selicAtual, mesesPrevistos: 0 },
    );
    return { aluguel, aplicadoAcumulado: ate_.reduce((s, a) => s + a.aplicado, 0), resultado: r };
  });
}
