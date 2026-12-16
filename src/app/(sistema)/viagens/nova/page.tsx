import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { carregarOpcoes } from "@/lib/viagens";
import { programacaoVazia } from "@/lib/programacao";
import { EditorViagem } from "@/components/editor-viagem";
import { Titulo } from "@/components/ui";

export default async function NovaViagem() {
  await exigirAdmin();
  const opcoes = await carregarOpcoes();
  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href="/viagens" className="text-blue-700 hover:underline">
          ← Programação de viagens
        </Link>
      </p>
      <Titulo>Nova programação de viagem</Titulo>
      {opcoes.produtos.length === 0 && (
        <p className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Ainda não há produtos cadastrados.{" "}
          <Link href="/informacoes/produtos/novo" className="font-medium underline">
            Cadastre os produtos
          </Link>{" "}
          antes de programar a viagem.
        </p>
      )}
      <EditorViagem id={null} status={null} inicial={programacaoVazia()} opcoes={opcoes} />
    </div>
  );
}
