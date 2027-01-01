-- Conciliação: o escritório do posto que recebeu o produto relata o estoque
-- inicial, a descarga e o estoque final antes de concluir.
-- Nenhum dado existente é alterado; conciliações já concluídas continuam concluídas.

alter table public.conciliacoes
  add column estoque_inicial_l integer check (estoque_inicial_l >= 0),
  add column estoque_descarga_l integer check (estoque_descarga_l >= 0),
  add column estoque_final_l integer check (estoque_final_l >= 0),
  add column estoque_informado_em timestamptz,
  add column estoque_informado_por uuid,
  -- ou os três volumes foram relatados, ou nenhum
  add constraint conciliacoes_estoque_completo check (
    num_nonnulls(estoque_inicial_l, estoque_descarga_l, estoque_final_l, estoque_informado_em) in (0, 4)
  );

grant update (estoque_inicial_l, estoque_descarga_l, estoque_final_l, estoque_informado_em, estoque_informado_por)
  on public.conciliacoes to authenticated;

alter table public.conciliacao_eventos drop constraint conciliacao_eventos_tipo_check;
alter table public.conciliacao_eventos add constraint conciliacao_eventos_tipo_check
  check (tipo in ('criacao', 'comentario', 'estado', 'manifestacao', 'estoque'));

-- Mesmas regras de antes, mais a do estoque. O posto que só aparece na nota
-- (papel 'nota') não recebeu produto e por isso não relata estoque.
create or replace function public.validar_conciliacao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'concluida' and new.exige_manifestacao and new.manifestacao_em is null then
    raise exception 'A manifestação do escritório do posto indicado na nota é obrigatória antes de concluir a conciliação.';
  end if;
  if new.estado = 'concluida' and exists (
       select 1 from public.descargas d where d.id = new.descarga_id and d.exige_manifestacao)
     and exists (
       select 1 from public.conciliacoes c
        where c.descarga_id = new.descarga_id and c.exige_manifestacao and c.manifestacao_em is null and c.id <> new.id) then
    raise exception 'Ainda falta a manifestação do escritório do posto indicado na nota.';
  end if;
  if new.estado = 'concluida' and new.papel <> 'nota' and new.estoque_informado_em is null
     and (old.estado <> 'concluida' or old.estoque_informado_em is not null) then
    raise exception 'Informe o estoque inicial, a descarga e o estoque final do produto antes de concluir a conciliação.';
  end if;
  return new;
end;
$$;
