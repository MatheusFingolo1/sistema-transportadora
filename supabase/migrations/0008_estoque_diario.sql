-- =====================================================================
-- Estoque diário dos postos: tanques, medição de 00:00 e venda informada.
-- A venda estimada é calculada pelo sistema:
--   estoque 00:00 do dia + descargas do dia - estoque 00:00 do dia seguinte
-- e comparada com a venda informada pelo escritório (sistema do posto).
-- Nenhum dado existente é alterado.
-- =====================================================================

-- Tanques de cada posto (configurados pelo administrador)
create table public.posto_tanques (
  id uuid primary key default gen_random_uuid(),
  posto_id uuid not null references public.postos (id) on delete cascade,
  numero integer not null check (numero > 0),
  produto_id uuid not null references public.produtos (id),
  capacidade_l integer not null check (capacidade_l > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (posto_id, numero)
);

-- Medição do estoque às 00:00 de uma data (uma por posto e dia)
create table public.estoque_medicoes (
  id uuid primary key default gen_random_uuid(),
  posto_id uuid not null references public.postos (id),
  data date not null,
  observacoes text,
  registrado_por uuid default auth.uid(),
  registrado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (posto_id, data)
);

create table public.estoque_medicao_tanques (
  id uuid primary key default gen_random_uuid(),
  medicao_id uuid not null references public.estoque_medicoes (id) on delete cascade,
  tanque_id uuid not null references public.posto_tanques (id),
  -- produto e capacidade copiados no momento da medição (o tanque pode mudar depois)
  produto_id uuid not null references public.produtos (id),
  capacidade_l integer not null,
  volume_l integer not null check (volume_l >= 0),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (medicao_id, tanque_id)
);

-- Venda do dia informada pelo escritório (vinda do sistema do posto)
create table public.estoque_vendas (
  id uuid primary key default gen_random_uuid(),
  posto_id uuid not null references public.postos (id),
  data date not null,
  produto_id uuid not null references public.produtos (id),
  volume_l integer not null check (volume_l >= 0),
  registrado_por uuid default auth.uid(),
  registrado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (posto_id, data, produto_id)
);

-- Histórico automático
do $$
declare
  t text;
begin
  foreach t in array array['posto_tanques', 'estoque_medicoes', 'estoque_medicao_tanques', 'estoque_vendas']
  loop
    execute format('create trigger historico_iu before insert or update on public.%I
                    for each row execute function public.registrar_historico()', t);
    execute format('create trigger historico_d after delete on public.%I
                    for each row execute function public.registrar_historico()', t);
  end loop;
end;
$$;

-- O volume medido não pode passar da capacidade do tanque
create or replace function public.validar_medicao_tanque()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tanque public.posto_tanques;
  v_posto uuid;
begin
  select * into v_tanque from public.posto_tanques where id = new.tanque_id;
  select posto_id into v_posto from public.estoque_medicoes where id = new.medicao_id;
  if v_tanque.posto_id is distinct from v_posto then
    raise exception 'O tanque não pertence a este posto.';
  end if;
  if new.volume_l > new.capacidade_l then
    raise exception 'Tanque %: o volume informado (% L) passa da capacidade (% L).', v_tanque.numero, new.volume_l, new.capacidade_l;
  end if;
  return new;
end;
$$;
create trigger validar_medicao_tanque before insert or update on public.estoque_medicao_tanques
  for each row execute function public.validar_medicao_tanque();

-- Descargas recebidas por um posto num dia (horário de Brasília), por produto.
-- Usa o volume informado pelo motorista para cada posto que recebeu.
create or replace function public.descargas_do_dia(p_posto uuid, p_data date)
returns table (produto_id uuid, volume_l bigint, quantidade integer)
language sql
stable
security definer
set search_path = public
as $$
  select d.produto_id, sum(dd.volume_l)::bigint, count(distinct d.id)::int
    from public.descarga_destinos dd
    join public.descargas d on d.id = dd.descarga_id
   where dd.posto_id = p_posto
     and (d.data_hora_descarga at time zone 'America/Sao_Paulo')::date = p_data
     and (public.eh_admin() or public.responsavel_posto(p_posto))
   group by d.produto_id
$$;

-- Descargas recebidas desde um momento (para o estoque estimado atual)
create or replace function public.descargas_desde(p_posto uuid, p_inicio timestamptz)
returns table (produto_id uuid, volume_l bigint)
language sql
stable
security definer
set search_path = public
as $$
  select d.produto_id, sum(dd.volume_l)::bigint
    from public.descarga_destinos dd
    join public.descargas d on d.id = dd.descarga_id
   where dd.posto_id = p_posto
     and d.data_hora_descarga >= p_inicio
     and (public.eh_admin() or public.responsavel_posto(p_posto))
   group by d.produto_id
$$;

-- ---------------------------------------------------------------------
-- RLS: escritório só vê e preenche os próprios postos; admin tudo
-- ---------------------------------------------------------------------
alter table public.posto_tanques enable row level security;
alter table public.estoque_medicoes enable row level security;
alter table public.estoque_medicao_tanques enable row level security;
alter table public.estoque_vendas enable row level security;

create policy tanques_leitura on public.posto_tanques for select to authenticated
  using (public.eh_admin() or public.responsavel_posto(posto_id));
create policy tanques_admin on public.posto_tanques for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy medicoes_acesso on public.estoque_medicoes for all to authenticated
  using (public.eh_admin() or public.responsavel_posto(posto_id))
  with check (public.eh_admin() or public.responsavel_posto(posto_id));

create policy medicao_tanques_acesso on public.estoque_medicao_tanques for all to authenticated
  using (exists (select 1 from public.estoque_medicoes m where m.id = medicao_id
                  and (public.eh_admin() or public.responsavel_posto(m.posto_id))))
  with check (exists (select 1 from public.estoque_medicoes m where m.id = medicao_id
                  and (public.eh_admin() or public.responsavel_posto(m.posto_id))));

create policy vendas_acesso on public.estoque_vendas for all to authenticated
  using (public.eh_admin() or public.responsavel_posto(posto_id))
  with check (public.eh_admin() or public.responsavel_posto(posto_id));

grant select, insert, update, delete on public.posto_tanques, public.estoque_medicoes,
  public.estoque_medicao_tanques, public.estoque_vendas to authenticated;
grant all on public.posto_tanques, public.estoque_medicoes,
  public.estoque_medicao_tanques, public.estoque_vendas to service_role;
-- Medições e vendas são corrigidas, não apagadas (o histórico guarda o valor anterior)
revoke delete, truncate on public.estoque_medicoes, public.estoque_medicao_tanques, public.estoque_vendas from authenticated;
revoke all on all tables in schema public from anon;
grant execute on function public.descargas_do_dia(uuid, date), public.descargas_desde(uuid, timestamptz) to authenticated, service_role;
revoke execute on function public.descargas_do_dia(uuid, date), public.descargas_desde(uuid, timestamptz) from anon;
