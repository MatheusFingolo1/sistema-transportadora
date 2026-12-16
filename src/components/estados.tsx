import { NOME_ESTADO_CONC, NOME_STATUS_VIAGEM, type EstadoConc } from "@/lib/viagens";

/** Estado da conciliação: cor + nome em texto (a cor nunca é o único indicador). */
const COR_CONC: Record<EstadoConc, string> = {
  pendente: "bg-red-100 text-red-900 ring-red-300",
  avancado_baixa: "bg-purple-100 text-purple-900 ring-purple-300",
  concluida: "bg-emerald-100 text-emerald-900 ring-emerald-300",
};
const ICONE_CONC: Record<EstadoConc, string> = { pendente: "●", avancado_baixa: "◆", concluida: "✔" };
const COR_SIMPLES: Record<EstadoConc, string> = { pendente: "Vermelho", avancado_baixa: "Roxo", concluida: "Verde" };

export function EstadoConciliacao({ estado, curto }: { estado: EstadoConc; curto?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${COR_CONC[estado]}`}
      title={`${COR_SIMPLES[estado]}: ${NOME_ESTADO_CONC[estado]}`}
      data-estado={estado}
    >
      <span aria-hidden>{ICONE_CONC[estado]}</span>
      {curto ? { pendente: "Pendente", avancado_baixa: "Avançado/baixa", concluida: "Conciliada" }[estado] : NOME_ESTADO_CONC[estado]}
    </span>
  );
}

const COR_VIAGEM = {
  rascunho: "bg-amber-50 text-amber-900 ring-amber-300",
  aprovada: "bg-blue-50 text-blue-900 ring-blue-300",
  cancelada: "bg-slate-200 text-slate-700 ring-slate-300",
};

export function StatusViagem({ status }: { status: keyof typeof NOME_STATUS_VIAGEM }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${COR_VIAGEM[status]}`}>{NOME_STATUS_VIAGEM[status]}</span>
  );
}
