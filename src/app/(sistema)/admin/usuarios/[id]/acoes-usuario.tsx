"use client";

import { Formulario } from "@/components/formulario";
import { CamposPerfil } from "@/components/campos-perfil";
import { Campo, Secao, estiloInput } from "@/components/ui";
import { CampoSenha } from "@/components/campo-senha";
import { VerSenha } from "./ver-senha";
import { atualizarPerfil, concederAutorizacao, definirSenha } from "@/lib/acoes/usuarios";

type Opcao = { id: string; nome: string };

export function AcoesUsuario({
  id,
  perfil,
  postos,
  motoristas,
  caminhoes,
}: {
  id: string;
  perfil: { nome: string | null; email: string | null; papel: string | null; posto_id: string | null; motorista_id: string | null; ativo: boolean };
  postos: Opcao[];
  motoristas: Opcao[];
  caminhoes: { id: string; placa: string }[];
}) {
  return (
    <>
      <Secao titulo="Perfil e acesso">
        <p className="mb-4 text-sm text-slate-600">
          {perfil.email?.endsWith("@motoristas.example.com")
            ? "Sem e-mail cadastrado: entra pelo número de acesso do motorista."
            : `E-mail de acesso: ${perfil.email}`}
        </p>
        <Formulario acao={atualizarPerfil.bind(null, id)}>
          <Campo rotulo="Nome" nome="nome" padrao={perfil.nome} />
          <CamposPerfil postos={postos} motoristas={motoristas} papel={perfil.papel} postoId={perfil.posto_id} motoristaId={perfil.motorista_id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="ativo" defaultChecked={perfil.ativo} /> Usuário ativo (desmarque para bloquear o acesso)
            </label>
            <Campo rotulo="Motivo da alteração" nome="motivo_alteracao" />
          </div>
        </Formulario>
      </Secao>

      <Secao titulo="Senha (cofre do administrador)">
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <p className="mb-3 text-sm text-slate-600">Mostra a senha atual. Cada consulta fica registrada no histórico.</p>
            <VerSenha id={id} />
          </div>
          <div>
            <p className="mb-3 text-sm text-slate-600">Define uma nova senha para o usuário. A anterior deixa de funcionar.</p>
            <Formulario acao={definirSenha.bind(null, id)} textoBotao="Definir nova senha">
              <CampoSenha rotulo="Nova senha" />
              <Campo rotulo="Motivo" nome="motivo" />
            </Formulario>
          </div>
        </div>
      </Secao>

      {perfil.papel !== "admin" && (
        <Secao titulo="Conceder acesso ao histórico administrativo">
          <Formulario acao={concederAutorizacao.bind(null, id)} textoBotao="Conceder autorização">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Caminhão</span>
                <select name="caminhao_id" className={estiloInput}>
                  <option value="">Todos os caminhões</option>
                  {caminhoes.map((c) => (
                    <option key={c.id} value={c.id}>{c.placa}</option>
                  ))}
                </select>
              </label>
              <Campo rotulo="Motivo" nome="motivo" obrigatorio />
            </div>
          </Formulario>
        </Secao>
      )}
    </>
  );
}
