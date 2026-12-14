-- =====================================================================
-- Histórico de alterações, regras de acesso (RLS) e consultas de apoio
-- =====================================================================

-- ---------------------------------------------------------------------
-- Histórico automático: toda inclusão, alteração ou exclusão nas tabelas
-- de cadastro gera um registro com autor, data, valores anteriores,
-- valores novos e motivo (quando informado).
-- ---------------------------------------------------------------------
create or replace function public.registrar_historico()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_autor uuid := auth.uid();
  v_email text;
  v_motivo text;
  v_antes jsonb;
  v_depois jsonb;
  v_ignorar text[] := array['atualizado_em', 'motivo_alteracao', 'senha_cifrada'];
begin
  select email into v_email from public.perfis where id = v_autor;

  if tg_op = 'DELETE' then
    insert into public.historico_alteracoes (tabela, registro_id, acao, autor_id, autor_email, motivo, valores_anteriores)
    values (tg_table_name, old.id, 'excluido', v_autor, v_email, nullif(current_setting('app.motivo', true), ''),
            to_jsonb(old) - v_ignorar);
    return old;
  end if;

  v_motivo := nullif(trim(new.motivo_alteracao), '');
  new.motivo_alteracao := null;

  if tg_op = 'INSERT' then
    v_depois := to_jsonb(new) - v_ignorar;
    insert into public.historico_alteracoes (tabela, registro_id, acao, autor_id, autor_email, motivo, valores_novos)
    values (tg_table_name, new.id, 'criado', v_autor, v_email, v_motivo, v_depois);
    return new;
  end if;

  -- UPDATE: guarda somente se algo mudou de fato
  v_antes := to_jsonb(old) - v_ignorar;
  v_depois := to_jsonb(new) - v_ignorar;
  if v_antes is distinct from v_depois then
    new.atualizado_em := now();
    insert into public.historico_alteracoes (tabela, registro_id, acao, autor_id, autor_email, motivo, valores_anteriores, valores_novos)
    select tg_table_name, new.id, 'alterado', v_autor, v_email, v_motivo,
           (select jsonb_object_agg(k, v_antes -> k) from jsonb_object_keys(v_depois) k where v_antes -> k is distinct from v_depois -> k),
           (select jsonb_object_agg(k, v_depois -> k) from jsonb_object_keys(v_depois) k where v_antes -> k is distinct from v_depois -> k);
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['postos', 'bases', 'motoristas', 'caminhoes', 'compartimentos',
                           'caminhao_registros', 'perfis', 'autorizacoes_historico', 'anexos']
  loop
    execute format('create trigger historico_iu before insert or update on public.%I
                    for each row execute function public.registrar_historico()', t);
    execute format('create trigger historico_d after delete on public.%I
                    for each row execute function public.registrar_historico()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Funções de apoio às permissões
-- ---------------------------------------------------------------------
create or replace function public.meu_papel()
returns public.papel_usuario
language sql stable security definer set search_path = public
as $$ select papel from public.perfis where id = auth.uid() and ativo $$;

create or replace function public.eh_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.meu_papel() = 'admin', false) $$;

create or replace function public.meu_posto_id()
returns uuid
language sql stable security definer set search_path = public
as $$ select posto_id from public.perfis where id = auth.uid() and ativo and papel = 'posto' $$;

create or replace function public.meu_motorista_id()
returns uuid
language sql stable security definer set search_path = public
as $$ select motorista_id from public.perfis where id = auth.uid() and ativo and papel = 'motorista' $$;

-- Histórico administrativo do caminhão: administradores, ou usuário com
-- autorização explícita vigente (para aquele caminhão ou para todos).
create or replace function public.pode_ver_historico_caminhao(p_caminhao uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.eh_admin()
      or (public.meu_papel() is not null and exists (
            select 1 from public.autorizacoes_historico a
             where a.usuario_id = auth.uid()
               and a.revogado_em is null
               and (a.caminhao_id is null or a.caminhao_id = p_caminhao)))
$$;

create or replace function public.pode_ver_anexo(p_entidade text, p_entidade_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select case p_entidade
    when 'caminhao' then public.meu_papel() in ('admin', 'motorista')
    when 'caminhao_registro' then public.pode_ver_historico_caminhao(
           (select caminhao_id from public.caminhao_registros where id = p_entidade_id))
    when 'motorista' then public.eh_admin() or public.meu_motorista_id() = p_entidade_id
    when 'posto' then public.eh_admin() or public.meu_posto_id() = p_entidade_id
    when 'base' then public.meu_papel() is not null
    else false
  end
$$;

-- ---------------------------------------------------------------------
-- Novo usuário: cria o perfil sem acesso. O primeiro usuário do sistema
-- vira administrador automaticamente; os demais aguardam liberação.
-- ---------------------------------------------------------------------
create or replace function public.criar_perfil_novo_usuario()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.perfis (id, email, nome, papel)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.perfis where papel = 'admin') then null
         else 'admin'::public.papel_usuario end
  );
  return new;
end;
$$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.criar_perfil_novo_usuario();

-- Impede que o sistema fique sem nenhum administrador ativo
create or replace function public.proteger_ultimo_admin()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.papel = 'admin' and old.ativo
     and (new.papel is distinct from 'admin' or not new.ativo)
     and not exists (select 1 from public.perfis where id <> old.id and papel = 'admin' and ativo) then
    raise exception 'Não é possível remover o último administrador ativo.';
  end if;
  return new;
end;
$$;

create trigger proteger_ultimo_admin
  before update on public.perfis
  for each row execute function public.proteger_ultimo_admin();

-- ---------------------------------------------------------------------
-- Consultas de apoio
-- ---------------------------------------------------------------------
-- Conferência da capacidade: soma dos compartimentos x capacidade total
create view public.caminhoes_resumo
with (security_invoker = true) as
select c.id,
       c.placa,
       c.capacidade_total_l,
       c.marca,
       c.modelo,
       c.ano,
       c.ativo,
       count(k.id)::int as qtd_compartimentos,
       coalesce(sum(k.capacidade_l), 0)::int as soma_compartimentos_l,
       (c.capacidade_total_l - coalesce(sum(k.capacidade_l), 0))::int as diferenca_l,
       case
         when count(k.id) = 0 then 'sem_compartimentos'
         when coalesce(sum(k.capacidade_l), 0) = c.capacidade_total_l then 'conferido'
         else 'divergente'
       end as situacao_capacidade
  from public.caminhoes c
  left join public.compartimentos k on k.caminhao_id = c.id
 group by c.id;

-- Consumo médio (km/L) calculado a partir dos abastecimentos que têm
-- quilometragem e volume informados. Método: km rodados entre o primeiro
-- e o último abastecimento dividido pelos litros abastecidos depois do
-- primeiro. Sem ao menos 2 abastecimentos completos, fica "não informado".
create view public.caminhoes_consumo
with (security_invoker = true) as
with abast as (
  select caminhao_id, quilometragem, volume_l,
         row_number() over (partition by caminhao_id order by quilometragem, data) as ordem
    from public.caminhao_registros
   where tipo = 'abastecimento' and quilometragem is not null and volume_l is not null
)
select caminhao_id,
       count(*)::int as abastecimentos_considerados,
       min(quilometragem) as km_inicial,
       max(quilometragem) as km_final,
       sum(volume_l) filter (where ordem > 1) as litros_considerados,
       case when count(*) >= 2 and sum(volume_l) filter (where ordem > 1) > 0
            then round((max(quilometragem) - min(quilometragem)) / sum(volume_l) filter (where ordem > 1), 2)
       end as km_por_litro
  from abast
 group by caminhao_id;

-- ---------------------------------------------------------------------
-- RLS: regras de acesso por perfil
-- ---------------------------------------------------------------------
alter table public.postos enable row level security;
alter table public.bases enable row level security;
alter table public.motoristas enable row level security;
alter table public.caminhoes enable row level security;
alter table public.compartimentos enable row level security;
alter table public.caminhao_registros enable row level security;
alter table public.perfis enable row level security;
alter table public.autorizacoes_historico enable row level security;
alter table public.anexos enable row level security;
alter table public.historico_alteracoes enable row level security;

-- Postos: admin e motoristas veem todos; o posto vê somente o próprio
create policy postos_leitura on public.postos for select to authenticated
  using (public.meu_papel() in ('admin', 'motorista') or id = public.meu_posto_id());
create policy postos_admin on public.postos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Bases: qualquer usuário liberado vê; somente admin altera
create policy bases_leitura on public.bases for select to authenticated
  using (public.meu_papel() is not null);
create policy bases_admin on public.bases for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Motoristas: admin vê todos; o motorista vê a própria ficha
create policy motoristas_leitura on public.motoristas for select to authenticated
  using (public.eh_admin() or id = public.meu_motorista_id());
create policy motoristas_admin on public.motoristas for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Caminhões e compartimentos: admin e motoristas veem os dados básicos
create policy caminhoes_leitura on public.caminhoes for select to authenticated
  using (public.meu_papel() in ('admin', 'motorista'));
create policy caminhoes_admin on public.caminhoes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy compartimentos_leitura on public.compartimentos for select to authenticated
  using (public.meu_papel() in ('admin', 'motorista'));
create policy compartimentos_admin on public.compartimentos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Histórico administrativo: somente admin ou autorização explícita
create policy registros_leitura on public.caminhao_registros for select to authenticated
  using (public.pode_ver_historico_caminhao(caminhao_id));
create policy registros_admin on public.caminhao_registros for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Perfis: cada um vê o próprio; admin vê e altera todos
create policy perfis_leitura on public.perfis for select to authenticated
  using (id = auth.uid() or public.eh_admin());
create policy perfis_admin on public.perfis for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Autorizações: admin gerencia; o usuário vê as próprias
create policy autorizacoes_leitura on public.autorizacoes_historico for select to authenticated
  using (usuario_id = auth.uid() or public.eh_admin());
create policy autorizacoes_admin on public.autorizacoes_historico for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Anexos: leitura conforme o cadastro a que pertencem; envio só admin
create policy anexos_leitura on public.anexos for select to authenticated
  using (public.eh_admin() or (removido_em is null and public.pode_ver_anexo(entidade, entidade_id)));
create policy anexos_admin_inclusao on public.anexos for insert to authenticated
  with check (public.eh_admin());
create policy anexos_admin_alteracao on public.anexos for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Histórico de alterações: somente leitura, somente admin
create policy historico_leitura on public.historico_alteracoes for select to authenticated
  using (public.eh_admin());

revoke insert, update, delete, truncate on public.historico_alteracoes from anon, authenticated;
revoke delete on public.anexos from anon, authenticated;
revoke insert, delete on public.perfis from anon, authenticated;
revoke all on all tables in schema public from anon;
