-- Fretes a receber: valor geral por litro (com data de início), valor especial
-- por viagem e as linhas do relatório. Nenhum dado existente é apagado.

-- ---------------------------------------------------------------------
-- Valor geral do litro. Cada valor vale a partir de uma data, para que uma
-- mudança de preço não altere os fretes dos dias anteriores.
-- ---------------------------------------------------------------------
create table public.frete_tarifas (
  id uuid primary key default gen_random_uuid(),
  valor_litro numeric(10, 4) not null check (valor_litro > 0),
  vigente_desde date not null unique,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);

-- Valor especial por litro de uma viagem: substitui o valor geral
create table public.frete_especiais (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null unique references public.viagens (id) on delete cascade,
  valor_litro numeric(10, 4) not null check (valor_litro > 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);

do $$
declare
  t text;
begin
  foreach t in array array['frete_tarifas', 'frete_especiais'] loop
    execute format('create trigger historico_iu before insert or update on public.%I
                    for each row execute function public.registrar_historico()', t);
    execute format('create trigger historico_d after delete on public.%I
                    for each row execute function public.registrar_historico()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
                    using (public.eh_admin()) with check (public.eh_admin())', t || '_admin', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end;
$$;
grant select, insert, update on public.frete_tarifas to authenticated;
grant select, insert, update, delete on public.frete_especiais to authenticated;

-- Valor atual informado pelo responsável
insert into public.frete_tarifas (valor_litro, vigente_desde, motivo_alteracao)
values (0.05, '2020-01-01', 'Valor inicial informado: R$ 0,05 por litro puxado');

-- ---------------------------------------------------------------------
-- Os postos aparecem em dois quadros no relatório, como na planilha
-- ---------------------------------------------------------------------
alter table public.postos add column if not exists quadro_fretes smallint not null default 1 check (quadro_fretes in (1, 2));
update public.postos set quadro_fretes = 2
 where lower(nome) in ('via light', 'via iguaçu', 'providência', 'cascão', 'dinnei', 'josi');

-- ---------------------------------------------------------------------
-- Linhas do relatório: uma por descarga e posto que recebeu.
-- conciliada: todos os postos envolvidos na descarga concluíram a conciliação.
-- situacao: o que o escritório informou (baixa, devolucao, avancado ou sem_intercorrencia).
-- volume_frete_l: o total de cada descarga é arredondado ao múltiplo de
-- 1.000 L mais próximo e dividido entre os postos sem cobrar duas vezes.
-- viagem_total_l: carga da viagem inteira (mesmo arredondamento).
-- ---------------------------------------------------------------------
create or replace function public.fretes_linhas(p_inicio date, p_fim date)
returns table (
  id uuid, descarga_id uuid, viagem_id uuid, data date, caminhao_id uuid, motorista_id uuid, base_id uuid, produto_id uuid,
  posto_nota_id uuid, posto_id uuid, numero_pedido text, volume_l integer, volume_frete_l integer, viagem_total_l integer,
  conciliada boolean, situacao text, valor_especial numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with no_periodo as (
    select d.*, (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date as dia
      from public.descargas d
     where public.eh_admin()
       and d.data_hora_descarga >= p_inicio::timestamp at time zone 'America/Sao_Paulo'
       and d.data_hora_descarga < (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo'
  ),
  totais as (
    select i.viagem_id,
           sum(round(coalesce((select sum(dd.volume_l) from public.descargas d
                                 join public.descarga_destinos dd on dd.descarga_id = d.id
                                where d.item_id = i.id), i.volume_l, 0)::numeric, -3))::int as total
      from public.viagem_itens i
     where i.viagem_id in (select n.viagem_id from no_periodo n)
     group by i.viagem_id
  ),
  conc as (
    select c.descarga_id,
           bool_and(c.estado = 'concluida') as conciliada,
           max(c.manif_destino_saldo::text) as destino,
           bool_or(exists (select 1 from public.conciliacao_eventos ev
                            where ev.conciliacao_id = c.id and ev.estado_novo = 'avancado_baixa')) as avancado
      from public.conciliacoes c
     where c.descarga_id in (select n.id from no_periodo n)
     group by c.descarga_id
  ),
  partes as (
    select dd.id, dd.descarga_id, dd.posto_id, dd.volume_l,
           sum(dd.volume_l) over (partition by dd.descarga_id order by dd.volume_l desc, dd.id) as acumulado
      from public.descarga_destinos dd
     where dd.descarga_id in (select n.id from no_periodo n)
  )
  select p.id, d.id, d.viagem_id, d.dia, v.caminhao_id, v.motorista_id, coalesce(d.base_efetiva_id, b.base_id),
         d.produto_id, d.posto_nota_id, p.posto_id, i.numero_pedido, p.volume_l,
         (round(p.acumulado::numeric, -3) - round((p.acumulado - p.volume_l)::numeric, -3))::int,
         t.total,
         coalesce(c.conciliada, false),
         case when c.destino = 'baixa' then 'baixa'
              when c.destino = 'devolucao_produto' then 'devolucao'
              when c.avancado then 'avancado'
              else 'sem_intercorrencia' end,
         fe.valor_litro
    from partes p
    join no_periodo d on d.id = p.descarga_id
    join public.viagens v on v.id = d.viagem_id
    join public.viagem_itens i on i.id = d.item_id
    join public.viagem_entregas e on e.id = i.entrega_id
    join public.viagem_bases b on b.id = e.viagem_base_id
    join totais t on t.viagem_id = d.viagem_id
    left join conc c on c.descarga_id = d.id
    left join public.frete_especiais fe on fe.viagem_id = d.viagem_id
$$;
revoke execute on function public.fretes_linhas(date, date) from public, anon;
grant execute on function public.fretes_linhas(date, date) to authenticated, service_role;
