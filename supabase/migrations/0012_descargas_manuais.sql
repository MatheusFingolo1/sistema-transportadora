-- Descargas lançadas manualmente pelo administrador (dias retroativos ou
-- descargas sem viagem no sistema). Entram nas contas do estoque junto com
-- as descargas informadas pelos motoristas.

create table public.descargas_manuais (
  id uuid primary key default gen_random_uuid(),
  posto_id uuid not null references public.postos (id),
  produto_id uuid not null references public.produtos (id),
  volume_l integer not null check (volume_l > 0),
  data_hora_descarga timestamptz not null,
  nota_fiscal text,
  observacoes text,
  ativo boolean not null default true,
  registrado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create index descargas_manuais_posto_data on public.descargas_manuais (posto_id, data_hora_descarga);

create trigger historico_iu before insert or update on public.descargas_manuais
  for each row execute function public.registrar_historico();
create trigger historico_d after delete on public.descargas_manuais
  for each row execute function public.registrar_historico();

alter table public.descargas_manuais enable row level security;
create policy descargas_manuais_leitura on public.descargas_manuais for select to authenticated
  using (public.eh_admin() or public.responsavel_posto(posto_id));
create policy descargas_manuais_admin on public.descargas_manuais for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update on public.descargas_manuais to authenticated;
grant all on public.descargas_manuais to service_role;
revoke all on public.descargas_manuais from anon;

-- Somas de descargas: motoristas + lançamentos manuais ativos
create or replace function public.descargas_do_dia(p_posto uuid, p_data date)
returns table (produto_id uuid, volume_l bigint, quantidade integer)
language sql
stable
security definer
set search_path = public
as $$
  select x.produto_id, sum(x.volume_l)::bigint, sum(x.qtd)::int
    from (
      select d.produto_id, sum(dd.volume_l) as volume_l, count(distinct d.id) as qtd
        from public.descarga_destinos dd
        join public.descargas d on d.id = dd.descarga_id
       where dd.posto_id = p_posto
         and (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date = p_data
       group by d.produto_id
      union all
      select m.produto_id, sum(m.volume_l), count(*)
        from public.descargas_manuais m
       where m.posto_id = p_posto and m.ativo
         and (m.data_hora_descarga at time zone 'America/Sao_Paulo')::date = p_data
       group by m.produto_id
    ) x
   where public.eh_admin() or public.responsavel_posto(p_posto)
   group by x.produto_id
$$;

create or replace function public.descargas_desde(p_posto uuid, p_inicio timestamptz)
returns table (produto_id uuid, volume_l bigint)
language sql
stable
security definer
set search_path = public
as $$
  select x.produto_id, sum(x.volume_l)::bigint
    from (
      select d.produto_id, dd.volume_l
        from public.descarga_destinos dd
        join public.descargas d on d.id = dd.descarga_id
       where dd.posto_id = p_posto and d.data_hora_descarga >= p_inicio
      union all
      select m.produto_id, m.volume_l
        from public.descargas_manuais m
       where m.posto_id = p_posto and m.ativo and m.data_hora_descarga >= p_inicio
    ) x
   where public.eh_admin() or public.responsavel_posto(p_posto)
   group by x.produto_id
$$;

create or replace function public.descargas_por_dia(p_posto uuid, p_inicio date, p_fim date)
returns table (data date, produto_id uuid, volume_l bigint, quantidade integer)
language sql
stable
security definer
set search_path = public
as $$
  select x.dia, x.produto_id, sum(x.volume_l)::bigint, sum(x.qtd)::int
    from (
      select (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date as dia, d.produto_id,
             sum(dd.volume_l) as volume_l, count(distinct d.id) as qtd
        from public.descarga_destinos dd
        join public.descargas d on d.id = dd.descarga_id
       where dd.posto_id = p_posto
         and (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
       group by 1, 2
      union all
      select (m.data_hora_descarga at time zone 'America/Sao_Paulo')::date, m.produto_id, sum(m.volume_l), count(*)
        from public.descargas_manuais m
       where m.posto_id = p_posto and m.ativo
         and (m.data_hora_descarga at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
       group by 1, 2
    ) x
   where public.eh_admin() or public.responsavel_posto(p_posto)
   group by 1, 2
$$;
