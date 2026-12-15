-- =====================================================================
-- Projetos novos do Supabase não liberam mais as tabelas automaticamente
-- para a API. Aqui liberamos explicitamente para usuários logados
-- (authenticated) e para o servidor (service_role). Quem não está logado
-- (anon) continua sem acesso. As regras de RLS continuam valendo.
-- =====================================================================
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Mantém as restrições definidas antes
revoke insert, update, delete, truncate on public.historico_alteracoes from authenticated;
revoke delete on public.anexos from authenticated;
revoke insert, delete on public.perfis from authenticated;

-- Tabelas e funções criadas no futuro seguem a mesma regra
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
