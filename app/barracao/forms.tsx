"use client";

import { useActionState, useRef, useEffect, useState, useTransition } from "react";
import { adicionarAluguel, adicionarAplicacao, adicionarLancamento, salvarPremissas, entrar, excluir, type Estado } from "./actions";

const campo =
  "w-full rounded-md border border-border bg-white px-3 py-2 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20";
const rotulo = "mb-1 block text-xs font-medium text-muted-foreground";
const botao =
  "rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60";

function Aviso({ estado }: { estado: Estado }) {
  if (!estado) return null;
  if (estado.erro) return <p className="text-sm text-red-600">{estado.erro}</p>;
  return <p className="text-sm text-emerald-700 font-medium">{estado.ok}</p>;
}

function useLimparAoSalvar(estado: Estado) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok) ref.current?.reset();
  }, [estado]);
  return ref;
}

export function LoginForm() {
  const [estado, acao, pendente] = useActionState(entrar, undefined);
  return (
    <form action={acao} className="space-y-3">
      <label className={rotulo} htmlFor="senha">Senha</label>
      <input id="senha" name="senha" type="password" autoFocus required className={campo} />
      <button className={`${botao} w-full`} disabled={pendente}>{pendente ? "Entrando..." : "Entrar"}</button>
      <Aviso estado={estado} />
    </form>
  );
}

export function LancamentoForm() {
  const [estado, acao, pendente] = useActionState(adicionarLancamento, undefined);
  const ref = useLimparAoSalvar(estado);
  return (
    <form ref={ref} action={acao} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[150px_150px_1fr_1fr_130px_150px_auto] lg:items-end">
      <div>
        <label className={rotulo}>Data</label>
        <input name="data" type="date" required className={campo} />
      </div>
      <div>
        <label className={rotulo}>Tipo</label>
        <select name="tipo" className={campo} defaultValue="saida">
          <option value="saida">Gasto</option>
          <option value="entrada">Entrada de capital</option>
        </select>
      </div>
      <div>
        <label className={rotulo}>Evento</label>
        <input name="evento" required placeholder="Ex.: material de construção" className={campo} />
      </div>
      <div>
        <label className={rotulo}>Fornecedor</label>
        <input name="fornecedor" placeholder="Ex.: Leal" className={campo} />
      </div>
      <div>
        <label className={rotulo}>Valor (R$)</label>
        <input name="valor" inputMode="decimal" required placeholder="1.000,00" className={campo} />
      </div>
      <div>
        <label className={rotulo}>Pago por</label>
        <select name="origem" className={campo} defaultValue="caixa">
          <option value="caixa">Caixa da obra</option>
          <option value="fora">Fora do caixa</option>
        </select>
      </div>
      <button className={botao} disabled={pendente}>{pendente ? "Salvando..." : "Lançar"}</button>
      <div className="sm:col-span-2 lg:col-span-7">
        <Aviso estado={estado} />
      </div>
    </form>
  );
}

export function AluguelForm({ inquilino, bruto }: { inquilino: string; bruto: string }) {
  const [estado, acao, pendente] = useActionState(adicionarAluguel, undefined);
  const ref = useLimparAoSalvar(estado);
  return (
    <form ref={ref} action={acao} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:items-end">
      <div>
        <label className={rotulo}>Mês do aluguel</label>
        <input name="mes" type="month" required className={campo} />
      </div>
      <div>
        <label className={rotulo}>Pago em</label>
        <input name="pago_em" type="date" className={campo} />
      </div>
      <div>
        <label className={rotulo}>Inquilino</label>
        <input name="inquilino" defaultValue={inquilino} className={campo} />
      </div>
      <div>
        <label className={rotulo}>Bruto (R$)</label>
        <input name="bruto" inputMode="decimal" required defaultValue={bruto} className={campo} />
      </div>
      <div>
        <label className={rotulo}>Descontos (R$)</label>
        <input name="descontos" inputMode="decimal" placeholder="0,00" className={campo} />
      </div>
      <div className="sm:col-span-2">
        <label className={rotulo}>Observação</label>
        <input name="observacao" placeholder="Ex.: água e esgoto" className={campo} />
      </div>
      <button className={botao} disabled={pendente}>{pendente ? "Salvando..." : "Adicionar"}</button>
      <div className="sm:col-span-2 lg:col-span-3">
        <Aviso estado={estado} />
      </div>
    </form>
  );
}

