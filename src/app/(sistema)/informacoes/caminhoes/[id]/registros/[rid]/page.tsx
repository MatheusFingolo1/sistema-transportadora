import Link from "next/link";
import { notFound } from "next/navigation";
import { obterUsuario } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { data as fData, km, litros, reais, texto } from "@/lib/formato";
import { NOME_TIPO_REGISTRO } from "@/lib/rotulos";
import { Anexos } from "@/components/anexos";
import { HistoricoAlteracoes } from "@/components/historico";
import { FormRegistro } from "@/components/form-registro";
import { Dado, Etiqueta, Secao, Titulo } from "@/components/ui";

export default async function Registro({ params }: PageProps<"/informacoes/caminhoes/[id]/registros/[rid]">) {
  const { id, rid } = await params;
  const usuario = await obterUsuario();
  const supabase = await criarClienteServidor();
  // A consulta só retorna algo se o usuário puder ver o histórico administrativo
  const { data: r } = await supabase.from("caminhao_registros").select("*, caminhoes(placa)").eq("id", rid).eq("caminhao_id", id).maybeSingle();
  if (!r) notFound();
  const placa = (r.caminhoes as unknown as { placa: string }).placa;
  const caminho = `/informacoes/caminhoes/${id}/registros/${rid}`;
  const cls = (v: unknown) => (v == null || v === "" ? "italic text-slate-400" : "");

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link href={`/informacoes/caminhoes/${id}`} className="text-blue-700 hover:underline">← Caminhão {placa}</Link>
      </p>
      <Titulo>
        {NOME_TIPO_REGISTRO[r.tipo]} · {fData(r.data)} <Etiqueta tipo="restrito">Acesso restrito</Etiqueta>
      </Titulo>
      <Secao titulo="Registro">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Dado rotulo="Quilometragem"><span className={cls(r.quilometragem)}>{km(r.quilometragem)}</span></Dado>
          <Dado rotulo="Volume"><span className={cls(r.volume_l)}>{litros(r.volume_l)}</span></Dado>
          <Dado rotulo="Valor"><span className={cls(r.valor)}>{reais(r.valor)}</span></Dado>
          <Dado rotulo="Descrição"><span className={cls(r.descricao)}>{texto(r.descricao)}</span></Dado>
          <Dado rotulo="Origem"><span className={cls(r.origem)}>{texto(r.origem)}</span></Dado>
          <Dado rotulo="Destino"><span className={cls(r.destino)}>{texto(r.destino)}</span></Dado>
          <Dado rotulo="Observações"><span className={cls(r.observacoes)}>{texto(r.observacoes)}</span></Dado>
        </dl>
        {usuario.papel === "admin" && (
          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-medium text-blue-700">Corrigir registro</summary>
            <div className="mt-4">
              <FormRegistro caminhaoId={id} registro={r} />
            </div>
          </details>
        )}
      </Secao>
      <Anexos entidade="caminhao_registro" entidadeId={rid} caminhoPagina={caminho} titulo="Anexos do registro" />
      {usuario.papel === "admin" && <HistoricoAlteracoes filtros={[{ tabela: "caminhao_registros", ids: [rid] }]} />}
    </div>
  );
}
