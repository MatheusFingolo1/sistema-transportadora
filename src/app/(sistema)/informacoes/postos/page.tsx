import { ListaCadastro } from "@/components/cadastro-simples";

export default async function Pagina({ searchParams }: PageProps<"/informacoes/postos">) {
  const { q } = await searchParams;
  return <ListaCadastro tabela="postos" busca={typeof q === "string" ? q : undefined} />;
}
