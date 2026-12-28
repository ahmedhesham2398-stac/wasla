create table public.invites (hash text primary key, employee_id uuid not null unique references public.employees on delete cascade, expires_at timestamptz not null);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
create function public.new_invite(emp uuid) returns text language plpgsql security definer set search_path = '' as $$
declare tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if not exists (select 1 from public.employees where id = emp and active) then raise exception 'الموظف ده موقوف'; end if;
  insert into public.invites values (public.sha(tok), emp, now() + interval '7 days')
    on conflict (employee_id) do update set hash = excluded.hash, expires_at = excluded.expires_at;
  return tok;
end $$;
create function public.invite_info(token text) returns json language sql stable security definer set search_path = '' as
$$ select json_build_object('name', e.name, 'email', e.email) from public.invites i join public.employees e on e.id = i.employee_id where i.hash = public.sha(token) and i.expires_at > now() and e.active $$;
create function public.user_by_email(em text) returns uuid language sql stable security definer set search_path = '' as
$$ select id from auth.users where lower(email) = lower(em) limit 1 $$;
revoke execute on function public.new_invite(uuid), public.invite_info(text), public.user_by_email(text) from public, anon, authenticated;
grant execute on function public.new_invite(uuid) to authenticated;
grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function public.user_by_email(text) to service_role;
