-- Storage needs a SELECT policy to delete objects: without it, removing a rejected or replaced portfolio image
-- silently did nothing. Only people who manage the workspace catalog can list their own folder
-- (the images themselves stay publicly readable through the public bucket URL).
do $$ begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects')
     and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'portfolio_manage_read') then
    execute $p$create policy portfolio_manage_read on storage.objects for select to authenticated
      using (bucket_id = 'portfolio' and public.has_org_permission(((storage.foldername(name))[1])::uuid, 'catalog.manage'))$p$;
  end if;
end $$;
