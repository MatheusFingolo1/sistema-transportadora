-- Calculadora de pedido do administrador.
-- O estoque das 00:00 passa a ser lançado só pelo administrador (pela calculadora);
-- o escritório do posto vê o estoque lançado e continua informando a venda.
-- Guarda também a previsão usada em cada lançamento (venda média e chegada por produto).

create table public.estoque_medicao_produtos (
  id uuid primary key default gen_random_uuid(),
  medicao_id uuid not null references public.estoque_medicoes (id) on delete cascade,
  produto_id uuid not null references public.produtos (id),
  venda_prevista_l integer check (venda_prevista_l >= 0),
  chegada_prevista_l integer check (chegada_prevista_l >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (medicao_id, produto_id)
);

create trigger historico_iu before insert or update on public.estoque_medicao_produtos
  for each row execute function public.registrar_historico();
create trigger historico_d after delete on public.estoque_medicao_produtos
  for each row execute function public.registrar_historico();

alter table public.estoque_medicao_produtos enable row level security;

-- Leitura: admin ou escritório do posto. Gravação: só admin.
drop policy if exists medicoes_acesso on public.estoque_medicoes;
create policy medicoes_leitura on public.estoque_medicoes for select to authenticated
  using (public.eh_admin() or public.responsavel_posto(posto_id));
create policy medicoes_admin on public.estoque_medicoes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists medicao_tanques_acesso on public.estoque_medicao_tanques;
create policy medicao_tanques_leitura on public.estoque_medicao_tanques for select to authenticated
  using (exists (select 1 from public.estoque_medicoes m where m.id = medicao_id
                  and (public.eh_admin() or public.responsavel_posto(m.posto_id))));
create policy medicao_tanques_admin on public.estoque_medicao_tanques for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy medicao_produtos_leitura on public.estoque_medicao_produtos for select to authenticated
  using (exists (select 1 from public.estoque_medicoes m where m.id = medicao_id
                  and (public.eh_admin() or public.responsavel_posto(m.posto_id))));
create policy medicao_produtos_admin on public.estoque_medicao_produtos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

grant select, insert, update on public.estoque_medicao_produtos to authenticated;
grant all on public.estoque_medicao_produtos to service_role;
revoke all on public.estoque_medicao_produtos from anon;
