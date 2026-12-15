"use client";

import { useActionState, useRef, useEffect, useTransition } from "react";
import { adicionarAluguel, adicionarAporte, entrar, excluir, type Estado } from "./actions";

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

export function AporteForm() {
  const [estado, acao, pendente] = useActionState(adicionarAporte, undefined);
  const ref = useLimparAoSalvar(estado);
  return (
    <form ref={ref} action={acao} className="grid gap-3 sm:grid-cols-[140px_1fr_150px_130px_auto] sm:items-end">
      <div>
        <label className={rotulo}>Mês</label>
        <input name="mes" type="month" required className={campo} />
      </div>
      <div>
        <label className={rotulo}>Descrição</label>
        <input name="descricao" placeholder="Ex.: telhado, terreno, portão" className={campo} />
      </div>
      <div>
        <label className={rotulo}>Valor (R$)</label>
        <input name="valor" inputMode="decimal" required placeholder="10.000,00" className={campo} />
      </div>
      <div>
        <label className={rotulo}>Selic % a.a.</label>
        <input name="selic" inputMode="decimal" placeholder="automática" className={campo} />
      </div>
      <button className={botao} disabled={pendente}>{pendente ? "Salvando..." : "Adicionar"}</button>
      <div className="sm:col-span-5">
        <Aviso estado={estado} />
      </div>
    </form>
  );
}

export function AluguelForm({ inquilino, bruto }: { inquilino: string; bruto: string }) {
  const [estado, acao, pendente] = useActionState(adicionarAluguel, undefined);
  const ref = useLimparAoSalvar(estado);
  return (
    <form ref={ref} action={acao} className="grid gap-3 sm:grid-cols-[140px_1fr_130px_130px_1fr_auto] sm:items-end">
      <div>
        <label className={rotulo}>Mês</label>
        <input name="mes" type="month" required className={campo} />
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
      <div>
        <label className={rotulo}>Observação</label>
        <input name="observacao" placeholder="Ex.: água e esgoto" className={campo} />
      </div>
      <button className={botao} disabled={pendente}>{pendente ? "Salvando..." : "Adicionar"}</button>
      <div className="sm:col-span-6">
        <Aviso estado={estado} />
      </div>
    </form>
  );
}

export function ExcluirBotao({ tipo, id, nome }: { tipo: "aporte" | "aluguel"; id: number; nome: string }) {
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
