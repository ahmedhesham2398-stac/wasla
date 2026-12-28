-- مساعد Claude للأدمن بس. الكتابة من edge function (admin-ai)
create table public.ai_messages (id bigint generated always as identity primary key, admin text not null, role text not null check (role in ('user','assistant')), content text not null, at timestamptz not null default now());
create index ai_admin on public.ai_messages (admin, id);
alter table public.ai_messages enable row level security;
revoke all on public.ai_messages from anon, authenticated;
create function public.ai_history() returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return (select coalesce(json_agg(json_build_object('role', x.role, 'content', x.content, 'at', public.ms(x.at)) order by x.id), '[]') from (select * from public.ai_messages where admin = public.my_email() order by id desc limit 60) x);
end $$;
create function public.ai_clear() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  delete from public.ai_messages where admin = public.my_email();
end $$;
revoke execute on function public.ai_history(), public.ai_clear() from public, anon, authenticated;
grant execute on function public.ai_history(), public.ai_clear() to authenticated;
