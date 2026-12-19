-- =====================================================================
-- RBD Farms Resort - 0007 Realtime for in-app admin notifications.
-- Supabase Realtime applies RLS, so each staff member only receives
-- notifications their role may see. Skipped where Realtime isn't present.
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications') then
      execute 'alter publication supabase_realtime add table public.notifications';
    end if;
  end if;
end $$;
