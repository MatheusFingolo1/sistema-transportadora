import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, litros } from "@/lib/formato";
import { lerViagem, nomesPorIds } from "@/lib/viagens";
import { FormDescarga } from "@/components/form-descarga";
import { Dado, Secao, Titulo } from "@/components/ui";

export default async function RegistrarDescarga({ params }: PageProps<"/viagens/[id]/descarga/[item]">) {
  const { id, item: itemId } = await params;
  const usuario = await obterUsuario();
  if (usuario.papel !== "motorista") redirect(`/viagens/${id}`);
  const lida = await lerViagem(id);
  if (!lida || lida.viagem.status !== "aprovada") notFound();
  const item = lida.itens.find((i) => i.id === itemId);
  if (!item) notFound();
  const entrega = lida.entregas.find((e) => e.id === item.entrega_id)!;
  const base = lida.bases.find((b) => b.id === entrega.viagem_base_id)!;

  const supabase = await criarClienteServidor();
  const { data: existente } = await supabase.from("descargas").select("id").eq("item_id", itemId).maybeSingle();
  if (existente) redirect(`/descargas/${existente.id}`);

  const [{ data: bases }, { data: postos }, { data: produtos }] = await Promise.all([
    supabase.from("bases").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("postos").select("id, nome").eq("ativo", true).order("ordem"),
    supabase.from("produtos").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  const nomes = await nomesPorIds({ bases: [base.base_id], postos: [entrega.posto_nota_id, entrega.posto_destino_id], produtos: [item.produto_id], caminhoes: [lida.viagem.caminhao_id] });
  const garantir = (lista: { id: string; nome: string }[] | null, id: string | null, nomeMapa: Record<string, string>) =>
    id && !(lista ?? []).some((x) => x.id === id) ? [...(lista ?? []), { id, nome: nomeMapa[id] ?? id }] : (lista ?? []);
  const compartimentos = lida.alocacoes
    .filter((a) => a.item_id === itemId)
    .map((a) => `${a.compartimento_numero} (${litros(a.volume_l)})`)
    .join(", ");
  const destino = entrega.descarrega_no_posto_nota ? entrega.posto_nota_id : entrega.posto_destino_id;

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href={`/viagens/${id}`} className="text-blue-700 hover:underline">
          ← Voltar para a viagem
        </Link>
      </p>
      <Titulo>Relatório de descarga</Titulo>
      <Secao titulo="O que estava programado">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Dado rotulo="Viagem">
            {fData(lida.viagem.data_retirada)} · {nomes.caminhoes[lida.viagem.caminhao_id ?? ""] ?? "—"}
          </Dado>
          <Dado rotulo="Base">
            {nomes.bases[base.base_id ?? ""] ?? "não informado"} ({base.horario_previsto?.slice(0, 5) ?? "—"})
          </Dado>
          <Dado rotulo="Produto">
            {nomes.produtos[item.produto_id ?? ""] ?? "não informado"}: {litros(item.volume_l)} (pedido {item.numero_pedido ?? "—"})
          </Dado>
          <Dado rotulo="Posto indicado na nota">{nomes.postos[entrega.posto_nota_id ?? ""] ?? "não informado"}</Dado>
          <Dado rotulo="Posto de descarga programado">{nomes.postos[destino ?? ""] ?? "não informado"}</Dado>
          <Dado rotulo="Compartimentos">{compartimentos || "não informado"}</Dado>
        </dl>
      </Secao>
      <Secao titulo="O que aconteceu de fato">
        <FormDescarga
          itemId={itemId}
          programado={{
            base_id: base.base_id ?? "",
            posto_nota_id: entrega.posto_nota_id ?? "",
            posto_destino_id: destino ?? "",
            produto_id: item.produto_id ?? "",
            volume_l: item.volume_l,
            compartimentos,
          }}
          bases={garantir(bases, base.base_id, nomes.bases)}
          postos={garantir(garantir(postos, entrega.posto_nota_id, nomes.postos), destino, nomes.postos)}
          produtos={garantir(produtos, item.produto_id, nomes.produtos)}
        />
      </Secao>
    </div>
  );
}
