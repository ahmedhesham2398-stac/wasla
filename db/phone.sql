-- تسجيل الدوام من الموبايل: مواعيد بس، من غير أسماء برامج
alter table public.live add column phone boolean not null default false, add column until timestamptz;
create function public.shift_now(emp uuid) returns table (d date, f timestamptz) language plpgsql stable security definer set search_path = '' as $$
declare e public.employees; k int; x date; s timestamptz;
begin
  select * into e from public.employees where id = emp;
  foreach k in array array[0,-1] loop
    x := (now() at time zone e.tz)::date + k; s := (x + e.shift_start) at time zone e.tz;
    f := (x + case when e.shift_end <= e.shift_start then 1 else 0 end + e.shift_end) at time zone e.tz;
    if now() >= s and now() < f then d := x; return next; return; end if;
  end loop;
end $$;
create function public.roll_phone() returns void language plpgsql security definer set search_path = '' as $$
declare r record; g record; t timestamptz;
begin
  for r in select * from public.live where phone and mode <> 'off' and seen < now() - interval '5 seconds' for update skip locked loop
    t := least(now(), r.until);
    select * into g from public.segments where employee_id = r.employee_id order by start_at desc limit 1;
    update public.segments set end_at = greatest(end_at, t) where employee_id = r.employee_id and start_at = g.start_at;
    update public.live set seen = t where employee_id = r.employee_id;
    if now() >= r.until then
      insert into public.events values (r.employee_id, g.work_date, 'auto', r.until) on conflict do nothing;
      update public.live set mode = 'off', app = '', since = r.until, ended = 'auto' where employee_id = r.employee_id;
    end if;
  end loop;
end $$;
create function public.phone_punch(a text) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid; l public.live; w record; m text; n timestamptz := now();
begin
  select id into me from public.employees where id = public.my_employee() and consent_at is not null;
  if me is null then raise exception 'لازم توافق الأول'; end if;
  perform public.roll_phone();
  select * into l from public.live where employee_id = me for update;
  if l.mode <> 'off' and not l.phone and l.seen > n - interval '3 minutes' then raise exception 'إنت شغال من الكمبيوتر دلوقتي'; end if;
  m := case when l.phone then l.mode else 'off' end;
  if not coalesce((a = 'start' and coalesce(m,'off') = 'off') or (a = 'break' and m = 'working') or (a = 'resume' and m = 'break') or (a = 'end' and m <> 'off'), false) then raise exception 'الخطوة دي مش متاحة دلوقتي'; end if;
  select * into w from public.shift_now(me);
  if w.d is null then raise exception 'إنت بره مواعيد الدوام دلوقتي'; end if;
  if a <> 'start' then update public.segments set end_at = greatest(end_at, n) where employee_id = me and start_at = (select max(start_at) from public.segments where employee_id = me); end if;
  insert into public.events values (me, w.d, a, n);
  if a <> 'end' then insert into public.segments values (me, w.d, case when a = 'break' then 'break' else 'app' end, case when a = 'break' then '' else 'شغل من الموبايل' end, n, n); end if;
  insert into public.live as v (employee_id, mode, app, since, seen, ended, phone, until)
    values (me, case a when 'break' then 'break' when 'end' then 'off' else 'working' end, case when a in ('start','resume') then 'شغل من الموبايل' else '' end, n, n, case when a = 'end' then 'end' else '' end, true, w.f)
    on conflict (employee_id) do update set mode = excluded.mode, idle = false, app = excluded.app, open = '{}', since = excluded.since, seen = excluded.seen, ended = excluded.ended, phone = true, until = excluded.until;
end $$;
do $$ declare s text; o text; f text; begin
  foreach f in array array['admin_live()','day(uuid,date)','report(date,date)','whoami()'] loop
    o := pg_get_functiondef(('public.' || f)::regprocedure);
    s := replace(regexp_replace(o, '\nbegin\n', E'\nbegin\n  perform public.roll_phone();\n'), ' STABLE SECURITY', ' SECURITY');
    s := replace(s, 'coalesce(l.seen < now() - interval ''3 minutes'', false) as stale', 'coalesce(not l.phone and l.seen < now() - interval ''3 minutes'', false) as stale, coalesce(l.phone, false) as phone');
    s := replace(s, 'json_build_object(''mode'',mode,', 'json_build_object(''phone'',phone,''mode'',mode,');
    if s = o then raise exception 'no change in %', f; end if;
    execute s;
  end loop;
  o := pg_get_functiondef('public.device_sync(text,jsonb)'::regprocedure);
  s := replace(o, 'seen=excluded.seen, ended=excluded.ended;', 'seen=excluded.seen, ended=excluded.ended, phone=false where not (l.phone and l.mode <> ''off'' and excluded.mode = ''off'');');
  if s = o then raise exception 'no change in device_sync'; end if;
  execute s;
end $$;
revoke execute on function public.shift_now(uuid), public.roll_phone(), public.phone_punch(text) from public, anon, authenticated;
grant execute on function public.phone_punch(text) to authenticated;
