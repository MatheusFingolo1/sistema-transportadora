import Link from "next/link";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData } from "@/lib/formato";
import { nomesPorIds, type ViagemRow } from "@/lib/viagens";
import { StatusViagem } from "@/components/estados";
import { BotaoLink, Celula, Tabela, Titulo, Vazio, estiloInput } from "@/components/ui";

export default async function Viagens({ searchParams }: PageProps<"/viagens">) {
  const usuario = await obterUsuario();
  const admin = usuario.papel === "admin";
  const { status, de, ate } = await searchParams;
  const supabase = await criarClienteServidor();

  let consulta = supabase.from("viagens").select("*").order("data_retirada", { ascending: false, nullsFirst: true }).order("ordem").limit(300);
  if (typeof status === "string" && status) consulta = consulta.eq("status", status);
  if (typeof de === "string" && de) consulta = consulta.gte("data_retirada", de);
  if (typeof ate === "string" && ate) consulta = consulta.lte("data_retirada", ate);
  const { data } = await consulta;
  const viagens = (data ?? []) as ViagemRow[];
  const ids = viagens.map((v) => v.id);

  const [{ data: itens }, { data: descargas }, { data: entregas }] = await Promise.all([
    ids.length ? supabase.from("viagem_itens").select("id, viagem_id").in("viagem_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("descargas").select("id, viagem_id").in("viagem_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("viagem_entregas").select("viagem_id, posto_nota_id, posto_destino_id").in("viagem_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const nomes = await nomesPorIds({
    motoristas: viagens.map((v) => v.motorista_id),
    caminhoes: viagens.map((v) => v.caminhao_id),
    postos: (entregas ?? []).flatMap((e) => [e.posto_nota_id, e.posto_destino_id]),
  });

  const titulo = admin ? "Programação de viagens" : usuario.papel === "motorista" ? "Minhas viagens" : "Viagens dos meus postos";

  return (
    <div>
      <Titulo acoes={admin && <BotaoLink href="/viagens/nova">Nova programação</BotaoLink>}>{titulo}</Titulo>
      <form className="mb-4 flex flex-wrap items-end gap-2">
        {admin && (
          <label className="text-sm">
            Situação
            <select name="status" defaultValue={typeof status === "string" ? status : ""} className={`${estiloInput} mt-0`}>
              <option value="">Todas</option>
              <option value="rascunho">Rascunho</option>
              <option value="aprovada">Aprovada</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </label>
        )}
        <label className="text-sm">
          De
          <input type="date" name="de" defaultValue={typeof de === "string" ? de : ""} className={`${estiloInput} mt-0`} />
        </label>
        <label className="text-sm">
          Até
          <input type="date" name="ate" defaultValue={typeof ate === "string" ? ate : ""} className={`${estiloInput} mt-0`} />
        </label>
        <button className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm">Filtrar</button>
      </form>
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        {!viagens.length ? (
          <div className="p-5">
            <Vazio>Nenhuma viagem encontrada.</Vazio>
          </div>
        ) : (
          <Tabela cabecalho={["Data", "Ordem", "Motorista", "Caminhão", "Postos", "Relatórios de descarga", "Situação"]}>
            {viagens.map((v) => {
              const totalItens = (itens ?? []).filter((i) => i.viagem_id === v.id).length;
              const feitos = (descargas ?? []).filter((d) => d.viagem_id === v.id).length;
              const postos = [
                ...new Set(
                  (entregas ?? []).filter((e) => e.viagem_id === v.id).flatMap((e) => [e.posto_nota_id, e.posto_destino_id]).filter((x): x is string => !!x),
                ),
              ].map((p) => nomes.postos[p] ?? "—");
              return (
                <tr key={v.id} className="hover:bg-slate-50">
                  <Celula>
                    <Link href={`/viagens/${v.id}`} className="font-medium text-blue-700 hover:underline">
                      {fData(v.data_retirada)}
                    </Link>
                  </Celula>
                  <Celula>{v.ordem ? `${v.ordem}ª` : "—"}</Celula>
                  <Celula>{(v.motorista_id && nomes.motoristas[v.motorista_id]) || "não informado"}</Celula>
                  <Celula>{(v.caminhao_id && nomes.caminhoes[v.caminhao_id]) || "não informado"}</Celula>
                  <Celula>{postos.join(", ") || "—"}</Celula>
                  <Celula>{v.status === "aprovada" ? `${feitos} de ${totalItens}` : "—"}</Celula>
                  <Celula>
                    <StatusViagem status={v.status} />
                  </Celula>
                </tr>
              );
            })}
          </Tabela>
        )}
      </div>
    </div>
  );
}
