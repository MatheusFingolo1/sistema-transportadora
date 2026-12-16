-- Descargas de um posto somadas por dia e produto, num intervalo de datas
-- (usado na planilha de estoque e vendas). Nenhum dado é alterado.
create or replace function public.descargas_por_dia(p_posto uuid, p_inicio date, p_fim date)
returns table (data date, produto_id uuid, volume_l bigint, quantidade integer)
language sql
stable
security definer
set search_path = public
as $$
  select (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date, d.produto_id, sum(dd.volume_l)::bigint, count(distinct d.id)::int
    from public.descarga_destinos dd
    join public.descargas d on d.id = dd.descarga_id
   where dd.posto_id = p_posto
     and (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
     and (public.eh_admin() or public.responsavel_posto(p_posto))
   group by 1, 2
$$;
grant execute on function public.descargas_por_dia(uuid, date, date) to authenticated, service_role;
revoke execute on function public.descargas_por_dia(uuid, date, date) from anon, public;
