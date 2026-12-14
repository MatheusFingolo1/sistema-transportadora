-- =====================================================================
-- Armazenamento dos anexos (Supabase Storage, bucket privado "anexos")
-- O arquivo só pode ser lido por quem pode ver o anexo correspondente.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('anexos', 'anexos', false, 20971520)  -- limite de 20 MB por arquivo
on conflict (id) do nothing;

create policy "anexos: leitura conforme permissao" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'anexos'
    and exists (select 1 from public.anexos a where a.caminho_storage = storage.objects.name)
  );

create policy "anexos: envio somente admin" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'anexos' and public.eh_admin());
