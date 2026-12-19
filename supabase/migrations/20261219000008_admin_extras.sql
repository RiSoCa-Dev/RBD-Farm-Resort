-- Records data exports in the activity log with the signed-in staff member as actor.
create or replace function public.log_export(p_kind text, p_rows integer, p_filters jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'PERMISSION_DENIED: staff only' using errcode = '42501';
  end if;
  if p_kind !~ '^[a-z_]{2,30}$' then
    raise exception 'INVALID_INPUT: export kind' using errcode = 'P0001';
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary, details)
  values (auth.uid(), 'export', p_kind, null,
          format('Exported %s %s rows to CSV', coalesce(p_rows, 0), p_kind),
          coalesce(p_filters, '{}'::jsonb));
end $$;

revoke execute on function public.log_export(text, integer, jsonb) from public, anon;
grant execute on function public.log_export(text, integer, jsonb) to authenticated, service_role;
