// Retorno do capital do barracão. Puro, sem acesso a banco, para poder testar.
//
// Custo: a soma dos gastos da obra (não rende nada, é o que precisa voltar).
// Retorno: os aluguéis recebidos, mais o rendimento do que for aplicado. Cada
// aplicação (lançada à parte, pode ser só uma parte do aluguel) rende todo mês
// a Selic do mês em que foi feita. O barracão se paga quando aluguéis +
// rendimento alcançam o custo. A previsão não supõe aplicações futuras.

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

// Valores do contrato de locação (ficam no banco, não no código).
export type Contrato = {
  inicio: string; // AAAA-MM-DD
  fim: string;
  valorAno1: number;
  valorAno2: number;
  indice: string; // reajuste anual a partir do 3º ano
  inquilino: string;
  indicePrevisto: number | null; // % ao ano usado na previsão; null = variação dos últimos 12 meses
};

// Aluguel previsto pelo contrato para a competência m: o 1º ano começa no mês
// seguinte ao início; 2º ano com o valor fixo; do 3º em diante, corrigido
// todo ano pelo índice (estimado pelo acumulado dos últimos 12 meses).
export function aluguelDoContrato(c: Contrato, m: number, indiceAnual: number) {
  const ano = Math.floor((m - (mesIndex(c.inicio) + 1)) / 12) + 1;
  if (ano <= 1) return c.valorAno1;
  if (ano === 2) return c.valorAno2;
  return c.valorAno2 * Math.pow(1 + indiceAnual / 100, ano - 2);
}

export type Linha = {
  mes: number; // mês em que o dinheiro entra (pagamento do aluguel e aplicações)
  competencia: number | null; // a que mês o aluguel se refere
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
  aluguelReferencia: number; // aluguel previsto para o próximo mês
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
  opts: { selicAtual: number; contrato?: Contrato | null; indiceAnual?: number; mesesPrevistos?: number; ateSePagar?: boolean; aplicarAluguelPrevisto?: boolean },
): Resultado | null {
  const gastos = gastosPorMes(lancamentos);
  if (!gastos.length) return null;
  const custo = gastos.reduce((s, g) => s + g.valor, 0);
  const custoAte = (m: number) => gastos.filter((g) => g.mes <= m).reduce((s, g) => s + g.valor, 0);
  const ultimoGasto = gastos.at(-1)!.mes;
  const ultimoBruto = aluguelDeReferencia(alugueis);
  const aluguelPrevisto = (m: number) => (opts.contrato ? aluguelDoContrato(opts.contrato, m, opts.indiceAnual ?? 0) : ultimoBruto);
  const mesesPrevistos = opts.mesesPrevistos ?? 12;

  // a linha do tempo segue o mês em que o aluguel foi pago (sem data, o da
  // competência), para o que foi aplicado naquele mês ficar na mesma linha
  const mesPagamento = (a: Aluguel) => mesIndex(a.pagoEm ?? a.competencia);
  const aluguelPorMes = new Map<number, Aluguel[]>();
  for (const a of alugueis) {
    const k = mesPagamento(a);
    aluguelPorMes.set(k, [...(aluguelPorMes.get(k) ?? []), a]);
  }
  // quantos meses depois da competência o aluguel costuma ser pago
  const ultimoAluguel = [...alugueis].sort((a, b) => a.competencia.localeCompare(b.competencia)).at(-1);
  const defasagem = ultimoAluguel ? Math.max(0, mesPagamento(ultimoAluguel) - mesIndex(ultimoAluguel.competencia)) : 0;
  const aplicPorMes = new Map<number, Aplicacao[]>();
  for (const a of aplicacoesLancadas) {
    const k = mesIndex(a.data);
    aplicPorMes.set(k, [...(aplicPorMes.get(k) ?? []), a]);
  }
  const mesesReais = [...aluguelPorMes.keys(), ...aplicPorMes.keys()];
  const mesBase = mesesReais.length ? Math.max(...mesesReais) : ultimoGasto;
  const aluguelRef = aluguelPrevisto(mesBase + 1 - defasagem);

  const aplicadoTotal = aplicacoesLancadas.reduce((s, a) => s + a.valor, 0);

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

  const registrar = (m: number, competencia: number | null, previsto: boolean, aluguel: Aluguel | null, entrada: number, aplicado: number, selic: number | null, rendimento: number) => {
    const investimento = custoAte(m);
    const rec = recebido + rendimentoAcum;
    if (!previsto || opts.ateSePagar || previstas < mesesPrevistos) {
      linhas.push({ mes: m, competencia, previsto, aluguel, investimento, entrada, aplicado, selic, rendimento, recuperado: rec, saldo: rec - investimento });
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
      registrar(m, doMes[0] ? mesIndex(doMes[0].competencia) : null, false, doMes[0] ?? null, entrada, aplicado, aplic[0]?.selic ?? null, rendimento);
    }
  }
  const real = { recebido, rendimento: rendimentoAcum };

  // previsão: o aluguel de referência entra todo mês e o que já foi aplicado
  // continua rendendo. Não supõe aplicações novas: cada uma lançada recalcula.
  if (aluguelRef > 0) {
    for (let m = mesBase + 1; m <= mesBase + LIMITE_MESES; m++) {
      if (opts.ateSePagar ? comSelic !== null : comSelic !== null && semSelic !== null && previstas >= mesesPrevistos) break;
      const competencia = m - defasagem;
      const aluguel = aluguelPrevisto(competencia);
      // simulação: aplica o aluguel inteiro do mês na Selic atual
      const aplica = opts.aplicarAluguelPrevisto ? aluguel : 0;
      const rendimento = passo(aluguel, aplica ? [{ valor: aplica, selic: opts.selicAtual }] : []);
      registrar(m, competencia, true, null, aluguel, aplica, aplica ? opts.selicAtual : null, rendimento);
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
