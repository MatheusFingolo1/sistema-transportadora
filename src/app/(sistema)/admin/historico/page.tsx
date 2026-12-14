import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { NOME_TABELA } from "@/lib/rotulos";
import { ListaHistorico } from "@/components/historico";
import { Secao, Titulo, estiloInput } from "@/components/ui";

export default async function HistoricoGeral({ searchParams }: PageProps<"/admin/historico">) {
  await exigirAdmin();
  const sp = await searchParams;
  const tabela = typeof sp.tabela === "string" ? sp.tabela : "";
  const autor = typeof sp.autor === "string" ? sp.autor : "";
  const de = typeof sp.de === "string" ? sp.de : "";
  const ate = typeof sp.ate === "string" ? sp.ate : "";

  const supabase = await criarClienteServidor();
  let consulta = supabase.from("historico_alteracoes").select("*").order("data", { ascending: false }).limit(300);
  if (tabela) consulta = consulta.eq("tabela", tabela);
  if (autor) consulta = consulta.ilike("autor_email", `%${autor}%`);
  if (de) consulta = consulta.gte("data", `${de}T00:00:00-03:00`);
  if (ate) consulta = consulta.lte("data", `${ate}T23:59:59-03:00`);
  const { data } = await consulta;

  return (
    <div>
      <Titulo>Histórico geral de alterações</Titulo>
      <Secao titulo="Filtros">
        <form className="grid gap-3 sm:grid-cols-5">
          <select name="tabela" defaultValue={tabela} className={estiloInput}>
            <option value="">Todos os cadastros</option>
            {Object.entries(NOME_TABELA).map(([v, t]) => (
              <option key={v} value={v}>{t}</option>
            ))}
          </select>
          <input name="autor" defaultValue={autor} placeholder="E-mail do autor" className={estiloInput} />
          <input name="de" type="date" defaultValue={de} className={estiloInput} />
          <input name="ate" type="date" defaultValue={ate} className={estiloInput} />
          <button className="mt-1 rounded-md bg-blue-700 px-4 py-2 text-sm text-white">Filtrar</button>
        </form>
      </Secao>
      <Secao titulo={`Alterações (até 300 mais recentes)`}>
        <ListaHistorico linhas={data ?? []} mostrarTabela />
      </Secao>
    </div>
  );
}
