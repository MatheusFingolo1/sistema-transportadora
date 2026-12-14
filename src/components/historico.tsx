import { criarClienteServidor } from "@/lib/supabase/server";
import { dataHora } from "@/lib/formato";
import { NOME_CAMPO, NOME_TABELA } from "@/lib/rotulos";
import { Etiqueta, Secao, Vazio } from "./ui";

type Linha = {
  id: number;
  tabela: string;
  registro_id: string | null;
  acao: "criado" | "alterado" | "excluido";
  autor_email: string | null;
  data: string;
  motivo: string | null;
  valores_anteriores: Record<string, unknown> | null;
  valores_novos: Record<string, unknown> | null;
};

const OCULTOS = new Set(["id", "definida_em", "definida_por", "caminhao_id", "entidade_id", "usuario_id", "criado_em", "criado_por", "enviado_por", "enviado_em", "caminho_storage", "concedido_por", "removido_por", "revogado_por"]);

function valor(v: unknown) {
  if (v === null || v === undefined || v === "") return "vazio";
  if (typeof v === "boolean") return v ? "sim" : "não";
  return String(v);
}

/** Histórico de alterações de um ou mais registros (visível só para administradores). */
export async function HistoricoAlteracoes({
  filtros,
  titulo = "Histórico de alterações",
}: {
  /** caminhaoId: inclui também registros já excluídos que pertenciam ao caminhão */
  filtros: { tabela: string; ids: string[]; caminhaoId?: string }[];
  titulo?: string;
}) {
  const supabase = await criarClienteServidor();
  const condicoes = filtros.flatMap((f) => {
    const c: string[] = [];
    if (f.ids.length) c.push(`and(tabela.eq.${f.tabela},registro_id.in.(${f.ids.join(",")}))`);
    if (f.caminhaoId) c.push(`and(tabela.eq.${f.tabela},valores_anteriores->>caminhao_id.eq.${f.caminhaoId})`);
    return c;
  });
  let linhas: Linha[] = [];
  if (condicoes.length) {
    const { data } = await supabase
      .from("historico_alteracoes")
      .select("*")
      .or(condicoes.join(","))
      .order("data", { ascending: false })
      .limit(200);
    linhas = (data ?? []) as Linha[];
  }
  return (
    <Secao titulo={titulo} acoes={<Etiqueta tipo="restrito">Somente administradores</Etiqueta>}>
      <ListaHistorico linhas={linhas} />
    </Secao>
  );
}

export function ListaHistorico({ linhas, mostrarTabela = false }: { linhas: Linha[]; mostrarTabela?: boolean }) {
  if (!linhas.length) return <Vazio>Nenhuma alteração registrada.</Vazio>;
  return (
    <ol className="space-y-3">
      {linhas.map((l) => {
        const campos = Object.keys(l.valores_novos ?? l.valores_anteriores ?? {}).filter((c) => !OCULTOS.has(c));
        return (
          <li key={l.id} className="rounded-md border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Etiqueta tipo={l.acao === "excluido" ? "alerta" : l.acao === "criado" ? "real" : "neutro"}>{l.acao}</Etiqueta>
              {mostrarTabela && <span className="font-medium">{NOME_TABELA[l.tabela] ?? l.tabela}</span>}
              <span className="text-slate-600">{dataHora(l.data)}</span>
              <span className="text-slate-600">por {l.autor_email ?? "sistema"}</span>
            </div>
            {l.motivo && <p className="mt-1 text-slate-700">Motivo: {l.motivo}</p>}
            {campos.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-slate-700">
                {campos.map((c) => (
                  <li key={c}>
                    <span className="font-medium">{NOME_CAMPO[c] ?? c}:</span>{" "}
                    {l.acao === "alterado" ? (
                      <>
                        <span className="text-red-700 line-through">{valor(l.valores_anteriores?.[c])}</span> →{" "}
                        <span className="text-emerald-800">{valor(l.valores_novos?.[c])}</span>
                      </>
                    ) : (
                      valor((l.valores_novos ?? l.valores_anteriores)?.[c])
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}
