-- Ordem fixa dos postos (posto novo vai para o fim da fila) e
-- venda diária fixa por posto e produto (usada na calculadora de pedido).

alter table public.postos add column if not exists ordem integer;

update public.postos p
   set ordem = v.ordem
  from (values ('via light', 1), ('via iguaçu', 2), ('providência', 3), ('cascão', 4), ('dinnei', 5),
               ('josi', 6), ('nordeste petróleo', 7), ('novo sonap', 8), ('parada certa', 9),
               ('netinho', 10), ('fórmula v1', 11), ('queimados', 12)) v(nome, ordem)
 where lower(p.nome) = v.nome;

-- Postos fora da lista vão depois do último, na ordem em que foram cadastrados
with resto as (
  select id, row_number() over (order by criado_em, nome) as n
    from public.postos where ordem is null
)
update public.postos p
   set ordem = (select coalesce(max(ordem), 0) from public.postos where ordem is not null) + resto.n
  from resto where resto.id = p.id;

create or replace function public.postos_ordem_no_fim()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.ordem is null then
    select coalesce(max(ordem), 0) + 1 into new.ordem from public.postos;
  end if;
  return new;
end;
$$;

drop trigger if exists postos_ordem on public.postos;
create trigger postos_ordem before insert on public.postos
  for each row execute function public.postos_ordem_no_fim();

alter table public.postos alter column ordem set not null;
create index if not exists postos_ordem_idx on public.postos (ordem);

create table public.posto_venda_fixa (
  id uuid primary key default gen_random_uuid(),
  posto_id uuid not null references public.postos (id) on delete cascade,
  produto_id uuid not null references public.produtos (id),
  volume_l integer not null check (volume_l >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (posto_id, produto_id)
);

create trigger historico_iu before insert or update on public.posto_venda_fixa
  for each row execute function public.registrar_historico();
create trigger historico_d after delete on public.posto_venda_fixa
  for each row execute function public.registrar_historico();

alter table public.posto_venda_fixa enable row level security;
create policy venda_fixa_admin on public.posto_venda_fixa for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

grant select, insert, update, delete on public.posto_venda_fixa to authenticated;
grant all on public.posto_venda_fixa to service_role;
revoke all on public.posto_venda_fixa from anon;
