import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { litros } from "@/lib/formato";
import { salvarTanque } from "@/lib/acoes/estoque";
import { Formulario } from "./formulario";
import { Celula, Etiqueta, Secao, Tabela, Vazio, estiloInput } from "./ui";

/** Tanques do posto (cadastro do administrador; o escritório só consulta). */
export async function TanquesPosto({ postoId }: { postoId: string }) {
  const usuario = await obterUsuario();
  if (usuario.papel !== "admin" && usuario.papel !== "posto") return null;
  const admin = usuario.papel === "admin";
  const supabase = await criarClienteServidor();
  const [{ data: tanques }, { data: produtos }] = await Promise.all([
    supabase.from("posto_tanques").select("id, numero, produto_id, capacidade_l, ativo").eq("posto_id", postoId).order("numero"),
    supabase.from("produtos").select("id, nome, ativo").order("nome"),
  ]);
  const nome = (id: string) => produtos?.find((p) => p.id === id)?.nome ?? "produto";
  const proximo = Math.max(0, ...(tanques ?? []).map((t) => t.numero)) + 1;
  const opcoes = (produtos ?? []).filter((p) => p.ativo);

  const camposTanque = (t?: { numero: number; produto_id: string; capacidade_l: number }) => (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Nº do tanque *</span>
        <input name="numero" required inputMode="numeric" defaultValue={t?.numero ?? proximo} className={estiloInput} />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Produto *</span>
        <select name="produto_id" required defaultValue={t?.produto_id ?? ""} className={estiloInput}>
          <option value="">Escolha...</option>
          {opcoes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Capacidade máxima (L) *</span>
        <input name="capacidade_l" required inputMode="numeric" defaultValue={t?.capacidade_l ?? ""} className={estiloInput} />
      </label>
    </div>
  );

  return (
    <div id="tanques">
      <Secao titulo="Tanques do posto">
        {!tanques?.length ? (
          <Vazio>Nenhum tanque cadastrado.</Vazio>
        ) : (
          <Tabela cabecalho={["Tanque", "Produto", "Capacidade máxima", "Situação", ...(admin ? [""] : [])]}>
            {tanques.map((t) => (
              <tr key={t.id}>
                <Celula>{t.numero}</Celula>
                <Celula>{nome(t.produto_id)}</Celula>
                <Celula>{litros(t.capacidade_l)}</Celula>
                <Celula>{t.ativo ? <Etiqueta tipo="real">ativo</Etiqueta> : <Etiqueta tipo="neutro">inativo</Etiqueta>}</Celula>
                {admin && (
                  <Celula>
                    <details>
                      <summary className="cursor-pointer text-sm text-blue-700">Alterar</summary>
                      <div className="mt-2 min-w-96">
                        <Formulario acao={salvarTanque.bind(null, postoId, t.id)} textoBotao="Salvar tanque">
                          {camposTanque(t)}
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="flex items-center gap-2 text-sm">
                              <input type="checkbox" name="ativo" defaultChecked={t.ativo} /> Tanque ativo
                            </label>
                            <label className="block">
                              <span className="text-sm font-medium text-slate-700">Motivo *</span>
                              <input name="motivo_alteracao" className={estiloInput} />
                            </label>
                          </div>
                        </Formulario>
                      </div>
                    </details>
                  </Celula>
                )}
              </tr>
            ))}
          </Tabela>
        )}
        {admin && (
          <div className="mt-5 rounded-md bg-slate-50 p-4" data-incluir-tanque>
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Incluir tanque</h3>
            <div>
              {opcoes.length ? (
                <Formulario acao={salvarTanque.bind(null, postoId, null)} textoBotao="Incluir tanque">
                  {camposTanque()}
                </Formulario>
              ) : (
                <Vazio>Cadastre os produtos antes de incluir tanques.</Vazio>
              )}
            </div>
          </div>
        )}
      </Secao>
    </div>
  );
}
