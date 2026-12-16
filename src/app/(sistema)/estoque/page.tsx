import Link from "next/link";
import { redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, hojeBrasilia } from "@/lib/formato";
import { postosDoUsuario } from "@/lib/estoque";
import { Celula, Etiqueta, Tabela, Titulo, Vazio } from "@/components/ui";

export default async function Estoque() {
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") redirect("/");
  const admin = usuario.papel === "admin";
  const postos = await postosDoUsuario(admin);
  if (!admin && postos.length === 1) redirect(`/estoque/${postos[0].id}`);
  const supabase = await criarClienteServidor();
  const ids = postos.map((p) => p.id);
  const [{ data: tanques }, { data: medicoes }] = await Promise.all([
    ids.length ? supabase.from("posto_tanques").select("posto_id").eq("ativo", true).in("posto_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("estoque_medicoes").select("posto_id, data").in("posto_id", ids).order("data", { ascending: false }).limit(2000) : Promise.resolve({ data: [] }),
  ]);
  const hoje = hojeBrasilia();

  return (
    <div>
      <Titulo>Estoque diário dos postos</Titulo>
      <p className="mb-4 text-sm text-slate-600">O administrador lança o estoque dos tanques às 00:00 pela calculadora de pedido. O escritório informa a venda e o sistema calcula a venda estimada do dia anterior e compara com a venda informada.</p>
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        {!postos.length ? (
          <div className="p-5">
            <Vazio>Nenhum posto disponível.</Vazio>
          </div>
        ) : (
          <Tabela cabecalho={["Posto", "Tanques", "Último estoque lançado (00:00)", "Estoque de hoje"]}>
            {postos.map((p) => {
              const qtd = (tanques ?? []).filter((t) => t.posto_id === p.id).length;
              const ultima = (medicoes ?? []).find((m) => m.posto_id === p.id)?.data ?? null;
              return (
                <tr key={p.id} className="hover:bg-slate-50">
                  <Celula>
                    <Link href={`/estoque/${p.id}`} className="font-medium text-blue-700 hover:underline">
                      {p.nome}
                    </Link>
                  </Celula>
                  <Celula>{qtd ? qtd : <span className="italic text-slate-400">sem tanques cadastrados</span>}</Celula>
                  <Celula>{ultima ? fData(ultima) : <span className="italic text-slate-400">nenhuma</span>}</Celula>
                  <Celula>
                    {!qtd ? "—" : ultima === hoje ? <Etiqueta tipo="real">lançado</Etiqueta> : <Etiqueta tipo="alerta">pendente</Etiqueta>}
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
