import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, hojeBrasilia } from "@/lib/formato";
import { postosDoUsuario } from "@/lib/estoque";
import { Celula, Etiqueta, Tabela, Titulo, Vazio } from "@/components/ui";

export default async function Calculadora() {
  await exigirAdmin();
  const postos = await postosDoUsuario(true);
  const supabase = await criarClienteServidor();
  const [{ data: tanques }, { data: medicoes }] = await Promise.all([
    supabase.from("posto_tanques").select("posto_id").eq("ativo", true),
    supabase.from("estoque_medicoes").select("posto_id, data").order("data", { ascending: false }).limit(3000),
  ]);
  const hoje = hojeBrasilia();

  return (
    <div>
      <Titulo>Calculadora de pedido</Titulo>
      <p className="mb-3">
        <Link href="/calculadora/amanha" className="inline-block rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
          Ver o que cabe amanhã em cada posto
        </Link>
      </p>
      <p className="mb-4 text-sm text-slate-600">
        Escolha o posto, lance o estoque das 00:00 de cada tanque, a venda média e o que vai chegar. Ao clicar em <strong>Confirmado</strong>, o estoque aparece na tela do posto.
      </p>
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        {!postos.length ? (
          <div className="p-5">
            <Vazio>Nenhum posto cadastrado.</Vazio>
          </div>
        ) : (
          <Tabela cabecalho={["Posto", "Tanques", "Último estoque lançado", `Estoque de hoje (${fData(hoje)})`]}>
            {postos.map((p) => {
              const qtd = (tanques ?? []).filter((t) => t.posto_id === p.id).length;
              const datas = (medicoes ?? []).filter((m) => m.posto_id === p.id).map((m) => m.data);
              return (
                <tr key={p.id} className="hover:bg-slate-50">
                  <Celula>
                    <Link href={`/calculadora/${p.id}`} className="font-medium text-blue-700 hover:underline">
                      {p.nome}
                    </Link>
                  </Celula>
                  <Celula>{qtd ? qtd : <span className="italic text-slate-400">sem tanques cadastrados</span>}</Celula>
                  <Celula>{datas[0] ? fData(datas[0]) : <span className="italic text-slate-400">nenhum</span>}</Celula>
                  <Celula>{!qtd ? "—" : datas.includes(hoje) ? <Etiqueta tipo="real">lançado</Etiqueta> : <Etiqueta tipo="alerta">pendente</Etiqueta>}</Celula>
                </tr>
              );
            })}
          </Tabela>
        )}
      </div>
    </div>
  );
}
