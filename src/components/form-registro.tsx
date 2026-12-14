"use client";

import { salvarRegistro } from "@/lib/acoes/caminhoes";
import { TIPOS_REGISTRO } from "@/lib/rotulos";
import { Formulario } from "./formulario";
import { AreaTexto, Campo, Selecao } from "./ui";

type Registro = {
  id: string;
  tipo: string;
  data: string;
  quilometragem: number | null;
  volume_l: number | null;
  valor: number | null;
  descricao: string | null;
  origem: string | null;
  destino: string | null;
  observacoes: string | null;
};

export function FormRegistro({ caminhaoId, registro }: { caminhaoId: string; registro?: Registro }) {
  const r = registro;
  return (
    <Formulario acao={salvarRegistro.bind(null, caminhaoId, r?.id ?? null)} textoBotao={r ? "Salvar correção" : "Incluir registro"}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Selecao rotulo="Tipo" nome="tipo" opcoes={TIPOS_REGISTRO} padrao={r?.tipo} obrigatorio vazio="Escolha..." />
        <Campo rotulo="Data" nome="data" tipo="date" padrao={r?.data} obrigatorio />
        <Campo rotulo="Quilometragem" nome="quilometragem" padrao={r?.quilometragem} inputMode="numeric" />
        <Campo rotulo="Volume (litros)" nome="volume_l" padrao={r?.volume_l} ajuda="Abastecimentos" />
        <Campo rotulo="Valor (R$)" nome="valor" padrao={r?.valor} />
        <Campo rotulo="Descrição" nome="descricao" padrao={r?.descricao} ajuda="Ex.: serviço feito, pneus trocados" />
        <Campo rotulo="Origem" nome="origem" padrao={r?.origem} ajuda="Rotas" />
        <Campo rotulo="Destino" nome="destino" padrao={r?.destino} ajuda="Rotas" />
      </div>
      <AreaTexto rotulo="Observações" nome="observacoes" padrao={r?.observacoes} />
      {r && <Campo rotulo="Motivo da correção" nome="motivo_alteracao" obrigatorio ajuda="O valor anterior fica guardado no histórico." />}
    </Formulario>
  );
}
