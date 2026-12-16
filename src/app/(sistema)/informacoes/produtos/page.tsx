import { ListaCadastro } from "@/components/cadastro-simples";

export default async function Pagina({ searchParams }: PageProps<"/informacoes/produtos">) {
  const { q } = await searchParams;
  return <ListaCadastro tabela="produtos" busca={typeof q === "string" ? q : undefined} />;
}
