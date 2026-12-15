import type { Metadata } from "next";
import { autenticado } from "@/lib/barracao/auth";
import { carregar } from "@/lib/barracao/db";
import {
  aportesPorMes,
  calcular,
  historicoPrevisoes,
  mesExtenso,
  mesIndex,
  mesLabel,
  type Previsao,
} from "@/lib/barracao/calc";
import { AluguelForm, ExcluirBotao, LancamentoForm, LoginForm } from "./forms";
import { sair } from "./actions";

export const metadata: Metadata = {
  title: "Barracão",
  robots: { index: false, follow: false },
};

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const MESES_PREVISTOS = 12;

const duracao = (meses: number) => {
  if (meses <= 0) return "já se pagou";
  const a = Math.floor(meses / 12);
  const m = meses % 12;
  const partes = [a && `${a} ${a === 1 ? "ano" : "anos"}`, m && `${m} ${m === 1 ? "mês" : "meses"}`].filter(Boolean);
  return partes.join(" e ");
};

const quando = (p: Previsao) =>
  p.meses === null || p.mes === null ? "não se paga" : p.meses === 0 ? "já se pagou" : `${duracao(p.meses)} (${mesLabel(p.mes)})`;

function Card({ titulo, valor, detalhe, destaque }: { titulo: string; valor: string; detalhe?: React.ReactNode; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border p-5 ${destaque ? "border-emerald-300 bg-emerald-50" : "border-border bg-card shadow-sm"}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{titulo}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums">{valor}</p>
      {detalhe && <div className="mt-1 text-sm text-muted-foreground">{detalhe}</div>}
    </div>
  );
}