export function AplicacaoForm() {
  const [estado, acao, pendente] = useActionState(adicionarAplicacao, undefined);
  const ref = useLimparAoSalvar(estado);
  return (
    <form ref={ref} action={acao} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:items-end">
      <div>
        <label className={rotulo}>Data da aplicação</label>
        <input name="data" type="date" required className={campo} />
      </div>
      <div>
        <label className={rotulo}>Valor aplicado (R$)</label>
        <input name="valor" inputMode="decimal" required placeholder="5.000,00" className={campo} />
      </div>
      <div>
        <label className={rotulo}>Selic % a.a.</label>
        <input name="selic" inputMode="decimal" placeholder="automática" className={campo} />
      </div>
      <div className="sm:col-span-2">
        <label className={rotulo}>Observação</label>
        <input name="observacao" placeholder="Ex.: CDB, Tesouro Selic" className={campo} />
      </div>
      <button className={botao} disabled={pendente}>{pendente ? "Salvando..." : "Lançar aplicação"}</button>
      <div className="sm:col-span-2 lg:col-span-3">
        <Aviso estado={estado} />
      </div>
    </form>
  );
}

type PremissasIniciais = {
  inicio: string;
  fim: string;
  valorAno1: string;
  valorAno2: string;
  indice: string;
  indicePrevisto: string;
  inquilino: string;
};

export function PremissasForm({ inicial, indice12m }: { inicial: PremissasIniciais; indice12m: string | null }) {
  const [estado, acao, pendente] = useActionState(salvarPremissas, undefined);
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
      <div>
        <label className={rotulo}>Início do contrato</label>
        <input name="inicio" type="date" required defaultValue={inicial.inicio} className={campo} />
      </div>
      <div>
        <label className={rotulo}>Fim do contrato</label>
        <input name="fim" type="date" required defaultValue={inicial.fim} className={campo} />
      </div>
      <div>
        <label className={rotulo}>Aluguel do 1º ano (R$)</label>
        <input name="valor_ano1" inputMode="decimal" required defaultValue={inicial.valorAno1} className={campo} />
      </div>
      <div>
        <label className={rotulo}>Aluguel do 2º ano (R$)</label>
        <input name="valor_ano2" inputMode="decimal" required defaultValue={inicial.valorAno2} className={campo} />
      </div>
      <div>
        <label className={rotulo}>Índice de reajuste (3º ano em diante)</label>
        <input name="indice" defaultValue={inicial.indice} className={campo} />
      </div>
      <div>
        <label className={rotulo}>{inicial.indice || "Índice"} previsto (% ao ano)</label>
        <input
          name="indice_previsto"
          inputMode="decimal"
          defaultValue={inicial.indicePrevisto}
          placeholder={indice12m ? `${indice12m} (últimos 12 meses)` : "últimos 12 meses"}
          className={campo}
        />
      </div>
      <div>
        <label className={rotulo}>Inquilino</label>
        <input name="inquilino" defaultValue={inicial.inquilino} className={campo} />
      </div>
      <button className={botao} disabled={pendente}>{pendente ? "Salvando..." : "Salvar premissas"}</button>
      <div className="sm:col-span-2 lg:col-span-4">
        <Aviso estado={estado} />
      </div>
    </form>
  );
}

// Linhas previstas da tabela de retorno: os próximos 12 meses, "Ver toda a
// previsão" até se pagar e, aberta, a simulação aplicando todo o aluguel.
type Cenario = { proximas: React.ReactNode[]; resto: React.ReactNode[]; ate: string; resumo: React.ReactNode };

export function PrevisaoRetorno({ normal, simulado }: { normal: Cenario; simulado: Cenario }) {
  const [aberto, setAberto] = useState(false);
  const [simular, setSimular] = useState(false);
  const c = aberto && simular ? simulado : normal;
  return (
    <>
      {c.proximas}
      {aberto && c.resto}
      <tr>
        <td colSpan={8} className="px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setAberto(!aberto)}
              className="text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              {aberto ? "Mostrar só os próximos 12 meses" : `Ver toda a previsão (até ${normal.ate})`}
            </button>
            {aberto && (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={simular} onChange={(e) => setSimular(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
                Simular aplicando todo o aluguel líquido, todo mês
              </label>
            )}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{c.resumo}</p>
        </td>
      </tr>
    </>
  );
}

export function ExcluirBotao({ tipo, id, nome }: { tipo: "lancamento" | "aluguel" | "aplicacao"; id: number; nome: string }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={pendente}
      onClick={() => {
        if (confirm(`Excluir ${nome}?`)) iniciar(() => excluir(tipo, id));
      }}
      className="text-xs text-muted-foreground hover:text-red-600 disabled:opacity-50"
    >
      {pendente ? "..." : "excluir"}
    </button>
  );
}
