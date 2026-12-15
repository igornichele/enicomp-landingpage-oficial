import type { Metadata } from "next";
import { autenticado } from "@/lib/barracao/auth";
import { carregar } from "@/lib/barracao/db";
import { calcular, gastosPorMes, mesExtenso, mesIndex, mesLabel, valorHoje, type Previsao } from "@/lib/barracao/calc";
import { AluguelForm, AplicacaoForm, ExcluirBotao, LancamentoForm, LoginForm, PremissasForm, PrevisaoRetorno } from "./forms";
import type { Linha } from "@/lib/barracao/calc";
import { sair } from "./actions";

export const metadata: Metadata = {
  title: "Barracão",
  robots: { index: false, follow: false },
};

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

const duracao = (meses: number) => {
  if (meses <= 0) return "já se pagou";
  const a = Math.floor(meses / 12);
  const m = meses % 12;
  return [a && `${a} ${a === 1 ? "ano" : "anos"}`, m && `${m} ${m === 1 ? "mês" : "meses"}`].filter(Boolean).join(" e ");
};

const quando = (p: Previsao) =>
  p.meses === null || p.mes === null ? "sem previsão" : p.meses === 0 ? "já se pagou" : `${duracao(p.meses)} (${mesLabel(p.mes)})`;

function Card({ titulo, valor, detalhe, destaque }: { titulo: string; valor: string; detalhe?: React.ReactNode; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border p-5 ${destaque ? "border-emerald-300 bg-emerald-50" : "border-border bg-card shadow-sm"}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums">{valor}</p>
      {detalhe && <div className="mt-1 text-sm text-muted-foreground">{detalhe}</div>}
    </div>
  );
}

function Mini({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{valor}</p>
    </div>
  );
}

