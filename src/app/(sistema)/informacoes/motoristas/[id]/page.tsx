import Link from "next/link";
import { FichaCadastro } from "@/components/cadastro-simples";
import { FormNovoUsuario } from "@/components/form-novo-usuario";
import { Etiqueta, Secao, Vazio } from "@/components/ui";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";

export default async function Pagina({ params }: PageProps<"/informacoes/motoristas/[id]">) {
  const { id } = await params;
  const usuario = await obterUsuario();
  const admin = usuario.papel === "admin";

  let acesso = null;
  if (admin) {
    const supabase = await criarClienteServidor();
    const [{ data: perfil }, { data: motorista }] = await Promise.all([
      supabase.from("perfis").select("id, email, ativo").eq("motorista_id", id).maybeSingle(),
      supabase.from("motoristas").select("nome, numero_acesso").eq("id", id).maybeSingle(),
    ]);
    acesso = (
      <Secao titulo="Acesso ao sistema">
        {perfil ? (
          <p className="text-sm">
            Usuário: {perfil.email} {perfil.ativo ? <Etiqueta tipo="real">ativo</Etiqueta> : <Etiqueta tipo="neutro">desativado</Etiqueta>}{" "}
            · <Link href={`/admin/usuarios/${perfil.id}`} className="text-blue-700 hover:underline">gerenciar acesso e ver/alterar senha</Link>
          </p>
        ) : !motorista?.numero_acesso ? (
          <Vazio>Para criar o acesso, primeiro cadastre o número de acesso (em &quot;Editar dados&quot;).</Vazio>
        ) : (
          <>
            <p className="mb-4 text-sm text-slate-600">
              O motorista entra com o número de acesso <strong>{motorista.numero_acesso}</strong> e a senha definida aqui pelo administrador.
            </p>
            <FormNovoUsuario postos={[]} motoristas={[]} motoristaId={id} nomePadrao={motorista.nome} />
          </>
        )}
      </Secao>
    );
  }

  return (
    <FichaCadastro
      tabela="motoristas"
      id={id}
      extra={acesso}
      semAnexos={
        <Secao titulo="Documentos do motorista" acoes={<Etiqueta tipo="pendente">aguardando definição</Etiqueta>}>
          <Vazio>
            Os campos e documentos pessoais dos motoristas (CNH, MOPP etc.) ainda não foram definidos. Por enquanto o sistema guarda
            apenas o nome e o número de acesso.
          </Vazio>
        </Secao>
      }
    />
  );
}
