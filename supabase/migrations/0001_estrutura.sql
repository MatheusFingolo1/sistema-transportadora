-- =====================================================================
-- Sistema da transportadora - estrutura básica (etapa 1)
-- Cadastros de Informações, perfis de acesso, anexos e histórico.
-- NÃO contém cálculo de frete nem conciliação (regras ainda não confirmadas).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.papel_usuario as enum ('admin', 'motorista', 'posto');

create type public.tipo_registro_caminhao as enum (
  'manutencao_preventiva',
  'manutencao_corretiva',
  'troca_pneus',
  'rota',
  'abastecimento',
  'observacao'
);

-- ---------------------------------------------------------------------
-- Cadastros
-- Todos os cadastros têm "motivo_alteracao": o formulário pode preencher,
-- o histórico guarda o motivo e o campo é limpo em seguida.
-- ---------------------------------------------------------------------
create table public.postos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  razao_social text,
  cnpj text,
  endereco text,
  cidade text,
  telefone text,
  contato text,
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create unique index postos_nome_unico on public.postos (lower(nome));

create table public.bases (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  distribuidora text,
  endereco text,
  cidade text,
  telefone text,
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create unique index bases_nome_unico on public.bases (lower(nome));

-- Motoristas: por enquanto somente o nome e o número de acesso
-- (5 primeiros dígitos do CPF, usados apenas para identificar o motorista
-- no login; quem protege o acesso é a senha). Outros dados pessoais só
-- serão acrescentados depois de confirmados pelo responsável.
create table public.motoristas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  numero_acesso text unique check (numero_acesso is null or numero_acesso ~ '^[0-9]{5}$'),
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create unique index motoristas_nome_unico on public.motoristas (lower(nome));

create table public.caminhoes (
  id uuid primary key default gen_random_uuid(),
  placa text not null,
  capacidade_total_l integer not null check (capacidade_total_l > 0),
  marca text,
  modelo text,
  ano integer check (ano is null or ano between 1950 and 2100),
  observacoes text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  -- Aceita placa antiga (ABC1234) e Mercosul (ABC1D23)
  constraint placa_formato check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$')
);
create unique index caminhoes_placa_unica on public.caminhoes (placa);

create table public.compartimentos (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid not null references public.caminhoes (id) on delete cascade,
  numero integer not null check (numero > 0),
  capacidade_l integer not null check (capacidade_l > 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  unique (caminhao_id, numero)
);

-- Histórico administrativo do caminhão (manutenções, pneus, rotas,
-- abastecimentos). Acesso: administradores ou autorização explícita.
create table public.caminhao_registros (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid not null references public.caminhoes (id) on delete cascade,
  tipo public.tipo_registro_caminhao not null,
  data date not null,
  quilometragem integer check (quilometragem is null or quilometragem >= 0),
  descricao text,
  volume_l numeric(12, 2) check (volume_l is null or volume_l > 0),
  valor numeric(12, 2) check (valor is null or valor >= 0),
  origem text,
  destino text,
  observacoes text,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create index caminhao_registros_caminhao_data on public.caminhao_registros (caminhao_id, data desc);

-- ---------------------------------------------------------------------
-- Usuários e perfis
-- ---------------------------------------------------------------------
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  nome text,
  -- null = usuário sem acesso liberado (aguardando o administrador)
  papel public.papel_usuario,
  motorista_id uuid references public.motoristas (id) on delete set null,
  posto_id uuid references public.postos (id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text,
  constraint posto_exige_vinculo check (papel is distinct from 'posto' or posto_id is not null)
);

-- Autorização explícita para não administradores verem o histórico
-- administrativo de um caminhão (caminhao_id nulo = todos os caminhões).
create table public.autorizacoes_historico (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfis (id) on delete cascade,
  caminhao_id uuid references public.caminhoes (id) on delete cascade,
  motivo text,
  concedido_por uuid default auth.uid(),
  concedido_em timestamptz not null default now(),
  revogado_em timestamptz,
  revogado_por uuid,
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);

-- ---------------------------------------------------------------------
-- Anexos (arquivos ficam no Storage, bucket "anexos")
-- ---------------------------------------------------------------------
create table public.anexos (
  id uuid primary key default gen_random_uuid(),
  entidade text not null check (entidade in ('caminhao', 'caminhao_registro', 'motorista', 'posto', 'base')),
  entidade_id uuid not null,
  categoria text not null,
  descricao text,
  nome_arquivo text not null,
  caminho_storage text not null unique,
  tipo_mime text,
  tamanho_bytes bigint,
  enviado_por uuid default auth.uid(),
  enviado_em timestamptz not null default now(),
  -- anexos não são apagados: ficam marcados como removidos
  removido_em timestamptz,
  removido_por uuid,
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);
create index anexos_entidade on public.anexos (entidade, entidade_id);

-- ---------------------------------------------------------------------
-- Histórico de alterações (imutável)
-- ---------------------------------------------------------------------
create table public.historico_alteracoes (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id uuid,
  acao text not null check (acao in ('criado', 'alterado', 'excluido', 'consultado')),
  autor_id uuid,
  autor_email text,
  data timestamptz not null default now(),
  motivo text,
  valores_anteriores jsonb,
  valores_novos jsonb
);
create index historico_registro on public.historico_alteracoes (tabela, registro_id, data desc);
