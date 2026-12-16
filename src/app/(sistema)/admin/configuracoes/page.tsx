import { exigirAdmin } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { carregarConfig } from "@/lib/viagens";
import { salvarConfiguracoes } from "@/lib/acoes/configuracoes";
import { Formulario } from "@/components/formulario";
import { HistoricoAlteracoes } from "@/components/historico";
import { Campo, Secao, Titulo } from "@/components/ui";

export default async function Configuracoes() {
  await exigirAdmin();
  const config = await carregarConfig();
  const supabase = await criarClienteServidor();
  const { data: linhas } = await supabase.from("configuracoes").select("id");
  return (
    <div>
      <Titulo>Configurações da empresa</Titulo>
      <Secao titulo="Regras dos compartimentos">
        <Formulario acao={salvarConfiguracoes}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo
              rotulo="Capacidade dos compartimentos em múltiplos de (litros)"
              nome="multiplo"
              padrao={config.multiplo}
              obrigatorio
              inputMode="numeric"
              ajuda="Ao cadastrar ou alterar um caminhão, cada compartimento precisa seguir este múltiplo."
            />
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input type="checkbox" name="permitir_dividido" defaultChecked={config.permitirDividido} />
              Permitir que um compartimento leve o mesmo produto para mais de um posto
            </label>
          </div>
          <Campo rotulo="Motivo da alteração" nome="motivo_alteracao" obrigatorio ajuda="Fica registrado no histórico." />
        </Formulario>
      </Secao>
      <HistoricoAlteracoes filtros={[{ tabela: "configuracoes", ids: (linhas ?? []).map((l) => l.id) }]} />
    </div>
  );
}
