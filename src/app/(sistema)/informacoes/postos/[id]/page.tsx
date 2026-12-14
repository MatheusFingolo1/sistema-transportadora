import { FichaCadastro } from "@/components/cadastro-simples";

export default async function Pagina({ params }: PageProps<"/informacoes/postos/[id]">) {
  const { id } = await params;
  return <FichaCadastro tabela="postos" id={id} />;
}
