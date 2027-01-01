-- Bot de WhatsApp dos motoristas: celular do motorista, conversas com o bot
-- e registro da descarga feito pelo bot em nome do motorista.

-- ---------------------------------------------------------------------
-- Celular do motorista (somente números, com DDI e DDD: 5521999998888)
-- ---------------------------------------------------------------------
alter table public.motoristas add column if not exists telefone text
  check (telefone is null or telefone ~ '^[0-9]{12,13}$');
create unique index if not exists motoristas_telefone_unico on public.motoristas (telefone) where telefone is not null;

-- Por onde a descarga foi registrada
alter table public.descargas add column if not exists registrado_via text not null default 'site'
  check (registrado_via in ('site', 'whatsapp'));

-- ---------------------------------------------------------------------
-- Conversas e mensagens do bot
-- ---------------------------------------------------------------------
create table public.bot_conversas (
  id uuid primary key default gen_random_uuid(),
  telefone text not null,
  canal text not null default 'whatsapp' check (canal in ('whatsapp', 'simulador')),
  motorista_id uuid references public.motoristas (id),
  -- bot: o bot responde; central: aguardando ou em atendimento pela central
  estado text not null default 'bot' check (estado in ('bot', 'central')),
  aguardando_central_desde timestamptz,
  -- confirmação proposta pelo bot e ainda não respondida pelo motorista
  pendente jsonb,
  ultima_msg_motorista_em timestamptz,
  ultima_msg_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  unique (telefone, canal)
);

create table public.bot_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.bot_conversas (id) on delete cascade,
  direcao text not null check (direcao in ('entrada', 'saida')),
  autor text not null check (autor in ('motorista', 'bot', 'central', 'sistema')),
  texto text not null,
  botoes jsonb,
  wa_message_id text unique,
  autor_id uuid,
  criado_em timestamptz not null default now()
);
create index bot_mensagens_conversa on public.bot_mensagens (conversa_id, criado_em);

alter table public.bot_conversas enable row level security;
alter table public.bot_mensagens enable row level security;
create policy bot_conversas_admin on public.bot_conversas for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
create policy bot_mensagens_admin on public.bot_mensagens for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update on public.bot_conversas, public.bot_mensagens to authenticated;
revoke all on public.bot_conversas, public.bot_mensagens from anon;

-- ---------------------------------------------------------------------
-- Registro da descarga em nome de um motorista (usado pelo bot, com a
-- chave do servidor). O site continua chamando registrar_descarga.
-- ---------------------------------------------------------------------
create or replace function public.registrar_descarga_como(p_motorista uuid, p_dados jsonb)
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
  v_via text := case when p_dados ->> 'origem' = 'whatsapp' then 'whatsapp' else 'site' end;
begin
  select * into v_item from public.viagem_itens where id = nullif(p_dados ->> 'item_id', '')::uuid;
  if not found then raise exception 'Item da programação não encontrado.'; end if;
  select * into v_viagem from public.viagens where id = v_item.viagem_id;
  if v_viagem.status <> 'aprovada' or p_motorista is null or v_viagem.motorista_id is distinct from p_motorista then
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
                                parcial, compartimentos, data_hora_descarga, ocorrencias, exige_manifestacao, registrado_via, motivo_alteracao)
  values (v_viagem.id, v_item.id, nullif(p_dados ->> 'base_efetiva_id', '')::uuid, v_posto_nota,
          coalesce(nullif(p_dados ->> 'produto_id', '')::uuid, v_item.produto_id), v_item.volume_l,
          v_parcial, nullif(trim(p_dados ->> 'compartimentos'), ''), v_data,
          nullif(trim(p_dados ->> 'ocorrencias'), ''), v_exige, v_via,
          case when v_via = 'whatsapp' then 'Relatório do motorista (WhatsApp)' else 'Relatório do motorista' end)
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

create or replace function public.registrar_descarga(p_dados jsonb)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.registrar_descarga_como(public.meu_motorista_id(), p_dados - 'origem');
$$;

revoke execute on function public.registrar_descarga_como(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.registrar_descarga_como(uuid, jsonb) to service_role;
