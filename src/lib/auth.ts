import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { criarClienteServidor } from "./supabase/server";

export type Papel = "admin" | "motorista" | "posto";

export type UsuarioAtual = {
  id: string;
  email: string | null;
  nome: string | null;
  papel: Papel | null;
  posto_id: string | null;
  motorista_id: string | null;
};

/** Usuário logado e seu perfil. Redireciona para o login se não houver sessão. */
export const obterUsuario = cache(async (): Promise<UsuarioAtual> => {
  const supabase = await criarClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: perfil } = await supabase
    .from("perfis")
    .select("id, email, nome, papel, posto_id, motorista_id, ativo")
    .eq("id", user.id)
    .maybeSingle();

  return {
    id: user.id,
    email: perfil?.email ?? user.email ?? null,
    nome: perfil?.nome ?? null,
    papel: perfil?.ativo ? (perfil.papel as Papel | null) : null,
    posto_id: perfil?.posto_id ?? null,
    motorista_id: perfil?.motorista_id ?? null,
  };
});

/** Exige perfil de administrador (a regra também é aplicada no banco). */
export async function exigirAdmin() {
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin") redirect("/sem-permissao");
  return usuario;
}

export const NOME_PAPEL: Record<Papel, string> = {
  admin: "Administrador",
  motorista: "Motorista",
  posto: "Escritório de posto",
};
