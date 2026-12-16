import { FichaCadastro } from "@/components/cadastro-simples";
import { TanquesPosto } from "@/components/tanques-posto";

export default async function Pagina({ params }: PageProps<"/informacoes/postos/[id]">) {
  const { id } = await params;
  return <FichaCadastro tabela="postos" id={id} extra={<TanquesPosto postoId={id} />} />;
}
