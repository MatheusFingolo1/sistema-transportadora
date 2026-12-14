import { ListaCadastro } from "@/components/cadastro-simples";

export default async function Pagina({ searchParams }: PageProps<"/informacoes/bases">) {
  const { q } = await searchParams;
  return <ListaCadastro tabela="bases" busca={typeof q === "string" ? q : undefined} />;
}
