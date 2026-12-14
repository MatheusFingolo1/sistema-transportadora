"use client";

import { salvarCadastro } from "@/lib/acoes/cadastros";
import { CADASTROS, type DefCadastro } from "@/lib/cadastros";
import { Formulario } from "./formulario";
import { AreaTexto, Campo } from "./ui";

export function FormCadastro({
  tabela,
  id,
  valores,
}: {
  tabela: DefCadastro["tabela"];
  id: string | null;
  valores: Record<string, unknown>;
}) {
  const def = CADASTROS[tabela];
  const v = (n: string) => (valores[n] as string | null | undefined) ?? "";
  return (
    <Formulario acao={salvarCadastro.bind(null, tabela, id)}>
      <div className="grid gap-4 sm:grid-cols-2">
        {def.campos.map((c) =>
          c.tipo === "longo" ? (
            <div key={c.nome} className="sm:col-span-2">
              <AreaTexto rotulo={c.rotulo} nome={c.nome} padrao={v(c.nome)} />
            </div>
          ) : (
            <Campo
              key={c.nome}
              rotulo={c.rotulo}
              nome={c.nome}
              padrao={v(c.nome)}
              obrigatorio={c.obrigatorio}
              ajuda={c.ajuda}
              inputMode={c.inputMode}
              maxLength={c.maxLength}
            />
          ),
        )}
      </div>
      {id && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="ativo" defaultChecked={valores.ativo !== false} /> Cadastro ativo
          </label>
          <Campo rotulo="Motivo da alteração" nome="motivo_alteracao" ajuda="Fica registrado no histórico." />
        </div>
      )}
    </Formulario>
  );
}
