import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { carregarOpcoes, lerViagem, paraProgramacao } from "@/lib/viagens";
import { EditorViagem } from "@/components/editor-viagem";
import { StatusViagem } from "@/components/estados";
import { Titulo } from "@/components/ui";

export default async function EditarViagem({ params }: PageProps<"/viagens/[id]/editar">) {
  await exigirAdmin();
  const { id } = await params;
  const lida = await lerViagem(id);
  if (!lida) notFound();
  if (lida.viagem.status === "cancelada") redirect(`/viagens/${id}`);
  const supabase = await criarClienteServidor();
  const { count } = await supabase.from("descargas").select("id", { count: "exact", head: true }).eq("viagem_id", id);
  const prog = paraProgramacao(lida);
  const opcoes = await carregarOpcoes({
    motoristas: [prog.motorista_id].filter(Boolean),
    caminhoes: [prog.caminhao_id].filter(Boolean),
    bases: prog.bases.map((b) => b.base_id).filter(Boolean),
    postos: prog.bases.flatMap((b) => b.entregas.flatMap((e) => [e.posto_nota_id, e.posto_destino_id, e.devolucao_posto_id])).filter(Boolean),
    produtos: prog.bases.flatMap((b) => b.entregas.flatMap((e) => e.itens.map((i) => i.produto_id))).filter(Boolean),
  });

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href={`/viagens/${id}`} className="text-blue-700 hover:underline">
          ← Voltar para a viagem
        </Link>
      </p>
      <Titulo>
        Editar programação <StatusViagem status={lida.viagem.status} />
      </Titulo>
      {count ? (
        <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          Esta viagem já tem relatório de descarga do motorista, então a programação não pode mais ser alterada. Registre as mudanças na conciliação.
        </p>
      ) : (
        <>
          {lida.viagem.status === "aprovada" && (
            <p className="mb-4 rounded-md bg-blue-50 p-3 text-sm text-blue-900 ring-1 ring-blue-200">
              Esta viagem já foi aprovada. Para alterar, informe o motivo. A versão anterior fica guardada e a viagem continua aprovada somente se passar na conferência.
            </p>
          )}
          <EditorViagem id={id} status={lida.viagem.status === "aprovada" ? "aprovada" : "rascunho"} inicial={prog} opcoes={opcoes} />
        </>
      )}
    </div>
  );
}
