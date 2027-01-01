import Link from "next/link";
import { formatarCelular } from "@/lib/bot/telefone";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { CADASTROS, type DefCadastro } from "@/lib/cadastros";
import { texto } from "@/lib/formato";
import { Anexos } from "./anexos";
import { HistoricoAlteracoes } from "./historico";
import { FormCadastro } from "./form-cadastro";
import { BotaoLink, Celula, Dado, Etiqueta, Secao, Tabela, Titulo, Vazio, estiloInput } from "./ui";

type Registro = Record<string, string | boolean | null> & { id: string; nome: string; ativo: boolean };

/** Lista com pesquisa por nome. */
export async function ListaCadastro({ tabela, busca }: { tabela: DefCadastro["tabela"]; busca?: string }) {
  const def = CADASTROS[tabela];
  const usuario = await obterUsuario();
  const supabase = await criarClienteServidor();
  let consulta = supabase.from(tabela).select("*").order(tabela === "postos" ? "ordem" : "nome");
  if (busca) consulta = consulta.ilike("nome", `%${busca}%`);
  const { data } = await consulta;
  const registros = (data ?? []) as Registro[];
  const extras = def.campos.filter((c) => c.nome !== "nome" && c.tipo !== "longo").slice(0, 2);

  return (
    <div>
      <Titulo acoes={usuario.papel === "admin" && <BotaoLink href={`${def.rota}/novo`}>Novo {def.singular}</BotaoLink>}>
        {def.plural}
      </Titulo>
      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={busca} placeholder="Pesquisar pelo nome" className={`${estiloInput} mt-0 max-w-sm`} />
        <button className="rounded-md border border-slate-300 bg-white px-4 text-sm">Pesquisar</button>
      </form>
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        {registros.length === 0 ? (
          <div className="p-5">
            <Vazio>Nenhum registro encontrado.</Vazio>
          </div>
        ) : (
          <Tabela cabecalho={["Nome", ...extras.map((c) => c.rotulo), "Situação"]}>
            {registros.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <Celula>
                  <Link href={`${def.rota}/${r.id}`} className="font-medium text-blue-700 hover:underline">
                    {r.nome}
                  </Link>
                </Celula>
                {extras.map((c) => (
                  <Celula key={c.nome} className={r[c.nome] ? "" : "italic text-slate-400"}>
                    {texto(r[c.nome] as string | null)}
                  </Celula>
                ))}
                <Celula>{r.ativo ? <Etiqueta tipo="real">ativo</Etiqueta> : <Etiqueta tipo="neutro">inativo</Etiqueta>}</Celula>
              </tr>
            ))}
          </Tabela>
        )}
      </div>
    </div>
  );
}

export async function NovoCadastro({ tabela }: { tabela: DefCadastro["tabela"] }) {
  const def = CADASTROS[tabela];
  return (
    <div>
      <Titulo>Novo {def.singular}</Titulo>
      <Secao titulo="Dados">
        <FormCadastro tabela={tabela} id={null} valores={{}} />
      </Secao>
    </div>
  );
}

/** Ficha individual: dados, edição (admin), anexos e histórico (admin). */
export async function FichaCadastro({
  tabela,
  id,
  extra,
  semAnexos,
}: {
  tabela: DefCadastro["tabela"];
  id: string;
  extra?: ReactNode;
  semAnexos?: ReactNode;
}) {
  const def = CADASTROS[tabela];
  const usuario = await obterUsuario();
  const admin = usuario.papel === "admin";
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from(tabela).select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const r = data as Registro;
  const caminho = `${def.rota}/${id}`;

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href={def.rota} className="text-blue-700 hover:underline">← {def.plural}</Link>
      </p>
      <Titulo>
        {r.nome} {!r.ativo && <Etiqueta tipo="neutro">inativo</Etiqueta>}
      </Titulo>

      <Secao titulo="Dados cadastrais">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {def.campos.map((c) => (
            <Dado key={c.nome} rotulo={c.rotulo}>
              <span className={r[c.nome] ? "" : "italic text-slate-400"}>{c.nome === "telefone" && r[c.nome] ? formatarCelular(r[c.nome] as string) : texto(r[c.nome] as string | null)}</span>
            </Dado>
          ))}
        </dl>
        {admin && (
          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-medium text-blue-700">Editar dados</summary>
            <div className="mt-4">
              <FormCadastro tabela={tabela} id={id} valores={r} />
            </div>
          </details>
        )}
      </Secao>

      {extra}

      {semAnexos ?? (def.entidade && <Anexos entidade={def.entidade} entidadeId={id} caminhoPagina={caminho} />)}

      {admin && <HistoricoAlteracoes filtros={[{ tabela, ids: [id] }]} />}
    </div>
  );
}
