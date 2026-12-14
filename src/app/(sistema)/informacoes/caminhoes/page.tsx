import Link from "next/link";
import { redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { litros, texto } from "@/lib/formato";
import { BotaoLink, Celula, Etiqueta, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";
import { EtiquetaCapacidade } from "@/components/etiqueta-capacidade";

export default async function Caminhoes({ searchParams }: PageProps<"/informacoes/caminhoes">) {
  const usuario = await obterUsuario();
  if (usuario.papel === "posto") redirect("/sem-permissao");
  const { q } = await searchParams;
  const supabase = await criarClienteServidor();
  let consulta = supabase.from("caminhoes_resumo").select("*").order("placa");
  if (typeof q === "string" && q) consulta = consulta.ilike("placa", `%${q.toUpperCase()}%`);
  const { data } = await consulta;

  return (
    <div>
      <Titulo acoes={usuario.papel === "admin" && <BotaoLink href="/informacoes/caminhoes/novo">Novo caminhão</BotaoLink>}>Caminhões</Titulo>
      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={typeof q === "string" ? q : ""} placeholder="Pesquisar pela placa" className={`${estiloInput} mt-0 max-w-sm`} />
        <button className="rounded-md border border-slate-300 bg-white px-4 text-sm">Pesquisar</button>
      </form>
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        {!data?.length ? (
          <div className="p-5"><Vazio>Nenhum caminhão encontrado.</Vazio></div>
        ) : (
          <Tabela cabecalho={["Placa", "Capacidade total", "Compartimentos", "Marca / modelo", "Conferência", "Situação"]}>
            {data.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <Celula>
                  <Link href={`/informacoes/caminhoes/${c.id}`} className="font-medium text-blue-700 hover:underline">{c.placa}</Link>
                </Celula>
                <Celula>{litros(c.capacidade_total_l)}</Celula>
                <Celula>{c.qtd_compartimentos} ({litros(c.soma_compartimentos_l)})</Celula>
                <Celula className={c.marca || c.modelo ? "" : "italic text-slate-400"}>
                  {c.marca || c.modelo ? [c.marca, c.modelo].filter(Boolean).join(" ") : texto(null)}
                </Celula>
                <Celula><EtiquetaCapacidade situacao={c.situacao_capacidade} diferenca={c.diferenca_l} /></Celula>
                <Celula>{c.ativo ? <Etiqueta tipo="real">ativo</Etiqueta> : <Etiqueta tipo="neutro">inativo</Etiqueta>}</Celula>
              </tr>
            ))}
          </Tabela>
        )}
      </div>
    </div>
  );
}
