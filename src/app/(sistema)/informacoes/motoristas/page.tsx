import { ListaCadastro } from "@/components/cadastro-simples";

export default async function Pagina({ searchParams }: PageProps<"/informacoes/motoristas">) {
  const { q } = await searchParams;
  return <ListaCadastro tabela="motoristas" busca={typeof q === "string" ? q : undefined} />;
}
