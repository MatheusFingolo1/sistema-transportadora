-- =====================================================================
-- Programação de viagens, relatório de descarga do motorista e
-- conciliação das descargas pelos escritórios dos postos.
-- Reaproveita os cadastros existentes (motoristas, caminhões e seus
-- compartimentos, bases, postos e usuários). Nenhum dado existente é
-- alterado ou substituído.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Novos cadastros
-- ---------------------------------------------------------------------

-- Produtos: começam vazios; o administrador cadastra (não inventamos nomes)
create table public.produtos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create unique index produtos_nome_unico on public.produtos (lower(nome));

-- Configurações da empresa (regras usadas na programação)
create table public.configuracoes (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique,
  valor jsonb not null,
  descricao text,
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
insert into public.configuracoes (chave, valor, descricao) values
  ('multiplo_compartimento_l', '1000', 'As capacidades dos compartimentos devem ser múltiplos deste volume (litros).'),
  ('permitir_compartimento_dividido', 'true', 'Um compartimento pode levar o mesmo produto para mais de um posto.')
on conflict (chave) do nothing;

-- Escritório de posto: além do posto principal do perfil, pode cuidar de outros postos
create table public.escritorio_postos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfis (id) on delete cascade,
  posto_id uuid not null references public.postos (id) on delete cascade,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (usuario_id, posto_id)
);

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.status_viagem as enum ('rascunho', 'aprovada', 'cancelada');
create type public.tratamento_diferenca as enum ('baixa', 'destroca', 'devolucao');
create type public.estado_conciliacao as enum ('pendente', 'avancado_baixa', 'concluida');
create type public.destino_saldo as enum ('devolucao_produto', 'baixa');

-- ---------------------------------------------------------------------
-- Programação: viagem -> bases -> entregas (postos) -> itens (produtos)
-- ---------------------------------------------------------------------
create table public.viagens (
  id uuid primary key default gen_random_uuid(),
  data_retirada date,
  motorista_id uuid references public.motoristas (id),
  caminhao_id uuid references public.caminhoes (id),
  ordem integer check (ordem is null or ordem > 0),
  observacoes text,
  status public.status_viagem not null default 'rascunho',
  aprovada_por uuid references public.perfis (id),
  aprovada_em timestamptz,
  mensagem text,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  constraint aprovada_completa check (
    status <> 'aprovada'
    or (data_retirada is not null and motorista_id is not null and caminhao_id is not null and ordem is not null
        and aprovada_por is not null and aprovada_em is not null)
  )
);
create index viagens_data on public.viagens (data_retirada desc);
create index viagens_motorista on public.viagens (motorista_id, data_retirada desc);

create table public.viagem_bases (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null references public.viagens (id) on delete cascade,
  ordem integer not null,
  base_id uuid references public.bases (id),
  horario_previsto time
);
create index viagem_bases_viagem on public.viagem_bases (viagem_id, ordem);

create table public.viagem_entregas (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null references public.viagens (id) on delete cascade,
  viagem_base_id uuid not null references public.viagem_bases (id) on delete cascade,
  ordem integer not null,
  -- posto que aparece na nota e posto que efetivamente recebe (podem ser diferentes)
  posto_nota_id uuid references public.postos (id),
  descarrega_no_posto_nota boolean not null default true,
  posto_destino_id uuid references public.postos (id),
  tratamento public.tratamento_diferenca,
  devolucao_posto_id uuid references public.postos (id),
  devolucao_pedido_original text,
  observacao text
);
create index viagem_entregas_viagem on public.viagem_entregas (viagem_id);

create table public.viagem_itens (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null references public.viagens (id) on delete cascade,
  entrega_id uuid not null references public.viagem_entregas (id) on delete cascade,
  ordem integer not null,
  produto_id uuid references public.produtos (id),
  volume_l integer check (volume_l is null or volume_l > 0),
  -- número do pedido no sistema da base (não é a nota fiscal); guardado como digitado
  numero_pedido text
);
create index viagem_itens_entrega on public.viagem_itens (entrega_id, ordem);

