import { exigirAdmin } from "@/lib/auth";
import { NovoCadastro } from "@/components/cadastro-simples";

export default async function Pagina() {
  await exigirAdmin();
  return <NovoCadastro tabela="motoristas" />;
}
