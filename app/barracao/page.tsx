import type { Metadata } from "next";
import { autenticado } from "@/lib/barracao/auth";
import { carregar } from "@/lib/barracao/db";
import { calcular, gastosPorMes, mesExtenso, mesIndex, mesLabel, valorHoje, type Previsao } from "@/lib/barracao/calc";
import { AluguelForm, AplicacaoForm, ExcluirBotao, LancamentoForm, LoginForm } from "./forms";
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
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm md:p-6">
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

  const { lancamentos, alugueis, aplicacoes, selicAtual } = await carregar();
  const r = calcular(lancamentos, alugueis, aplicacoes, { selicAtual });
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
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 md:px-6 md:py-12">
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
              detalhe={`${brl(r.recebido)} de aluguel + ${brl(r.rendimento)} de Selic`}
            />
            <Card
              destaque
              titulo="Se paga em"
              valor={r.comSelic.meses === null ? "sem aluguel" : duracao(r.comSelic.meses)}
              detalhe={r.comSelic.mes !== null ? `em ${mesLabel(r.comSelic.mes)} · aluguel + rendimento das aplicações` : undefined}
            />
          </div>

          <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Quanto do investimento já voltou (aluguel + Selic)</span>
              <span className="font-semibold tabular-nums">{pct(recuperadoPct)}</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400" style={{ width: `${recuperadoPct}%` }} />
            </div>
            {r.aluguelReferencia > 0 && (
              <p className="mt-3 text-sm text-muted-foreground">
                Previsão: todo mês entra o aluguel de <b className="text-foreground">{brl(r.aluguelReferencia)}</b> e são aplicados{" "}
                <b className="text-foreground">{brl(r.aplicacaoPrevista)}</b>{" "}
                {r.aplicacaoPrevistaEstimada ? "(o aluguel inteiro, enquanto nenhuma aplicação for lançada)" : "(a média aplicada por mês até agora)"} na Selic atual de{" "}
                <b className="text-foreground">{pct(r.selicAtual)} a.a.</b> Faltam <b className="text-foreground">{brl(Math.max(0, r.custo - r.recuperado))}</b>.
              </p>
            )}
          </div>

          <Secao
            titulo="Retorno do capital investido"
            sub="O aluguel inteiro conta como retorno. O que é aplicado rende, todo mês, a Selic do mês da aplicação. Saldo = aluguéis + rendimento menos o investimento. Linhas em cinza são previsão."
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
                  {r.linhas.map((l) => (
                    <tr key={l.mes} className={l.previsto ? "text-muted-foreground" : ""}>
                      <td className={td}>{l.previsto ? "previsto" : l.aluguel?.pagoEm ? dataBR(l.aluguel.pagoEm) : "-"}</td>
                      <td className={td}>{mesExtenso(l.mes)}</td>
                      <td className={tdR}>{brl(l.investimento)}</td>
                      <td className={tdR}>{brl(l.entrada)}</td>
                      <td className={tdR}>{l.aplicado ? brl(l.aplicado) : "-"}</td>
                      <td className={tdR}>{l.selic === null ? "-" : pct(l.selic)}</td>
                      <td className={tdR}>{l.rendimento ? brl(l.rendimento) : "-"}</td>
                      <td className={`${tdR} ${l.previsto ? "" : `font-semibold ${cor(l.saldo)}`}`}>{brl(l.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              Se paga em <b className="text-foreground">{quando(r.comSelic)}</b>, contando os aluguéis e o rendimento das aplicações.
            </p>
          </Secao>
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Lance o primeiro gasto da obra para o cálculo aparecer.</p>
      )}

      <Secao
        titulo="Aluguéis"
        sub="Cada aluguel recebido. O líquido (bruto menos descontos) entra no retorno. A previsão usa o bruto do último mês, porque os descontos costumam ser pontuais."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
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
                  <td className={`${td} text-muted-foreground`}>{a.observacao}</td>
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
        sub="Lance cada valor que for aplicado, na data em que aplicou. Pode ser só uma parte do aluguel. Cada aplicação rende a Selic do mês em que foi feita (vem do Banco Central se ficar em branco)."
      >
        {aplicacoes.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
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
          <p className="text-sm text-muted-foreground">Nenhuma aplicação lançada ainda. Enquanto isso, a previsão supõe que o aluguel inteiro seja aplicado todo mês.</p>
        )}
        <div className="mt-5 border-t border-border pt-5">
          <AplicacaoForm />
        </div>
      </Secao>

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
            <b className="text-foreground">Aluguel + Selic:</b> todo aluguel recebido conta como retorno. O que for aplicado rende, todo mês, a Selic do mês da
            aplicação. O barracão se paga quando aluguéis + rendimento chegam no investimento.
          </li>
          <li>
            <b className="text-foreground">Previsão:</b> daqui pra frente, entra todo mês o aluguel contratado (bruto do último mês) e é aplicada a média mensal das
            aplicações lançadas, na Selic atual. Sem aplicação lançada, supõe o aluguel inteiro.
          </li>
          <li>Selic bruta, sem descontar imposto de renda da aplicação nem do aluguel.</li>
        </ul>
      </Secao>
    </main>
  );
}
