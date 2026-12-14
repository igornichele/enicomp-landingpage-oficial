import "server-only";

// Meta Selic (% a.a.) vigente no mês, pela série 432 do SGS do Banco Central.
// Usa o valor do dia 15 do mês (ou o último dia com dado até lá).
export async function selicDoMes(dataISO: string): Promise<number | null> {
  const [a, m] = dataISO.split("-");
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial=01/${m}/${a}&dataFinal=15/${m}/${a}`;
  try {
    const res = await fetch(url, { cache: "force-cache", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const dados = (await res.json()) as { data: string; valor: string }[];
    const ultimo = dados.at(-1);
    return ultimo ? Number(ultimo.valor) : null;
  } catch {
    return null;
  }
}
