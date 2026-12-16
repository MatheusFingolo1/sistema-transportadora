import { criarClienteServidor } from "@/lib/supabase/server";
import { obterUsuario } from "@/lib/auth";
import { removerAnexo } from "@/lib/acoes/anexos";
import { CATEGORIAS_ANEXO, type Entidade } from "@/lib/rotulos";
import { dataHora } from "@/lib/formato";
import { Etiqueta, Secao, Vazio } from "./ui";
import { EnviarAnexo } from "./enviar-anexo";

type Anexo = {
  id: string;
  categoria: string;
  descricao: string | null;
  nome_arquivo: string;
  tamanho_bytes: number | null;
  enviado_em: string;
  removido_em: string | null;
};

function tamanho(b: number | null) {
  if (!b) return "";
  return b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;
}

/** Lista de anexos de um cadastro, agrupados por categoria, com envio para administradores. */
export async function Anexos({
  entidade,
  entidadeId,
  caminhoPagina,
  titulo = "Documentos e anexos",
  envio,
}: {
  /** Formulário de envio para quem não é administrador (ex.: foto da nota pelo motorista) */
  envio?: React.ReactNode;
  entidade: Entidade;
  entidadeId: string;
  caminhoPagina: string;
  titulo?: string;
}) {
  const usuario = await obterUsuario();
  const admin = usuario.papel === "admin";
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("anexos")
    .select("id, categoria, descricao, nome_arquivo, tamanho_bytes, enviado_em, removido_em")
    .eq("entidade", entidade)
    .eq("entidade_id", entidadeId)
    .order("enviado_em", { ascending: false });
  const anexos = (data ?? []) as Anexo[];
  const ativos = anexos.filter((a) => !a.removido_em);
  const removidos = anexos.filter((a) => a.removido_em);
  const categorias = CATEGORIAS_ANEXO[entidade];

  return (
    <Secao titulo={titulo}>
      {ativos.length === 0 && <Vazio>Nenhum documento anexado.</Vazio>}
      <div className="space-y-4">
        {categorias
          .filter((c) => ativos.some((a) => a.categoria === c))
          .map((c) => (
            <div key={c}>
              <h3 className="mb-1 text-sm font-semibold text-slate-700">{c}</h3>
              <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                {ativos
                  .filter((a) => a.categoria === c)
                  .map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <div>
                        <a href={`/anexos/${a.id}`} target="_blank" className="font-medium text-blue-700 hover:underline">
                          {a.nome_arquivo}
                        </a>
                        <span className="ml-2 text-xs text-slate-500">
                          {tamanho(a.tamanho_bytes)} · enviado em {dataHora(a.enviado_em)}
                        </span>
                        {a.descricao && <p className="text-slate-600">{a.descricao}</p>}
                      </div>
                      {admin && (
                        <form action={removerAnexo.bind(null, a.id, caminhoPagina)} className="flex items-center gap-1">
                          <input name="motivo" placeholder="Motivo da remoção" className="rounded border border-slate-300 px-2 py-1 text-xs" />
                          <button className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50">Remover</button>
                        </form>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
      </div>
      {admin && removidos.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-slate-600">
            {removidos.length} anexo(s) removido(s) <Etiqueta tipo="restrito">Somente administradores</Etiqueta>
          </summary>
          <ul className="mt-2 space-y-1">
            {removidos.map((a) => (
              <li key={a.id} className="text-slate-500">
                <a href={`/anexos/${a.id}`} target="_blank" className="underline">
                  {a.nome_arquivo}
                </a>{" "}
                ({a.categoria}) · removido em {dataHora(a.removido_em)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!admin && envio}
      {admin && (
        <EnviarAnexo entidade={entidade} entidadeId={entidadeId} categorias={categorias} caminhoPagina={caminhoPagina} />
      )}
    </Secao>
  );
}