function Mini({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{valor}</p>
      {detalhe && <p className="text-xs text-muted-foreground">{detalhe}</p>}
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
const negativo = (v: number) => (v < -0.005 ? "text-red-600" : "text-emerald-700");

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

  const { lancamentos, alugueis, selic } = await carregar();
  const aportes = aportesPorMes(lancamentos, selic);
  const r = calcular(aportes, alugueis);
  const historico = historicoPrevisoes(aportes, alugueis);
  const ultimoAluguel = alugueis.at(-1);
  const recuperado = r && r.totalInvestido > 0 ? Math.min(100, (r.totalRecebido / r.totalInvestido) * 100) : 0;

  const saidas = lancamentos.filter((l) => l.tipo === "saida");
  const entradasCapital = lancamentos.filter((l) => l.tipo === "entrada").reduce((s, l) => s + l.valor, 0);
  const saidasCaixa = saidas.filter((l) => l.origem === "caixa").reduce((s, l) => s + l.valor, 0);
  const gastosFora = saidas.filter((l) => l.origem === "fora").reduce((s, l) => s + l.valor, 0);
  const lancPorMes = new Map<number, typeof lancamentos>();
  for (const l of lancamentos) {
    const k = mesIndex(l.data);
    lancPorMes.set(k, [...(lancPorMes.get(k) ?? []), l]);
  }

  // Retorno do capital: uma linha por aluguel recebido, como na planilha
  const investidoAte = (k: number) => aportes.filter((a) => a.id <= k).reduce((s, a) => s + a.valor, 0);
  let entradasAcum = 0;
  const linhasRetorno = alugueis.map((a) => {
    const k = mesIndex(a.competencia);
    entradasAcum += a.liquido;
    const investido = investidoAte(k);
    return { a, k, investido, saldo: entradasAcum - investido, saldoSelic: -(r?.saldoSelicPorMes.get(k) ?? investido - entradasAcum) };
  });
  const previstas =
    r && r.aluguelReferencia > 0
      ? Array.from({ length: MESES_PREVISTOS }, (_, i) => {
          const k = r.mesBase + 1 + i;
          const saldo = r.totalRecebido + r.aluguelReferencia * (i + 1) - r.totalInvestido;
          const sel = r.projecaoSelicPorMes.get(k);
          return { k, saldo, saldoSelic: sel === undefined ? null : -sel };
        })
      : [];

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 md:px-6 md:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Barracão</h1>
          <p className="text-sm text-muted-foreground">Rod. do Caqui, 2730 · Campina Grande do Sul/PR · gastos da obra, aluguéis e retorno do capital</p>
        </div>
        <form action={sair}>
          <button className="text-sm text-muted-foreground hover:text-foreground">Sair</button>
        </form>
      </header>

      {r ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card
              titulo="Total investido"
              valor={brl(r.totalInvestido)}
              detalhe={`${saidas.length} gastos · ${mesLabel(aportes[0].id)} a ${mesLabel(aportes.at(-1)!.id)}`}
            />
            <Card
              titulo="Aluguel recebido"
              valor={brl(r.totalRecebido)}
              detalhe={`${alugueis.length} ${alugueis.length === 1 ? "mês" : "meses"} · referência ${brl(r.aluguelReferencia)}/mês`}
            />
            <Card
              titulo="Se paga em (sem Selic)"
              valor={r.simples.meses === null ? "sem aluguel" : r.simples.meses === 0 ? "já se pagou" : duracao(r.simples.meses)}
              detalhe={r.simples.mes !== null && r.simples.meses ? <>em {mesLabel(r.simples.mes)} · faltam {brl(r.simples.falta)}</> : undefined}
            />
            <Card
              destaque
              titulo="Se paga em (com Selic)"
              valor={r.selic.meses === null ? "não se paga" : r.selic.meses === 0 ? "já se pagou" : duracao(r.selic.meses)}
              detalhe={
                r.selic.mes !== null && r.selic.meses ? (
                  <>em {mesLabel(r.selic.mes)} · faltam {brl(r.selic.saldoCorrigido)} corrigidos</>
                ) : r.selic.meses === null && r.aluguelReferencia > 0 ? (
                  <>o aluguel ({brl(r.aluguelReferencia)}) é menor que o rendimento do saldo na Selic ({brl(r.selic.jurosMes)}/mês)</>
                ) : undefined
              }
            />
          </div>

          <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Recuperado do valor investido (sem Selic)</span>
              <span className="font-semibold tabular-nums">{pct(recuperado)}</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400" style={{ width: `${recuperado}%` }} />
            </div>
            {r.aluguelReferencia > 0 && (
              <p className="mt-3 text-sm text-muted-foreground">
                Hoje o saldo ainda não recuperado renderia <b className="text-foreground">{brl(r.selic.jurosMes)}/mês</b> na Selic. O aluguel cobre{" "}
                <b className="text-foreground">{pct(Math.min(r.selic.coberturaJuros * 100, 99999))}</b> disso
                {r.selic.coberturaJuros >= 1
                  ? ", então o saldo corrigido diminui todo mês e o barracão chega a se pagar mesmo contando a Selic."
                  : ", então o saldo corrigido cresce mais rápido do que o aluguel abate: com a Selic nesse nível, o dinheiro aplicado renderia mais."}
              </p>
            )}
          </div>

          <Secao
            titulo="Retorno do capital investido"
            sub="Uma linha por aluguel recebido. Saldo = aluguéis recebidos menos o investido. Na última coluna, o investido é corrigido pela Selic do mês de cada gasto. As linhas em cinza são previsão com o aluguel de referência."
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px]">
                <thead className="border-b border-border">
                  <tr>
                    <th className={th}>Data</th>
                    <th className={th}>Aluguel</th>
                    <th className={thR}>Investimento</th>
                    <th className={thR}>Entrada</th>
                    <th className={thR}>Saldo</th>
                    <th className={thR}>Saldo com Selic</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {linhasRetorno.map(({ a, k, investido, saldo, saldoSelic }) => (
                    <tr key={a.id}>
                      <td className={td}>{a.pagoEm ? dataBR(a.pagoEm) : "-"}</td>
                      <td className={td}>{mesExtenso(k)}</td>
                      <td className={tdR}>{brl(investido)}</td>
                      <td className={tdR}>{brl(a.liquido)}</td>
                      <td className={`${tdR} font-semibold ${negativo(saldo)}`}>{brl(saldo)}</td>
                      <td className={`${tdR} ${negativo(saldoSelic)}`}>{brl(saldoSelic)}</td>
                    </tr>
                  ))}
                  {previstas.map(({ k, saldo, saldoSelic }) => (
                    <tr key={`p${k}`} className="text-muted-foreground">
                      <td className={td}>previsto</td>
                      <td className={td}>{mesExtenso(k)}</td>
                      <td className={tdR}>{brl(r.totalInvestido)}</td>
                      <td className={tdR}>{brl(r.aluguelReferencia)}</td>
                      <td className={tdR}>{brl(saldo)}</td>
                      <td className={tdR}>{saldoSelic === null ? "-" : brl(saldoSelic)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className={td} colSpan={2}>Total</td>
                    <td className={tdR}>{brl(r.totalInvestido)}</td>
                    <td className={tdR}>{brl(r.totalRecebido)}</td>
                    <td className={`${tdR} ${negativo(r.totalRecebido - r.totalInvestido)}`}>{brl(r.totalRecebido - r.totalInvestido)}</td>
                    <td className={`${tdR} ${negativo(-r.selic.saldoCorrigido)}`}>{brl(-r.selic.saldoCorrigido)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              Zera sem Selic: <b className="text-foreground">{quando(r.simples)}</b>. Zera com Selic: <b className="text-foreground">{quando(r.selic)}</b>.
            </p>
          </Secao>
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Lance o primeiro gasto para o cálculo aparecer.</p>
      )}

      <Secao
        titulo="Investimento por mês"
        sub="Soma dos gastos de cada mês (caixa da obra e fora do caixa) e a Selic daquele mês (meta Selic do Banco Central). Clique no mês para ver os lançamentos."
      >
        <div className="hidden grid-cols-[1fr_90px_150px_120px_160px] gap-3 border-b border-border px-3 pb-2 sm:grid">
          <span className={th.replace("px-3 py-2 ", "")}>Mês</span>
          <span className={`${th.replace("px-3 py-2 ", "")} text-right`}>Gastos</span>
          <span className={`${th.replace("px-3 py-2 ", "")} text-right`}>Investido</span>
          <span className={`${th.replace("px-3 py-2 ", "")} text-right`}>Selic no mês</span>
          <span className={`${th.replace("px-3 py-2 ", "")} text-right`}>Valeria hoje</span>
        </div>
        <div className="divide-y divide-border/60">
          {aportes.map((a) => (
            <details key={a.id} className="group">
              <summary className="grid cursor-pointer list-none grid-cols-2 gap-x-3 gap-y-1 px-3 py-2.5 text-sm hover:bg-muted/50 sm:grid-cols-[1fr_90px_150px_120px_160px]">
                <span className="font-medium">
                  <span className="mr-1 inline-block text-muted-foreground transition group-open:rotate-90">›</span>
                  {mesExtenso(a.id)}
                </span>
                <span className="text-right text-muted-foreground tabular-nums">{a.descricao}</span>
                <span className="text-right font-semibold tabular-nums">{brl(a.valor)}</span>
                <span className="text-right tabular-nums">{pct(a.selic)} a.a.</span>
                <span className="text-right tabular-nums text-muted-foreground">{brl(r?.valorHoje.get(a.id) ?? a.valor)}</span>
              </summary>
              <div className="overflow-x-auto pb-3 pl-6">
                <table className="w-full min-w-[640px]">
                  <tbody className="divide-y divide-border/40">
                    {(lancPorMes.get(a.id) ?? []).map((l) => (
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
          ))}
          {r && (
            <div className="grid grid-cols-2 gap-x-3 px-3 py-2.5 text-sm font-semibold sm:grid-cols-[1fr_90px_150px_120px_160px]">
              <span>Total</span>
              <span className="text-right tabular-nums">{saidas.length}</span>
              <span className="text-right tabular-nums">{brl(r.totalInvestido)}</span>
              <span />
              <span className="text-right tabular-nums">{brl([...r.valorHoje.values()].reduce((s, v) => s + v, 0))}</span>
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

      <Secao titulo="Aluguéis" sub="O líquido (bruto menos descontos) é o que entra no retorno. A previsão usa o bruto do último mês, porque os descontos costumam ser pontuais.">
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

      {historico.length > 0 && (
        <Secao
          titulo="Como a previsão mudou a cada mês de obra"
          sub="Recalculado com o que tinha sido investido até cada mês. Antes do primeiro aluguel, supõe que o aluguel começaria no mês seguinte."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="border-b border-border">
                <tr>
                  <th className={th}>Mês</th>
                  <th className={thR}>Investido no mês</th>
                  <th className={thR}>Investido até ali</th>
                  <th className={thR}>Se pagaria (sem Selic)</th>
                  <th className={thR}>Se pagaria (com Selic)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {historico.map(({ aporte, investidoAcumulado, resultado }) => (
                  <tr key={aporte.id}>
                    <td className={td}>{mesExtenso(aporte.id)}</td>
                    <td className={tdR}>{brl(aporte.valor)}</td>
                    <td className={tdR}>{brl(investidoAcumulado)}</td>
                    <td className={tdR}>{resultado ? quando(resultado.simples) : "-"}</td>
                    <td className={tdR}>{resultado ? quando(resultado.selic) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Secao>
      )}

      <Secao titulo="Como é calculado">
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            <b className="text-foreground">Investimento:</b> todos os gastos da obra, do caixa e de fora dele. As entradas de capital do sócio só abastecem o caixa, então não
            contam de novo.
          </li>
          <li>
            <b className="text-foreground">Sem Selic:</b> (total investido menos o aluguel líquido já recebido) dividido pelo aluguel de referência.
          </li>
          <li>
            <b className="text-foreground">Com Selic:</b> o dinheiro gasto em cada mês é corrigido todo mês pela Selic daquele mês, como se tivesse ficado aplicado. O aluguel
            de cada mês abate esse saldo corrigido. O barracão se paga quando o saldo zera. Se o aluguel for menor que o rendimento do saldo, ele nunca zera, e a tela avisa.
          </li>
          <li>Selic bruta, sem descontar imposto de renda da aplicação nem do aluguel.</li>
        </ul>
      </Secao>
    </main>
  );
}
