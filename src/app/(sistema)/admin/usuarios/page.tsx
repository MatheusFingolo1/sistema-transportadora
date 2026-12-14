import Link from "next/link";
import { exigirAdmin, NOME_PAPEL, type Papel } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { opcoesVinculo } from "@/lib/consultas";
import { FormNovoUsuario } from "@/components/form-novo-usuario";
import { Celula, Etiqueta, Secao, Tabela, Titulo } from "@/components/ui";

export default async function Usuarios() {
  await exigirAdmin();
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("perfis")
    .select("id, nome, email, papel, ativo, postos(nome), motoristas(nome)")
    .order("nome");
  const { postos, motoristas } = await opcoesVinculo();

  return (
    <div>
      <Titulo>Usuários e permissões</Titulo>
      <Secao titulo="Usuários">
        <Tabela cabecalho={["Nome", "E-mail", "Perfil", "Vínculo", "Situação"]}>
          {(data ?? []).map((u) => {
            const posto = u.postos as unknown as { nome: string } | null;
            const motorista = u.motoristas as unknown as { nome: string } | null;
            return (
              <tr key={u.id}>
                <Celula>
                  <Link href={`/admin/usuarios/${u.id}`} className="font-medium text-blue-700 hover:underline">
                    {u.nome ?? "(sem nome)"}
                  </Link>
                </Celula>
                <Celula>{u.email?.endsWith("@motoristas.example.com") ? "(entra pelo número de acesso)" : u.email}</Celula>
                <Celula>{u.papel ? NOME_PAPEL[u.papel as Papel] : <Etiqueta tipo="pendente">sem acesso</Etiqueta>}</Celula>
                <Celula>{posto?.nome ?? motorista?.nome ?? "—"}</Celula>
                <Celula>{u.ativo ? <Etiqueta tipo="real">ativo</Etiqueta> : <Etiqueta tipo="neutro">desativado</Etiqueta>}</Celula>
              </tr>
            );
          })}
        </Tabela>
      </Secao>
      <Secao titulo="Novo usuário">
        <p className="mb-4 text-sm text-slate-600">
          Para motoristas, o mais prático é criar o acesso pela ficha do motorista (Informações → Motoristas).
        </p>
        <FormNovoUsuario postos={postos} motoristas={motoristas} />
      </Secao>
    </div>
  );
}
