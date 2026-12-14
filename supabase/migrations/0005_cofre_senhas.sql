-- =====================================================================
-- Cofre de senhas: o administrador geral define as senhas dos usuários
-- e pode consultá-las (decisão do responsável, como reserva para
-- recuperação de acesso). As senhas ficam criptografadas pelo sistema
-- com uma chave que NÃO fica no banco (variável SENHAS_CHAVE), e cada
-- consulta fica registrada no histórico.
-- =====================================================================
create table public.senhas_cofre (
  -- id = id do usuário (perfil)
  id uuid primary key references public.perfis (id) on delete cascade,
  senha_cifrada text not null,
  definida_por uuid default auth.uid(),
  definida_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  motivo_alteracao text
);

create trigger historico_iu before insert or update on public.senhas_cofre
  for each row execute function public.registrar_historico();
create trigger historico_d after delete on public.senhas_cofre
  for each row execute function public.registrar_historico();

alter table public.senhas_cofre enable row level security;
create policy cofre_admin on public.senhas_cofre for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
revoke all on public.senhas_cofre from anon;

-- Registra no histórico que um administrador consultou a senha de alguém
create or replace function public.registrar_consulta_senha(p_usuario uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.eh_admin() then
    raise exception 'Somente administradores podem consultar senhas.';
  end if;
  insert into public.historico_alteracoes (tabela, registro_id, acao, autor_id, autor_email, motivo)
  values ('senhas_cofre', p_usuario, 'consultado', auth.uid(),
          (select email from public.perfis where id = auth.uid()), 'Consulta de senha pelo administrador');
end;
$$;
