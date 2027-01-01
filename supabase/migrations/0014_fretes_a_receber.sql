-- Fretes a receber: valor por litro (com data de início) e a base do relatório
-- por caminhão. Nenhum dado existente é apagado.

-- ---------------------------------------------------------------------
-- Valor do frete por litro. Cada valor vale a partir de uma data, para que
-- uma mudança de preço não altere os fretes dos dias anteriores.
-- caminhao_id vazio = vale para todos os caminhões.
-- ---------------------------------------------------------------------
create table public.frete_tarifas (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid references public.caminhoes (id),
  valor_litro numeric(10, 4) not null check (valor_litro > 0),
  vigente_desde date not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  constraint frete_tarifas_unica unique nulls not distinct (caminhao_id, vigente_desde)
);

create trigger historico_iu before insert or update on public.frete_tarifas
  for each row execute function public.registrar_historico();
create trigger historico_d after delete on public.frete_tarifas
  for each row execute function public.registrar_historico();

alter table public.frete_tarifas enable row level security;
create policy frete_tarifas_admin on public.frete_tarifas for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
revoke all on public.frete_tarifas from anon, authenticated;
grant select, insert, update on public.frete_tarifas to authenticated;
grant all on public.frete_tarifas to service_role;

-- Valor atual informado pelo responsável
insert into public.frete_tarifas (valor_litro, vigente_desde, motivo_alteracao)
values (0.05, '2020-01-01', 'Valor inicial informado: R$ 0,05 por litro puxado');

-- ---------------------------------------------------------------------
-- Caminhão nas descargas lançadas pelo administrador (opcional)
-- ---------------------------------------------------------------------
alter table public.descargas_manuais add column if not exists caminhao_id uuid references public.caminhoes (id);

-- ---------------------------------------------------------------------
-- Os postos aparecem em dois quadros no relatório, como na planilha
-- ---------------------------------------------------------------------
alter table public.postos add column if not exists quadro_fretes smallint not null default 1 check (quadro_fretes in (1, 2));
update public.postos set quadro_fretes = 2
 where lower(nome) in ('via light', 'via iguaçu', 'providência', 'cascão', 'dinnei', 'josi');

-- ---------------------------------------------------------------------
-- Linhas do relatório:
--   motorista = descarga registrada (uma linha por posto que recebeu)
--   manual    = descarga lançada pelo administrador
--   pendente  = item de viagem aprovada ainda sem relatório de descarga
-- volume_frete_l: o total de cada descarga é arredondado ao múltiplo de
-- 1.000 L mais próximo e dividido entre os postos sem cobrar duas vezes.
-- viagem_total_l: carga da viagem inteira (mesmo arredondamento).
-- ---------------------------------------------------------------------
create or replace function public.fretes_linhas(p_inicio date, p_fim date)
returns table (
  origem text, id uuid, viagem_id uuid, data date, caminhao_id uuid, base_id uuid, produto_id uuid,
  posto_nota_id uuid, posto_id uuid, numero_pedido text, volume_l integer, volume_frete_l integer, viagem_total_l integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with totais as (
    select i.viagem_id,
           sum(round(coalesce((select sum(dd.volume_l) from public.descargas d
                                 join public.descarga_destinos dd on dd.descarga_id = d.id
                                where d.item_id = i.id), i.volume_l, 0)::numeric, -3))::int as total
      from public.viagem_itens i
     group by i.viagem_id
  ),
  partes as (
    select dd.id, dd.descarga_id, dd.posto_id, dd.volume_l,
           sum(dd.volume_l) over (partition by dd.descarga_id order by dd.volume_l desc, dd.id) as acumulado
      from public.descarga_destinos dd
  )
  select 'motorista', p.id, d.viagem_id, (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date,
         v.caminhao_id, coalesce(d.base_efetiva_id, b.base_id), d.produto_id, d.posto_nota_id, p.posto_id,
         i.numero_pedido, p.volume_l,
         (round(p.acumulado::numeric, -3) - round((p.acumulado - p.volume_l)::numeric, -3))::int,
         t.total
    from partes p
    join public.descargas d on d.id = p.descarga_id
    join public.viagens v on v.id = d.viagem_id
    join public.viagem_itens i on i.id = d.item_id
    join public.viagem_entregas e on e.id = i.entrega_id
    join public.viagem_bases b on b.id = e.viagem_base_id
    left join totais t on t.viagem_id = d.viagem_id
   where public.eh_admin()
     and (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
  union all
  select 'manual', m.id, null, (m.data_hora_descarga at time zone 'America/Sao_Paulo')::date,
         m.caminhao_id, null, m.produto_id, null, m.posto_id, null, m.volume_l,
         round(m.volume_l::numeric, -3)::int, null
    from public.descargas_manuais m
   where public.eh_admin() and m.ativo
     and (m.data_hora_descarga at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
  union all
  select 'pendente', i.id, v.id, v.data_retirada, v.caminhao_id, b.base_id, i.produto_id, e.posto_nota_id,
         coalesce(e.posto_destino_id, e.posto_nota_id), i.numero_pedido, i.volume_l,
         round(i.volume_l::numeric, -3)::int, t.total
    from public.viagem_itens i
    join public.viagens v on v.id = i.viagem_id
    join public.viagem_entregas e on e.id = i.entrega_id
    join public.viagem_bases b on b.id = e.viagem_base_id
    left join totais t on t.viagem_id = v.id
   where public.eh_admin() and v.status = 'aprovada' and i.volume_l is not null
     and v.data_retirada between p_inicio and p_fim
     and not exists (select 1 from public.descargas d where d.item_id = i.id)
$$;
revoke execute on function public.fretes_linhas(date, date) from public, anon;
grant execute on function public.fretes_linhas(date, date) to authenticated, service_role;
