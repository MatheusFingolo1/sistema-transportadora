import { FichaCadastro } from "@/components/cadastro-simples";

export default async function Pagina({ params }: PageProps<"/informacoes/bases/[id]">) {
  const { id } = await params;
  return <FichaCadastro tabela="bases" id={id} />;
}
