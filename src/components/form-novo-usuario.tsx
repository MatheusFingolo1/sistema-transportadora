"use client";

import { criarUsuario } from "@/lib/acoes/usuarios";
import { Formulario } from "./formulario";
import { CamposPerfil } from "./campos-perfil";
import { CampoSenha } from "./campo-senha";
import { Campo } from "./ui";

type Opcao = { id: string; nome: string };

/** Criação de usuário pelo administrador, já com a senha. */
export function FormNovoUsuario({
  postos,
  motoristas,
  motoristaId,
  nomePadrao,
}: {
  postos: Opcao[];
  motoristas: Opcao[];
  motoristaId?: string;
  nomePadrao?: string;
}) {
  return (
    <Formulario acao={criarUsuario} textoBotao="Criar usuário">
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo rotulo="Nome" nome="nome" padrao={nomePadrao} obrigatorio />
        <Campo
          rotulo="E-mail"
          nome="email"
          tipo="email"
          obrigatorio={!motoristaId}
          ajuda={motoristaId ? "Opcional para motoristas (eles entram pelo número de acesso)." : "Usado para entrar no sistema."}
        />
        <CampoSenha />
      </div>
      <CamposPerfil postos={postos} motoristas={motoristas} motoristaId={motoristaId} fixarMotorista={!!motoristaId} />
    </Formulario>
  );
}
