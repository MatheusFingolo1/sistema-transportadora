import { FichaCadastro } from "@/components/cadastro-simples";

export default async function Pagina({ params }: PageProps<"/informacoes/produtos/[id]">) {
  const { id } = await params;
  return <FichaCadastro tabela="produtos" id={id} />;
}
