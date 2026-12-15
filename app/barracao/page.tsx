import type { Metadata } from "next";
import { autenticado } from "@/lib/barracao/auth";
import { carregar } from "@/lib/barracao/db";
import { calcular, historicoPrevisoes, mesIndex, mesLabel, type Previsao } from "@/lib/barracao/calc";
import { AluguelForm, AporteForm, ExcluirBotao, LoginForm } from "./forms";
import { sair } from "./actions";

export const metadata: Metadata = {
  title: "Barracão",
  robots: { index: false, follow: false },
};

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const mesISO = (iso: string) => mesLabel(mesIndex(iso));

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

function Secao({ titulo, children, sub }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card shadow-sm p-5 md:p-6">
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

  const { aportes, alugueis } = await carregar();
  const r = calcular(aportes, alugueis);
  const historico = historicoPrevisoes(aportes, alugueis);
  const ultimoAluguel = alugueis.at(-1);
  const recuperado = r && r.totalInvestido > 0 ? Math.min(100, (r.totalRecebido / r.totalInvestido) * 100) : 0;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 md:px-6 md:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Barracão</h1>
          <p className="text-sm text-muted-foreground">Rod. do Caqui, 2730 · Campina Grande do Sul/PR · investimentos, aluguéis e payback</p>
        </div>
        <form action={sair}>
          <button className="text-sm text-muted-foreground hover:text-foreground">Sair</button>
        </form>
      </header>

      {r ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card titulo="Total investido" valor={brl(r.totalInvestido)} detalhe={`${aportes.length} ${aportes.length === 1 ? "investimento" : "investimentos"}`} />
            <Card
              titulo="Aluguel recebido"
              valor={brl(r.totalRecebido)}
              detalhe={`${alugueis.length} ${alugueis.length === 1 ? "mês" : "meses"} · referência ${brl(r.aluguelReferencia)}/mês`}
            />
            <Card
              titulo="Se paga em (sem Selic)"
              valor={r.simples.meses === null ? "sem aluguel" : r.simples.meses === 0 ? "já se pagou" : duracao(r.simples.meses)}
              detalhe={
                r.simples.mes !== null && r.simples.meses ? (
                  <>em {mesLabel(r.simples.mes)} · faltam {brl(r.simples.falta)}</>
                ) : undefined
              }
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

          <div className="rounded-xl border border-border bg-card shadow-sm p-5">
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
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          Cadastre o primeiro investimento para o cálculo aparecer.
        </p>
      )}

      <Secao
        titulo="Investimentos"
        sub="Cada investimento guarda a Selic do mês em que foi feito. Se deixar a Selic em branco, ela vem do Banco Central (meta Selic do mês)."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-border">
              <tr>
                <th className={th}>Mês</th>
                <th className={th}>Descrição</th>
                <th className={thR}>Valor</th>
                <th className={thR}>Selic no mês</th>
                <th className={thR}>Valeria hoje na Selic</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {aportes.map((a) => (
                <tr key={a.id}>
                  <td className={td}>{mesISO(a.data)}</td>
                  <td className={td}>{a.descricao || "-"}</td>
                  <td className={tdR}>{brl(a.valor)}</td>
                  <td className={tdR}>{pct(a.selic)} a.a.</td>
                  <td className={tdR}>{brl(r?.valorHoje.get(a.id) ?? a.valor)}</td>
                  <td className={`${td} text-right`}>
                    <ExcluirBotao tipo="aporte" id={a.id} nome={`o investimento de ${brl(a.valor)} (${mesISO(a.data)})`} />
                  </td>
                </tr>
              ))}
              {r && (
                <tr className="font-semibold">
                  <td className={td} colSpan={2}>Total</td>
                  <td className={tdR}>{brl(r.totalInvestido)}</td>
                  <td className={td}></td>
                  <td className={tdR}>{brl([...r.valorHoje.values()].reduce((s, v) => s + v, 0))}</td>
                  <td className={td}></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-5 border-t border-border pt-5">
          <AporteForm />
        </div>
      </Secao>

      <Secao titulo="Aluguéis" sub="O líquido (bruto menos descontos) é o que entra no cálculo. A projeção usa o bruto do último mês, porque os descontos costumam ser pontuais.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-border">
              <tr>
                <th className={th}>Mês</th>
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
                  <td className={td}>{mesISO(a.competencia)}</td>
                  <td className={td}>{a.inquilino || "-"}</td>
                  <td className={tdR}>{brl(a.bruto)}</td>
                  <td className={tdR}>{a.descontos ? brl(a.descontos) : "-"}</td>
                  <td className={tdR}>{brl(a.liquido)}</td>
                  <td className={`${td} text-muted-foreground`}>{a.observacao}</td>
                  <td className={`${td} text-right`}>
                    <ExcluirBotao tipo="aluguel" id={a.id} nome={`o aluguel de ${mesISO(a.competencia)}`} />
                  </td>
                </tr>
              ))}
              {alugueis.length > 0 && (
                <tr className="font-semibold">
                  <td className={td} colSpan={2}>Total</td>
                  <td className={tdR}>{brl(alugueis.reduce((s, a) => s + a.bruto, 0))}</td>
                  <td className={tdR}>{brl(alugueis.reduce((s, a) => s + a.descontos, 0))}</td>
                  <td className={tdR}>{brl(alugueis.reduce((s, a) => s + a.liquido, 0))}</td>
                  <td className={td} colSpan={2}></td>
                </tr>
              )}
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
        <Secao titulo="Como a previsão mudou a cada investimento" sub="Recalculado com o que existia até o mês de cada investimento.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="border-b border-border">
                <tr>
                  <th className={th}>Investimento</th>
                  <th className={thR}>Valor</th>
                  <th className={thR}>Investido até ali</th>
                  <th className={thR}>Se pagaria (sem Selic)</th>
                  <th className={thR}>Se pagaria (com Selic)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {historico.map(({ aporte, investidoAcumulado, resultado }) => (
                  <tr key={aporte.id}>
                    <td className={td}>
                      {mesISO(aporte.data)} {aporte.descricao && <span className="text-muted-foreground">· {aporte.descricao}</span>}
                    </td>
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
            <b className="text-foreground">Sem Selic:</b> (total investido menos o aluguel líquido já recebido) dividido pelo aluguel de referência.
          </li>
          <li>
            <b className="text-foreground">Com Selic:</b> cada investimento é corrigido todo mês pela Selic do mês em que foi feito, como se o dinheiro tivesse
            ficado aplicado. O aluguel de cada mês abate esse saldo corrigido. O barracão se paga quando o saldo zera. Se o aluguel for menor que o rendimento
            do saldo, ele nunca zera, e a tela avisa.
          </li>
          <li>Selic bruta, sem descontar imposto de renda da aplicação nem do aluguel.</li>
        </ul>
      </Secao>
    </main>
  );
}