function Secao({ titulo, children, sub }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-sm md:p-6">
      <h2 className="text-lg font-semibold">{titulo}</h2>
      {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const th = "px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground";
const thR = `${th} text-right`;
const td = "px-3 py-2 text-sm";
const tdR = `${td} text-right tabular-nums`;
const cor = (v: number) => (v < -0.005 ? "text-red-600" : "text-emerald-700");

function LinhaRetorno({ l }: { l: Linha }) {
  return (
    <tr className={l.previsto ? "text-muted-foreground" : ""}>
      <td className={td}>{l.previsto ? `previsto · ${mesLabel(l.mes)}` : l.aluguel?.pagoEm ? dataBR(l.aluguel.pagoEm) : mesLabel(l.mes)}</td>
      <td className={td}>{l.competencia === null ? "-" : mesExtenso(l.competencia)}</td>
      <td className={tdR}>{brl(l.investimento)}</td>
      <td className={tdR}>{brl(l.entrada)}</td>
      <td className={tdR}>{l.aplicado ? brl(l.aplicado) : "-"}</td>
      <td className={tdR}>{l.selic === null ? "-" : pct(l.selic)}</td>
      <td className={tdR}>{l.rendimento ? brl(l.rendimento) : "-"}</td>
      <td className={`${tdR} ${l.previsto ? "" : `font-semibold ${cor(l.saldo)}`}`}>{brl(l.saldo)}</td>
    </tr>
  );
}

function cenario(res: NonNullable<ReturnType<typeof calcular>>, simulado: boolean) {
  const previstas = res.linhas.filter((l) => l.previsto);
  const linha = (l: Linha) => <LinhaRetorno key={l.mes} l={l} />;
  return {
    proximas: previstas.slice(0, 12).map(linha),
    resto: previstas.slice(12).map(linha),
    ate: res.comSelic.mes !== null ? mesLabel(res.comSelic.mes) : "o fim",
    resumo: (
      <>
        {simulado ? "Aplicando todo o aluguel líquido todo mês, se paga em " : "Se paga em "}
        <b className="text-foreground">{quando(res.comSelic)}</b>
        {simulado ? ", contando os aluguéis e o rendimento de tudo aplicado." : ", contando os aluguéis e o rendimento das aplicações lançadas."}
      </>
    ),
  };
}

export default async function BarracaoPage() {
  if (!(await autenticado())) {
    return (
      <main className="flex flex-1 items-center justify-center px-6 py-20">
        <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-sm">
          <h1 className="mb-1 text-xl font-bold">Barracão</h1>
          <p className="mb-5 text-sm text-muted-foreground">Área restrita.</p>
          <LoginForm />
        </div>
      </main>
    );
  }

  const { lancamentos, alugueis, aplicacoes, selicAtual, contrato, indiceAnual } = await carregar();
  const indicePrevisao = contrato?.indicePrevisto ?? indiceAnual ?? 0;
  const base = { selicAtual, contrato, indiceAnual: indicePrevisao, ateSePagar: true };
  const r = calcular(lancamentos, alugueis, aplicacoes, base);
  const rSim = calcular(lancamentos, alugueis, aplicacoes, { ...base, aplicarAluguelPrevisto: true });
  const inicioContrato = contrato ? mesIndex(contrato.inicio) : 0;
  const ultimoAluguel = alugueis.at(-1);
  const recuperadoPct = r && r.custo > 0 ? Math.min(100, (r.recuperado / r.custo) * 100) : 0;

  const saidas = lancamentos.filter((l) => l.tipo === "saida");
  const gastos = gastosPorMes(lancamentos);
  const entradasCapital = lancamentos.filter((l) => l.tipo === "entrada").reduce((s, l) => s + l.valor, 0);
  const saidasCaixa = saidas.filter((l) => l.origem === "caixa").reduce((s, l) => s + l.valor, 0);
  const gastosFora = saidas.filter((l) => l.origem === "fora").reduce((s, l) => s + l.valor, 0);
  const lancPorMes = new Map<number, typeof lancamentos>();
  for (const l of lancamentos) {
    const k = mesIndex(l.data);
    lancPorMes.set(k, [...(lancPorMes.get(k) ?? []), l]);
  }

  return (
    <main className="w-full flex-1 space-y-6 px-4 py-6 md:px-8 md:py-8 2xl:px-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Barracão</h1>
          <p className="text-sm text-muted-foreground">Rod. do Caqui, 2730 · Campina Grande do Sul/PR · retorno do capital investido</p>
        </div>
        <form action={sair}>
          <button className="text-sm text-muted-foreground hover:text-foreground">Sair</button>
        </form>
      </header>

      {r ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card titulo="Investimento na obra" valor={brl(r.custo)} detalhe={`${saidas.length} gastos · ${mesLabel(gastos[0].mes)} a ${mesLabel(gastos.at(-1)!.mes)}`} />
            <Card
              titulo="Já voltou"
              valor={brl(r.recuperado)}
              detalhe={`${brl(r.recebido)} de aluguel + ${brl(r.rendimento)} de rendimento das aplicações`}
            />
            <Card
              destaque
              titulo="Se paga em"
              valor={r.comSelic.meses === null ? "sem aluguel" : duracao(r.comSelic.meses)}
              detalhe={r.comSelic.mes !== null ? `em ${mesLabel(r.comSelic.mes)} · aluguéis + rendimento das aplicações` : undefined}
            />
          </div>

          <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Quanto do investimento já voltou (aluguéis + rendimento)</span>
              <span className="font-semibold tabular-nums">{pct(recuperadoPct)}</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400" style={{ width: `${recuperadoPct}%` }} />
            </div>
            {r.aluguelReferencia > 0 && (
              <p className="mt-3 text-sm text-muted-foreground">
                {contrato ? (
                  <>
                    Previsão: entra todo mês o aluguel do contrato ({brl(contrato.valorAno1)} no 1º ano, {brl(contrato.valorAno2)} a partir de{" "}
                    {mesLabel(inicioContrato + 13)} e, do 3º ano em diante, corrigido pelo {contrato.indice}
                    {`, previsto em ${pct(indicePrevisao)} ao ano`}), e o que já foi aplicado continua rendendo a Selic.
                  </>
                ) : (
                  <>
                    Previsão: todo mês entra o aluguel de <b className="text-foreground">{brl(r.aluguelReferencia)}</b>, e o que já foi aplicado continua rendendo
                    a Selic.
                  </>
                )}{" "}
                Cada aplicação nova lançada recalcula. Faltam <b className="text-foreground">{brl(Math.max(0, r.custo - r.recuperado))}</b>.
              </p>
            )}
          </div>

        </>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Lance o primeiro gasto da obra para o cálculo aparecer.</p>
      )}

      <Secao
        titulo="Premissas da previsão"
        sub="Valores do contrato de locação e o índice previsto para os reajustes. Mudou alguma coisa, salve aqui e a previsão é recalculada."
      >
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Mini titulo={contrato ? `1º ano (até ${mesLabel(inicioContrato + 12)})` : "1º ano"} valor={contrato ? brl(contrato.valorAno1) : "-"} />
          <Mini titulo={contrato ? `2º ano (de ${mesLabel(inicioContrato + 13)})` : "2º ano"} valor={contrato ? brl(contrato.valorAno2) : "-"} />
          <Mini
            titulo={`3º ano em diante: + ${contrato?.indice ?? "índice"} ao ano`}
            valor={`${pct(indicePrevisao)} ${contrato?.indicePrevisto != null ? "(previsto)" : "(últimos 12 meses)"}`}
          />
          <Mini titulo="Selic atual (para as aplicações)" valor={`${pct(selicAtual)} a.a.`} />
        </div>
        <PremissasForm
          indice12m={indiceAnual !== null ? pct(indiceAnual) : null}
          inicial={{
            inicio: contrato?.inicio ?? "",
            fim: contrato?.fim ?? "",
            valorAno1: contrato ? contrato.valorAno1.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "",
            valorAno2: contrato ? contrato.valorAno2.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "",
            indice: contrato?.indice ?? "INPC",
            indicePrevisto: contrato?.indicePrevisto != null ? String(contrato.indicePrevisto).replace(".", ",") : "",
            inquilino: contrato?.inquilino ?? "",
          }}
        />
      </Secao>

      <div className="grid gap-6 xl:grid-cols-2">
      <Secao
        titulo="Aluguéis"
        sub="Cada aluguel recebido. O líquido (bruto menos descontos) entra no retorno. A previsão usa os valores do contrato, sem os descontos, que costumam ser pontuais."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-border">
              <tr>
                <th className={th}>Mês</th>
                <th className={th}>Pago em</th>
                <th className={th}>Inquilino</th>
                <th className={thR}>Bruto</th>
                <th className={thR}>Descontos</th>
                <th className={thR}>Líquido</th>
                <th className={th}>Obs.</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {alugueis.map((a) => (
                <tr key={a.id}>
                  <td className={td}>{mesExtenso(mesIndex(a.competencia))}</td>
                  <td className={td}>{a.pagoEm ? dataBR(a.pagoEm) : "-"}</td>
                  <td className={td}>{a.inquilino || "-"}</td>
                  <td className={tdR}>{brl(a.bruto)}</td>
                  <td className={tdR}>{a.descontos ? brl(a.descontos) : "-"}</td>
                  <td className={tdR}>{brl(a.liquido)}</td>
                  <td className={`${td} min-w-[180px] text-muted-foreground`}>{a.observacao}</td>
                  <td className={`${td} text-right`}>
                    <ExcluirBotao tipo="aluguel" id={a.id} nome={`o aluguel de ${mesExtenso(mesIndex(a.competencia))}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 border-t border-border pt-5">
          <AluguelForm
            inquilino={ultimoAluguel?.inquilino ?? ""}
            bruto={ultimoAluguel ? ultimoAluguel.bruto.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : ""}
          />
        </div>
      </Secao>

      <Secao
        titulo="Aplicações na Selic"
        sub="Lance cada valor que for aplicado, na data em que aplicou. O valor aplicado não entra no retorno: entra só o que ele rende, na Selic do mês em que foi feito (vem do Banco Central se ficar em branco)."
      >
        {aplicacoes.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="border-b border-border">
                <tr>
                  <th className={th}>Data</th>
                  <th className={thR}>Aplicado</th>
                  <th className={thR}>Selic</th>
                  <th className={thR}>Vale hoje</th>
                  <th className={thR}>Rendeu</th>
                  <th className={th}>Obs.</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {aplicacoes.map((a) => {
                  const hoje = valorHoje(a);
                  return (
                    <tr key={a.id}>
                      <td className={td}>{dataBR(a.data)}</td>
                      <td className={tdR}>{brl(a.valor)}</td>
                      <td className={tdR}>{pct(a.selic)} a.a.</td>
                      <td className={tdR}>{brl(hoje)}</td>
                      <td className={`${tdR} text-emerald-700`}>{brl(hoje - a.valor)}</td>
                      <td className={`${td} text-muted-foreground`}>{a.observacao}</td>
                      <td className={`${td} text-right`}>
                        <ExcluirBotao tipo="aplicacao" id={a.id} nome={`a aplicação de ${brl(a.valor)} (${dataBR(a.data)})`} />
                      </td>
                    </tr>
                  );
                })}
                <tr className="font-semibold">
                  <td className={td}>Total</td>
                  <td className={tdR}>{brl(aplicacoes.reduce((s, a) => s + a.valor, 0))}</td>
                  <td className={td}></td>
                  <td className={tdR}>{brl(aplicacoes.reduce((s, a) => s + valorHoje(a), 0))}</td>
                  <td className={`${tdR} text-emerald-700`}>{brl(aplicacoes.reduce((s, a) => s + valorHoje(a) - a.valor, 0))}</td>
                  <td className={td} colSpan={2}></td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma aplicação lançada ainda. Por enquanto a previsão conta só os aluguéis.</p>
        )}
        <div className="mt-5 border-t border-border pt-5">
          <AplicacaoForm />
        </div>
      </Secao>
      </div>

      {r && (
        <Secao
          titulo="Retorno do capital investido"
          sub="Retorno = aluguéis recebidos + rendimento das aplicações. O valor aplicado não conta como retorno, só o que ele rende (a Selic do mês da aplicação). Saldo = retorno menos o investimento. Linhas em cinza são previsão."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="border-b border-border">
                <tr>
                  <th className={th}>Data</th>
                  <th className={th}>Aluguel</th>
                  <th className={thR}>Investimento</th>
                  <th className={thR}>Entrada</th>
                  <th className={thR}>Aplicado</th>
                  <th className={thR}>Selic</th>
                  <th className={thR}>Rendimento</th>
                  <th className={thR}>Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {r.linhas.filter((l) => !l.previsto).map((l) => (
                  <LinhaRetorno key={l.mes} l={l} />
                ))}
                <PrevisaoRetorno normal={cenario(r, false)} simulado={cenario(rSim!, true)} />
              </tbody>
            </table>
          </div>
        </Secao>
      )}

      <Secao titulo="Gastos da obra" sub="Os gastos das planilhas de construção, por mês. Clique no mês para ver os lançamentos. Gasto novo aumenta o investimento e recalcula a previsão.">
        <div className="hidden grid-cols-[1fr_100px_160px] gap-3 border-b border-border px-3 pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid">
          <span>Mês</span>
          <span className="text-right">Gastos</span>
          <span className="text-right">Valor</span>
        </div>
        <div className="divide-y divide-border/60">
          {[...lancPorMes.keys()].sort((a, b) => a - b).map((k) => {
            const g = gastos.find((x) => x.mes === k);
            return (
              <details key={k} className="group">
                <summary className="grid cursor-pointer list-none grid-cols-[1fr_100px_160px] gap-3 px-3 py-2.5 text-sm hover:bg-muted/50">
                  <span className="font-medium">
                    <span className="mr-1 inline-block text-muted-foreground transition group-open:rotate-90">›</span>
                    {mesExtenso(k)}
                  </span>
                  <span className="text-right text-muted-foreground tabular-nums">{g?.n ?? 0}</span>
                  <span className="text-right font-semibold tabular-nums">{brl(g?.valor ?? 0)}</span>
                </summary>
                <div className="overflow-x-auto pb-3 pl-6">
                  <table className="w-full min-w-[640px]">
                    <tbody className="divide-y divide-border/40">
                      {(lancPorMes.get(k) ?? []).map((l) => (
                        <tr key={l.id} className={l.tipo === "entrada" ? "text-emerald-700" : ""}>
                          <td className={`${td} w-24`}>{dataBR(l.data)}</td>
                          <td className={td}>{l.evento}</td>
                          <td className={`${td} text-muted-foreground`}>{l.fornecedor}</td>
                          <td className={`${td} text-xs text-muted-foreground`}>
                            {l.tipo === "entrada" ? "entrada de capital" : l.origem === "fora" ? "fora do caixa" : "caixa"}
                          </td>
                          <td className={tdR}>{l.tipo === "entrada" ? `+ ${brl(l.valor)}` : brl(l.valor)}</td>
                          <td className={`${td} w-16 text-right`}>
                            <ExcluirBotao tipo="lancamento" id={l.id} nome={`"${l.evento}" de ${brl(l.valor)} (${dataBR(l.data)})`} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
          {r && (
            <div className="grid grid-cols-[1fr_100px_160px] gap-3 px-3 py-2.5 text-sm font-semibold">
              <span>Total</span>
              <span className="text-right tabular-nums">{saidas.length}</span>
              <span className="text-right tabular-nums">{brl(r.custo)}</span>
            </div>
          )}
        </div>

        <div className="mt-5 border-t border-border pt-5">
          <h3 className="mb-3 text-sm font-semibold">Lançar gasto ou entrada de capital</h3>
          <LancamentoForm />
        </div>

        <div className="mt-5 grid gap-3 border-t border-border pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <Mini titulo="Entradas de capital (sócio)" valor={brl(entradasCapital)} />
          <Mini titulo="Saídas do caixa da obra" valor={brl(saidasCaixa)} />
          <Mini titulo="Saldo em caixa" valor={brl(entradasCapital - saidasCaixa)} />
          <Mini titulo="Gastos fora do caixa" valor={brl(gastosFora)} />
        </div>
      </Secao>

      <Secao titulo="Como é calculado">
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            <b className="text-foreground">Investimento:</b> todos os gastos da obra, do caixa e de fora dele. As entradas de capital do sócio só abastecem o caixa, então não
            contam de novo.
          </li>
          <li>
            <b className="text-foreground">Retorno:</b> os aluguéis recebidos mais o rendimento das aplicações. O valor aplicado não conta, só o que ele rende, todo
            mês, na Selic do mês da aplicação. O barracão se paga quando o retorno chega no investimento.
          </li>
          <li>
            <b className="text-foreground">Previsão:</b> daqui pra frente, entra todo mês o aluguel do contrato (1º ano, 2º ano e, depois, corrigido todo ano pelo
            índice do contrato, estimado pela variação dos últimos 12 meses) e as aplicações já lançadas continuam rendendo. Não supõe aplicações futuras:
            cada uma lançada recalcula o prazo.
          </li>
          <li>Selic bruta, sem descontar imposto de renda da aplicação nem do aluguel.</li>
        </ul>
      </Secao>
    </main>
  );
}