-- Distribuição pelos compartimentos (capacidade copiada no momento da programação)
create table public.viagem_alocacoes (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null references public.viagens (id) on delete cascade,
  item_id uuid not null references public.viagem_itens (id) on delete cascade,
  compartimento_numero integer not null check (compartimento_numero > 0),
  capacidade_l integer not null check (capacidade_l > 0),
  volume_l integer not null check (volume_l > 0)
);
create index viagem_alocacoes_viagem on public.viagem_alocacoes (viagem_id);

-- Cada vez que a programação é salva, aprovada ou alterada, guarda a versão completa
create table public.viagem_versoes (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null references public.viagens (id) on delete cascade,
  versao integer not null,
  acao text not null check (acao in ('criada', 'salva', 'aprovada', 'alterada_apos_aprovacao', 'cancelada')),
  status public.status_viagem not null,
  dados jsonb not null,
  mensagem text,
  motivo text,
  autor_id uuid default auth.uid(),
  autor_email text,
  criado_em timestamptz not null default now(),
  unique (viagem_id, versao)
);

-- ---------------------------------------------------------------------
-- Relatório de descarga do motorista (um por item programado)
-- ---------------------------------------------------------------------
create table public.descargas (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null references public.viagens (id),
  item_id uuid not null unique references public.viagem_itens (id) on delete restrict,
  base_efetiva_id uuid references public.bases (id),
  posto_nota_id uuid not null references public.postos (id),
  produto_id uuid not null references public.produtos (id),
  volume_programado_l integer,
  parcial boolean not null,
  compartimentos text,
  data_hora_descarga timestamptz not null,
  ocorrencias text,
  exige_manifestacao boolean not null default false,
  registrado_por uuid default auth.uid(),
  registrado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create index descargas_viagem on public.descargas (viagem_id);

create table public.descarga_destinos (
  id uuid primary key default gen_random_uuid(),
  descarga_id uuid not null references public.descargas (id) on delete cascade,
  posto_id uuid not null references public.postos (id),
  volume_l integer not null check (volume_l > 0),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (descarga_id, posto_id)
);

-- ---------------------------------------------------------------------
-- Conciliação: uma solicitação por posto envolvido na descarga
-- ---------------------------------------------------------------------
create table public.conciliacoes (
  id uuid primary key default gen_random_uuid(),
  descarga_id uuid not null references public.descargas (id),
  posto_id uuid not null references public.postos (id),
  -- nota: posto indicado na nota; recebedor: posto que recebeu; nota_e_recebedor: os dois
  papel text not null check (papel in ('nota', 'recebedor', 'nota_e_recebedor')),
  data_solicitada date not null,
  estado public.estado_conciliacao not null default 'pendente',
  exige_manifestacao boolean not null default false,
  manifestacao_em timestamptz,
  manifestacao_por uuid,
  manif_posto_descarga_id uuid references public.postos (id),
  manif_volume_recebido_l integer check (manif_volume_recebido_l is null or manif_volume_recebido_l >= 0),
  manif_volume_outro_posto_l integer check (manif_volume_outro_posto_l is null or manif_volume_outro_posto_l >= 0),
  manif_destino_saldo public.destino_saldo,
  manif_justificativa text,
  manif_posto_envolvido_id uuid references public.postos (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (descarga_id, posto_id)
);
create index conciliacoes_posto on public.conciliacoes (posto_id, estado, data_solicitada);

-- Linha do tempo da conciliação (comentários e mudanças de estado). Imutável.
create table public.conciliacao_eventos (
  id uuid primary key default gen_random_uuid(),
  conciliacao_id uuid not null references public.conciliacoes (id) on delete cascade,
  tipo text not null check (tipo in ('criacao', 'comentario', 'estado', 'manifestacao')),
  estado_anterior public.estado_conciliacao,
  estado_novo public.estado_conciliacao,
  comentario text,
  dados jsonb,
  autor_id uuid default auth.uid(),
  autor_email text,
  criado_em timestamptz not null default now()
);
create index conciliacao_eventos_conc on public.conciliacao_eventos (conciliacao_id, criado_em);

-- Não deixa concluir sem a manifestação obrigatória do escritório do posto da nota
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
  return new;
end;
$$;
create trigger validar_conciliacao before update on public.conciliacoes
  for each row execute function public.validar_conciliacao();

-- Autor (e-mail) gravado automaticamente nas tabelas de registro imutável
create or replace function public.preencher_autor_email()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  select email into new.autor_email from public.perfis where id = auth.uid();
  new.autor_id := auth.uid();
  return new;
end;
$$;
create trigger preencher_autor before insert on public.viagem_versoes
  for each row execute function public.preencher_autor_email();
create trigger preencher_autor before insert on public.conciliacao_eventos
  for each row execute function public.preencher_autor_email();

-- Histórico automático (o mesmo usado nos demais cadastros)
do $$
declare
  t text;
begin
  foreach t in array array['produtos', 'configuracoes', 'escritorio_postos', 'viagens',
                           'descargas', 'descarga_destinos', 'conciliacoes']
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
create or replace function public.meus_postos()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select posto_id from public.perfis
   where id = auth.uid() and ativo and papel = 'posto' and posto_id is not null
  union
  select ep.posto_id from public.escritorio_postos ep
    join public.perfis p on p.id = ep.usuario_id
   where ep.usuario_id = auth.uid() and p.ativo and p.papel = 'posto'
$$;

create or replace function public.responsavel_posto(p_posto uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select p_posto in (select public.meus_postos()) $$;

create or replace function public.viagem_do_motorista(p_viagem uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.viagens
                  where id = p_viagem and status = 'aprovada'
                    and motorista_id = public.meu_motorista_id())
$$;

create or replace function public.entrega_do_escritorio(p_entrega uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.viagem_entregas e join public.viagens v on v.id = e.viagem_id
                  where e.id = p_entrega and v.status = 'aprovada'
                    and (public.responsavel_posto(e.posto_nota_id)
                         or public.responsavel_posto(e.posto_destino_id)
                         or public.responsavel_posto(e.devolucao_posto_id)))
$$;

create or replace function public.viagem_do_escritorio(p_viagem uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.viagem_entregas e
                  where e.viagem_id = p_viagem and public.entrega_do_escritorio(e.id))
      or exists (select 1 from public.conciliacoes c join public.descargas d on d.id = c.descarga_id
                  where d.viagem_id = p_viagem and public.responsavel_posto(c.posto_id))
$$;

create or replace function public.descarga_visivel(p_descarga uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.eh_admin()
      or exists (select 1 from public.descargas d where d.id = p_descarga and public.viagem_do_motorista(d.viagem_id))
      or exists (select 1 from public.conciliacoes c where c.descarga_id = p_descarga and public.responsavel_posto(c.posto_id))
$$;

-- Anexos: agora também da descarga (foto da nota fiscal)
alter table public.anexos drop constraint if exists anexos_entidade_check;
alter table public.anexos add constraint anexos_entidade_check
  check (entidade in ('caminhao', 'caminhao_registro', 'motorista', 'posto', 'base', 'descarga'));

create or replace function public.pode_ver_anexo(p_entidade text, p_entidade_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select case p_entidade
    when 'caminhao' then public.meu_papel() in ('admin', 'motorista')
    when 'caminhao_registro' then public.pode_ver_historico_caminhao(
           (select caminhao_id from public.caminhao_registros where id = p_entidade_id))
    when 'motorista' then public.eh_admin() or public.meu_motorista_id() = p_entidade_id
    when 'posto' then public.eh_admin() or public.responsavel_posto(p_entidade_id)
    when 'base' then public.meu_papel() is not null
    when 'descarga' then public.descarga_visivel(p_entidade_id)
    else false
  end
$$;

-- ---------------------------------------------------------------------
-- Salvar / aprovar a programação (tudo de uma vez, numa transação)
-- ---------------------------------------------------------------------
create or replace function public.salvar_viagem(
  p_viagem uuid,
  p_dados jsonb,
  p_status public.status_viagem,
  p_motivo text,
  p_mensagem text
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := p_viagem;
  v_status_antigo public.status_viagem;
  v_base jsonb;
  v_ent jsonb;
  v_item jsonb;
  v_aloc jsonb;
  v_base_id uuid;
  v_ent_id uuid;
  v_item_id uuid;
  v_mapa jsonb := '{}'::jsonb;
  i integer := 0;
  j integer;
  k integer;
  v_versao integer;
  v_acao text;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if not public.eh_admin() then
    raise exception 'Somente o administrador pode programar viagens.';
  end if;
  if p_status = 'cancelada' then
    raise exception 'Use a opção de cancelar viagem.';
  end if;

  if v_id is not null then
    select status into v_status_antigo from public.viagens where id = v_id for update;
    if not found then raise exception 'Viagem não encontrada.'; end if;
    if v_status_antigo = 'cancelada' then raise exception 'Viagem cancelada não pode ser alterada.'; end if;
    if v_status_antigo = 'aprovada' then
      if v_motivo is null then
        raise exception 'Informe o motivo da alteração de uma viagem já aprovada.';
      end if;
      if p_status <> 'aprovada' then
        raise exception 'Uma viagem aprovada só pode ser alterada se continuar válida para aprovação.';
      end if;
      if exists (select 1 from public.descargas where viagem_id = v_id) then
        raise exception 'Esta viagem já tem relatório de descarga. A programação não pode mais ser alterada; registre as mudanças na conciliação.';
      end if;
    end if;
  end if;

  if v_id is null then
    insert into public.viagens (data_retirada, motorista_id, caminhao_id, ordem, observacoes, status,
                                aprovada_por, aprovada_em, mensagem, motivo_alteracao)
    values (nullif(p_dados ->> 'data_retirada', '')::date,
            nullif(p_dados ->> 'motorista_id', '')::uuid,
            nullif(p_dados ->> 'caminhao_id', '')::uuid,
            nullif(p_dados ->> 'ordem', '')::integer,
            nullif(trim(p_dados ->> 'observacoes'), ''),
            p_status,
            case when p_status = 'aprovada' then auth.uid() end,
            case when p_status = 'aprovada' then now() end,
            case when p_status = 'aprovada' then p_mensagem end,
            coalesce(v_motivo, 'Nova programação'))
    returning id into v_id;
  else
    update public.viagens
       set data_retirada = nullif(p_dados ->> 'data_retirada', '')::date,
           motorista_id = nullif(p_dados ->> 'motorista_id', '')::uuid,
           caminhao_id = nullif(p_dados ->> 'caminhao_id', '')::uuid,
           ordem = nullif(p_dados ->> 'ordem', '')::integer,
           observacoes = nullif(trim(p_dados ->> 'observacoes'), ''),
           status = p_status,
           aprovada_por = case when p_status = 'aprovada' then auth.uid() end,
           aprovada_em = case when p_status = 'aprovada' then now() end,
           mensagem = case when p_status = 'aprovada' then p_mensagem end,
           motivo_alteracao = coalesce(v_motivo, case when p_status = 'aprovada' then 'Programação aprovada' else 'Programação salva' end)
     where id = v_id;
  end if;

  -- Recria a estrutura da programação (a versão anterior fica em viagem_versoes)
  delete from public.viagem_alocacoes where viagem_id = v_id;
  delete from public.viagem_bases where viagem_id = v_id;

  for v_base in select * from jsonb_array_elements(coalesce(p_dados -> 'bases', '[]'::jsonb)) loop
    i := i + 1;
    insert into public.viagem_bases (viagem_id, ordem, base_id, horario_previsto)
    values (v_id, i, nullif(v_base ->> 'base_id', '')::uuid, nullif(v_base ->> 'horario_previsto', '')::time)
    returning id into v_base_id;

    j := 0;
    for v_ent in select * from jsonb_array_elements(coalesce(v_base -> 'entregas', '[]'::jsonb)) loop
      j := j + 1;
      insert into public.viagem_entregas (viagem_id, viagem_base_id, ordem, posto_nota_id, descarrega_no_posto_nota,
                                          posto_destino_id, tratamento, devolucao_posto_id, devolucao_pedido_original, observacao)
      values (v_id, v_base_id, j,
              nullif(v_ent ->> 'posto_nota_id', '')::uuid,
              coalesce((v_ent ->> 'descarrega_no_posto_nota')::boolean, true),
              case when coalesce((v_ent ->> 'descarrega_no_posto_nota')::boolean, true)
                   then nullif(v_ent ->> 'posto_nota_id', '')::uuid
                   else nullif(v_ent ->> 'posto_destino_id', '')::uuid end,
              case when coalesce((v_ent ->> 'descarrega_no_posto_nota')::boolean, true) then null
                   else nullif(v_ent ->> 'tratamento', '')::public.tratamento_diferenca end,
              case when v_ent ->> 'tratamento' = 'devolucao' and not coalesce((v_ent ->> 'descarrega_no_posto_nota')::boolean, true)
                   then nullif(v_ent ->> 'devolucao_posto_id', '')::uuid end,
              case when v_ent ->> 'tratamento' = 'devolucao' and not coalesce((v_ent ->> 'descarrega_no_posto_nota')::boolean, true)
                   then nullif(trim(v_ent ->> 'devolucao_pedido_original'), '') end,
              nullif(trim(v_ent ->> 'observacao'), ''))
      returning id into v_ent_id;

      k := 0;
      for v_item in select * from jsonb_array_elements(coalesce(v_ent -> 'itens', '[]'::jsonb)) loop
        k := k + 1;
        insert into public.viagem_itens (viagem_id, entrega_id, ordem, produto_id, volume_l, numero_pedido)
        values (v_id, v_ent_id, k,
                nullif(v_item ->> 'produto_id', '')::uuid,
                nullif(v_item ->> 'volume_l', '')::integer,
                nullif(trim(v_item ->> 'numero_pedido'), ''))
        returning id into v_item_id;
        if coalesce(v_item ->> 'chave', '') <> '' then
          v_mapa := v_mapa || jsonb_build_object(v_item ->> 'chave', v_item_id);
        end if;
      end loop;
    end loop;
  end loop;

  for v_aloc in select * from jsonb_array_elements(coalesce(p_dados -> 'alocacoes', '[]'::jsonb)) loop
    if v_mapa ? (v_aloc ->> 'item_chave') and coalesce(nullif(v_aloc ->> 'volume_l', '')::integer, 0) > 0 then
      insert into public.viagem_alocacoes (viagem_id, item_id, compartimento_numero, capacidade_l, volume_l)
      values (v_id, (v_mapa ->> (v_aloc ->> 'item_chave'))::uuid,
              (v_aloc ->> 'compartimento_numero')::integer,
              (v_aloc ->> 'capacidade_l')::integer,
              (v_aloc ->> 'volume_l')::integer);
    end if;
  end loop;

  v_acao := case
    when p_viagem is null and p_status = 'aprovada' then 'aprovada'
    when p_viagem is null then 'criada'
    when v_status_antigo = 'aprovada' then 'alterada_apos_aprovacao'
    when p_status = 'aprovada' then 'aprovada'
    else 'salva' end;
  select coalesce(max(versao), 0) + 1 into v_versao from public.viagem_versoes where viagem_id = v_id;
  insert into public.viagem_versoes (viagem_id, versao, acao, status, dados, mensagem, motivo)
  values (v_id, v_versao, v_acao, p_status, p_dados, p_mensagem, v_motivo);

  return v_id;
end;
$$;

create or replace function public.cancelar_viagem(p_viagem uuid, p_motivo text)
returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_versao integer;
begin
  if not public.eh_admin() then raise exception 'Somente o administrador pode cancelar viagens.'; end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Informe o motivo do cancelamento.'; end if;
  if exists (select 1 from public.descargas where viagem_id = p_viagem) then
    raise exception 'Esta viagem já tem relatório de descarga e não pode ser cancelada.';
  end if;
  update public.viagens set status = 'cancelada', motivo_alteracao = p_motivo where id = p_viagem;
  select coalesce(max(versao), 0) + 1 into v_versao from public.viagem_versoes where viagem_id = p_viagem;
  insert into public.viagem_versoes (viagem_id, versao, acao, status, dados, motivo)
  values (p_viagem, v_versao, 'cancelada', 'cancelada', '{}'::jsonb, p_motivo);
end;
$$;

-- ---------------------------------------------------------------------
-- Relatório de descarga do motorista: grava a descarga, os postos que
-- receberam e cria as solicitações de conciliação (dia seguinte).
-- ---------------------------------------------------------------------
create or replace function public.registrar_descarga(p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.viagem_itens;
  v_ent public.viagem_entregas;
  v_viagem public.viagens;
  v_id uuid;
  v_posto_nota uuid := nullif(p_dados ->> 'posto_nota_id', '')::uuid;
  v_parcial boolean := coalesce((p_dados ->> 'parcial')::boolean, false);
  v_data timestamptz := nullif(p_dados ->> 'data_hora_descarga', '')::timestamptz;
  v_dest jsonb;
  v_total integer := 0;
  v_outro boolean := false;
  v_exige boolean;
  v_posto uuid;
  v_conc uuid;
  v_dia date;
begin
  select * into v_item from public.viagem_itens where id = nullif(p_dados ->> 'item_id', '')::uuid;
  if not found then raise exception 'Item da programação não encontrado.'; end if;
  select * into v_viagem from public.viagens where id = v_item.viagem_id;
  if v_viagem.status <> 'aprovada' or v_viagem.motorista_id is distinct from public.meu_motorista_id() then
    raise exception 'Esta viagem não está atribuída a você ou ainda não foi aprovada.';
  end if;
  if exists (select 1 from public.descargas where item_id = v_item.id) then
    raise exception 'O relatório deste produto já foi enviado.';
  end if;
  select * into v_ent from public.viagem_entregas where id = v_item.entrega_id;

  if v_posto_nota is null then raise exception 'Informe o posto indicado na nota.'; end if;
  if v_data is null then raise exception 'Informe a data e o horário da descarga.'; end if;
  if v_data > now() + interval '15 minutes' then raise exception 'A data e o horário da descarga não podem estar no futuro.'; end if;
  if jsonb_array_length(coalesce(p_dados -> 'destinos', '[]'::jsonb)) = 0 then
    raise exception 'Informe em qual posto descarregou e quantos litros.';
  end if;

  for v_dest in select * from jsonb_array_elements(p_dados -> 'destinos') loop
    if nullif(v_dest ->> 'posto_id', '') is null or coalesce(nullif(v_dest ->> 'volume_l', '')::integer, 0) <= 0 then
      raise exception 'Cada posto que recebeu produto precisa do volume em litros.';
    end if;
    v_total := v_total + (v_dest ->> 'volume_l')::integer;
    if (v_dest ->> 'posto_id')::uuid <> v_posto_nota then v_outro := true; end if;
  end loop;

  v_exige := v_parcial or v_outro;

  insert into public.descargas (viagem_id, item_id, base_efetiva_id, posto_nota_id, produto_id, volume_programado_l,
                                parcial, compartimentos, data_hora_descarga, ocorrencias, exige_manifestacao, motivo_alteracao)
  values (v_viagem.id, v_item.id, nullif(p_dados ->> 'base_efetiva_id', '')::uuid, v_posto_nota,
          coalesce(nullif(p_dados ->> 'produto_id', '')::uuid, v_item.produto_id), v_item.volume_l,
          v_parcial, nullif(trim(p_dados ->> 'compartimentos'), ''), v_data,
          nullif(trim(p_dados ->> 'ocorrencias'), ''), v_exige, 'Relatório do motorista')
  returning id into v_id;

  for v_dest in select * from jsonb_array_elements(p_dados -> 'destinos') loop
    insert into public.descarga_destinos (descarga_id, posto_id, volume_l, motivo_alteracao)
    values (v_id, (v_dest ->> 'posto_id')::uuid, (v_dest ->> 'volume_l')::integer, 'Relatório do motorista');
  end loop;

  -- Solicitação de conciliação para o dia seguinte à descarga (horário de Brasília)
  v_dia := (v_data at time zone 'America/Sao_Paulo')::date + 1;
  for v_posto in
    select v_posto_nota union select (d ->> 'posto_id')::uuid from jsonb_array_elements(p_dados -> 'destinos') d
  loop
    insert into public.conciliacoes (descarga_id, posto_id, papel, data_solicitada, exige_manifestacao, motivo_alteracao)
    values (v_id, v_posto,
            case when v_posto = v_posto_nota and exists (select 1 from jsonb_array_elements(p_dados -> 'destinos') d where (d ->> 'posto_id')::uuid = v_posto) then 'nota_e_recebedor'
                 when v_posto = v_posto_nota then 'nota'
                 else 'recebedor' end,
            v_dia,
            v_exige and v_posto = v_posto_nota,
            'Solicitação criada pelo relatório do motorista')
    returning id into v_conc;
    insert into public.conciliacao_eventos (conciliacao_id, tipo, estado_novo, comentario)
    values (v_conc, 'criacao', 'pendente',
            case when v_exige and v_posto = v_posto_nota
                 then 'Descarga parcial ou em outro posto: manifestação do escritório do posto da nota é obrigatória.'
                 else 'Solicitação de conciliação criada após o relatório do motorista.' end);
  end loop;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.produtos enable row level security;
alter table public.configuracoes enable row level security;
alter table public.escritorio_postos enable row level security;
alter table public.viagens enable row level security;
alter table public.viagem_bases enable row level security;
alter table public.viagem_entregas enable row level security;
alter table public.viagem_itens enable row level security;
alter table public.viagem_alocacoes enable row level security;
alter table public.viagem_versoes enable row level security;
alter table public.descargas enable row level security;
alter table public.descarga_destinos enable row level security;
alter table public.conciliacoes enable row level security;
alter table public.conciliacao_eventos enable row level security;

-- Postos: o escritório vê todos os postos sob sua responsabilidade
drop policy if exists postos_leitura on public.postos;
create policy postos_leitura on public.postos for select to authenticated
  using (public.meu_papel() in ('admin', 'motorista') or public.responsavel_posto(id));

create policy produtos_leitura on public.produtos for select to authenticated
  using (public.meu_papel() is not null);
create policy produtos_admin on public.produtos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy configuracoes_leitura on public.configuracoes for select to authenticated
  using (public.meu_papel() is not null);
create policy configuracoes_admin on public.configuracoes for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy escritorio_postos_leitura on public.escritorio_postos for select to authenticated
  using (usuario_id = auth.uid() or public.eh_admin());
create policy escritorio_postos_admin on public.escritorio_postos for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- Viagens: admin tudo; motorista só as próprias aprovadas; escritório só as que envolvem seus postos
create policy viagens_leitura on public.viagens for select to authenticated
  using (public.eh_admin() or public.viagem_do_motorista(id) or public.viagem_do_escritorio(id));
create policy viagens_admin on public.viagens for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy viagem_bases_leitura on public.viagem_bases for select to authenticated
  using (public.eh_admin() or public.viagem_do_motorista(viagem_id)
         or exists (select 1 from public.viagem_entregas e where e.viagem_base_id = viagem_bases.id and public.entrega_do_escritorio(e.id)));
create policy viagem_bases_admin on public.viagem_bases for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy viagem_entregas_leitura on public.viagem_entregas for select to authenticated
  using (public.eh_admin() or public.viagem_do_motorista(viagem_id) or public.entrega_do_escritorio(id));
create policy viagem_entregas_admin on public.viagem_entregas for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy viagem_itens_leitura on public.viagem_itens for select to authenticated
  using (public.eh_admin() or public.viagem_do_motorista(viagem_id) or public.entrega_do_escritorio(entrega_id));
create policy viagem_itens_admin on public.viagem_itens for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy viagem_alocacoes_leitura on public.viagem_alocacoes for select to authenticated
  using (public.eh_admin() or public.viagem_do_motorista(viagem_id));
create policy viagem_alocacoes_admin on public.viagem_alocacoes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy viagem_versoes_leitura on public.viagem_versoes for select to authenticated
  using (public.eh_admin());
create policy viagem_versoes_admin on public.viagem_versoes for insert to authenticated
  with check (public.eh_admin());

-- Descargas: gravadas somente pela função registrar_descarga
create policy descargas_leitura on public.descargas for select to authenticated
  using (public.descarga_visivel(id));
create policy descarga_destinos_leitura on public.descarga_destinos for select to authenticated
  using (public.descarga_visivel(descarga_id));

-- Conciliações: escritório dos postos envolvidos (e admin); motorista acompanha as próprias
create policy conciliacoes_leitura on public.conciliacoes for select to authenticated
  using (public.eh_admin() or public.responsavel_posto(posto_id)
         or exists (select 1 from public.descargas d where d.id = descarga_id and public.viagem_do_motorista(d.viagem_id)));
create policy conciliacoes_alteracao on public.conciliacoes for update to authenticated
  using (public.eh_admin() or public.responsavel_posto(posto_id))
  with check (public.eh_admin() or public.responsavel_posto(posto_id));

create policy conciliacao_eventos_leitura on public.conciliacao_eventos for select to authenticated
  using (exists (select 1 from public.conciliacoes c where c.id = conciliacao_id));
create policy conciliacao_eventos_inclusao on public.conciliacao_eventos for insert to authenticated
  with check (exists (select 1 from public.conciliacoes c
                       where c.id = conciliacao_id and (public.eh_admin() or public.responsavel_posto(c.posto_id))));

-- Anexos da descarga: o motorista da viagem pode enviar a foto da nota
drop policy if exists anexos_admin_inclusao on public.anexos;
create policy anexos_admin_inclusao on public.anexos for insert to authenticated
  with check (
    public.eh_admin()
    or (entidade = 'descarga' and exists (
          select 1 from public.descargas d where d.id = entidade_id and public.viagem_do_motorista(d.viagem_id)))
  );

create policy "anexos: motorista envia foto da descarga" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'anexos'
    and (storage.foldername(name))[1] = 'descarga'
    and exists (
      select 1 from public.descargas d
       where d.id::text = (storage.foldername(name))[2]
         and public.viagem_do_motorista(d.viagem_id))
  );

-- ---------------------------------------------------------------------
-- Permissões da API (o banco novo não libera tabelas automaticamente)
-- ---------------------------------------------------------------------
grant select, insert, update, delete on
  public.produtos, public.configuracoes, public.escritorio_postos,
  public.viagens, public.viagem_bases, public.viagem_entregas, public.viagem_itens,
  public.viagem_alocacoes, public.viagem_versoes, public.descargas, public.descarga_destinos,
  public.conciliacoes, public.conciliacao_eventos
  to authenticated;
grant all on
  public.produtos, public.configuracoes, public.escritorio_postos,
  public.viagens, public.viagem_bases, public.viagem_entregas, public.viagem_itens,
  public.viagem_alocacoes, public.viagem_versoes, public.descargas, public.descarga_destinos,
  public.conciliacoes, public.conciliacao_eventos
  to service_role;

-- Registros que não podem ser apagados nem reescritos
revoke update, delete, truncate on public.viagem_versoes from authenticated;
revoke insert, update, delete, truncate on public.descargas, public.descarga_destinos from authenticated;
revoke update, delete, truncate on public.conciliacao_eventos from authenticated;
revoke insert, delete, truncate on public.conciliacoes from authenticated;
revoke insert, delete on public.configuracoes from authenticated;
-- No escritório, só o estado e a manifestação podem mudar na conciliação
revoke update on public.conciliacoes from authenticated;
grant update (estado, manifestacao_em, manifestacao_por, manif_posto_descarga_id, manif_volume_recebido_l,
              manif_volume_outro_posto_l, manif_destino_saldo, manif_justificativa, manif_posto_envolvido_id,
              motivo_alteracao, atualizado_em)
  on public.conciliacoes to authenticated;

revoke all on all tables in schema public from anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.registrar_descarga(jsonb) from anon;
revoke execute on function public.salvar_viagem(uuid, jsonb, public.status_viagem, text, text) from anon;
revoke execute on function public.cancelar_viagem(uuid, text) from anon;
