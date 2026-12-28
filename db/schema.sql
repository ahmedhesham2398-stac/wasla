-- وصلة: كل الجداول مقفولة، والوصول بس من الدوال اللي تحت، وكل دالة بتتأكد مين اللي بيسأل.
create table public.admins (email text primary key check (email = lower(email)));
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  name text not null check (length(name) between 1 and 60),
  email text not null unique check (email = lower(email) and length(email) < 255),
  shift_start time not null default '10:00',
  shift_end time not null default '18:00',
  tz text not null default 'Africa/Cairo',
  active boolean not null default true,
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  check (shift_start <> shift_end)
);
create table public.pair_codes (
  hash text primary key, employee_id uuid not null references public.employees on delete cascade, expires_at timestamptz not null
);
create table public.devices (
  id uuid primary key default gen_random_uuid(), employee_id uuid not null unique references public.employees on delete cascade,
  hash text not null unique, name text not null default '', created_at timestamptz not null default now()
);
create table public.live (
  employee_id uuid primary key references public.employees on delete cascade,
  mode text not null check (mode in ('off','working','break')), idle boolean not null default false,
  app text not null default '', open text[] not null default '{}', since timestamptz not null, seen timestamptz not null,
  ended text not null default ''
);
create table public.segments (
  employee_id uuid not null references public.employees on delete cascade, work_date date not null,
  kind text not null check (kind in ('app','break','idle')), app text not null, start_at timestamptz not null, end_at timestamptz not null,
  primary key (employee_id, start_at), check (end_at >= start_at)
);
create index segments_day on public.segments (work_date, employee_id);
create table public.events (
  employee_id uuid not null references public.employees on delete cascade, work_date date not null,
  type text not null check (type in ('start','break','resume','end','auto','closed')), at timestamptz not null,
  primary key (employee_id, at, type)
);
create index events_day on public.events (work_date, employee_id);

do $$ declare t text; begin
  foreach t in array array['admins','employees','pair_codes','devices','live','segments','events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create function public.sha(t text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;
create function public.ts(ms bigint) returns timestamptz language sql immutable set search_path = '' as
$$ select to_timestamp(ms / 1000.0) $$;
create function public.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as
$$ select round(extract(epoch from t) * 1000)::bigint $$;

create function public.my_email() returns text language sql stable security definer set search_path = '' as
$$ select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null $$;
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where email = public.my_email()) $$;
create function public.my_employee() returns uuid language sql stable security definer set search_path = '' as
$$ select id from public.employees where user_id = auth.uid() and active $$;

-- أول دخول بيربط الحساب بالموظف اللي الأدمن ضافه بنفس الإيميل المؤكد
create function public.whoami() returns json language plpgsql security definer set search_path = '' as $$
declare e public.employees; em text := public.my_email();
begin
  if em is null then return json_build_object('role','none'); end if;
  if public.is_admin() then return json_build_object('role','admin'); end if;
  update public.employees set user_id = auth.uid() where email = em and user_id is null and active;
  select * into e from public.employees where user_id = auth.uid() and active;
  if not found then return json_build_object('role','none'); end if;
  return json_build_object('role','employee','id',e.id,'name',e.name,'consent',e.consent_at is not null,
    'shiftStart',to_char(e.shift_start,'HH24:MI'),'shiftEnd',to_char(e.shift_end,'HH24:MI'),
    'device',(select name from public.devices where employee_id = e.id),
    'live',(select json_build_object('mode',mode,'idle',idle,'app',app,'since',public.ms(since),'seen',public.ms(seen)) from public.live where employee_id = e.id));
end $$;

create function public.consent() returns void language sql security definer set search_path = '' as
$$ update public.employees set consent_at = coalesce(consent_at, now()) where id = public.my_employee() $$;

create function public.new_pair_code() returns text language plpgsql security definer set search_path = '' as $$
declare a constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text := ''; b bytea := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''),'hex'); i int := 0; v int; me uuid;
begin
  select id into me from public.employees where id = public.my_employee() and consent_at is not null;
  if me is null then raise exception 'لازم توافق الأول'; end if;
  while length(c) < 8 and i < 32 loop
    v := get_byte(b, i); i := i + 1;
    if i not in (7,9,23,25) and v < 248 then c := c || substr(a, v % 31 + 1, 1); end if;
  end loop;
  delete from public.pair_codes where employee_id = me or expires_at < now();
  insert into public.pair_codes values (public.sha(c), me, now() + interval '10 minutes');
  return c;
end $$;

create function public.unlink_device(emp uuid default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if emp is null then emp := public.my_employee();
  elsif not public.is_admin() then raise exception 'غير مسموح'; end if;
  delete from public.devices where employee_id = emp;
  update public.live set mode = 'off', idle = false, app = '', open = '{}', since = now(), ended = 'unlinked' where employee_id = emp;
end $$;

create function public.save_employee(emp uuid, p_name text, p_email text, p_start time, p_end time, p_active boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  p_email := lower(trim(p_email)); p_name := trim(p_name);
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'الإيميل مش صحيح'; end if;
  if emp is null then
    insert into public.employees (name, email, shift_start, shift_end) values (p_name, p_email, p_start, p_end) returning id into r;
  else
    update public.employees set name = p_name, shift_start = p_start, shift_end = p_end, active = p_active,
      user_id = case when email = p_email then user_id end, consent_at = case when email = p_email then consent_at end, email = p_email
      where id = emp returning id into r;
    if not p_active or exists (select 1 from public.employees where id = emp and user_id is null) then perform public.unlink_device(emp); end if;
  end if;
  return r;
exception when unique_violation then raise exception 'الإيميل ده مضاف قبل كده';
  when check_violation then raise exception 'راجع الاسم ومواعيد الدوام';
end $$;

create function public.delete_employee(emp uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  delete from public.employees where id = emp;
end $$;

create function public.admin_live() returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return (select coalesce(json_agg(x order by x.name), '[]') from (
    select e.id, e.name, e.email, e.active, e.user_id is not null as joined, e.consent_at is not null as consent,
      to_char(e.shift_start,'HH24:MI') as "shiftStart", to_char(e.shift_end,'HH24:MI') as "shiftEnd", d.name as device,
      coalesce(l.mode,'off') as mode, coalesce(l.idle,false) as idle, coalesce(l.app,'') as app, coalesce(l.open,'{}') as open,
      public.ms(l.since) as since, public.ms(l.seen) as seen, coalesce(l.ended,'') as ended,
      coalesce(l.seen < now() - interval '3 minutes', false) as stale,
      coalesce(s.work,0) as work, coalesce(s.idle,0) as "idleMs", coalesce(s.brk,0) as brk, s.first
    from public.employees e left join public.devices d on d.employee_id = e.id left join public.live l on l.employee_id = e.id
    left join lateral (
      select sum(public.ms(end_at)-public.ms(start_at)) filter (where kind='app') as work, sum(public.ms(end_at)-public.ms(start_at)) filter (where kind='idle') as idle,
        sum(public.ms(end_at)-public.ms(start_at)) filter (where kind='break') as brk, public.ms(min(start_at)) as first
      from public.segments g where g.employee_id = e.id and g.work_date =
        (now() at time zone e.tz)::date - case when e.shift_end < e.shift_start and (now() at time zone e.tz)::time < e.shift_end then 1 else 0 end
    ) s on true) x);
end $$;

create function public.day(emp uuid, d date) returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if emp is null or (emp is distinct from public.my_employee() and not public.is_admin()) then raise exception 'غير مسموح'; end if;
  return json_build_object('date', d,
    'segments', (select coalesce(json_agg(json_build_object('kind',kind,'app',app,'start',public.ms(start_at),'end',public.ms(end_at)) order by start_at),'[]') from public.segments where employee_id = emp and work_date = d),
    'events', (select coalesce(json_agg(json_build_object('type',type,'at',public.ms(at)) order by at),'[]') from public.events where employee_id = emp and work_date = d));
end $$;

-- الأدمن بياخد الكل، والموظف بياخد صفه هو بس مهما بعت
create function public.report(d1 date, d2 date) returns json language plpgsql stable security definer set search_path = '' as $$
declare adm boolean := public.is_admin(); me uuid := public.my_employee();
begin
  if not adm and me is null then raise exception 'غير مسموح'; end if;
  if d2 < d1 or d2 - d1 > 100 then raise exception 'الفترة مش صحيحة'; end if;
  return (select coalesce(json_agg(x order by x.name),'[]') from (
    select e.id, e.name, coalesce(s.work,0) as work, coalesce(s.idle,0) as idle, coalesce(s.brk,0) as brk,
      coalesce(v.days,0) as days, coalesce(v.late,0) as late, v.avg_start as "avgStart",
      (select coalesce(json_agg(json_build_object('app',a.app,'ms',a.t) order by a.t desc),'[]') from (
        select app, sum(public.ms(end_at)-public.ms(start_at)) as t from public.segments where employee_id = e.id and kind='app' and work_date between d1 and d2 group by app order by 2 desc limit 3) a) as top
    from public.employees e
    left join lateral (select sum(public.ms(end_at)-public.ms(start_at)) filter (where kind='app') as work, sum(public.ms(end_at)-public.ms(start_at)) filter (where kind='idle') as idle,
      sum(public.ms(end_at)-public.ms(start_at)) filter (where kind='break') as brk from public.segments where employee_id = e.id and work_date between d1 and d2) s on true
    left join lateral (select count(*) as days, count(*) filter (where off > interval '10 minutes') as late,
        round(extract(epoch from avg(off + e.shift_start::interval)) / 60)::int as avg_start
      from (select (min(at) at time zone e.tz) - (work_date + e.shift_start) as off from public.events where employee_id = e.id and type='start' and work_date between d1 and d2 group by work_date) q) v on true
    where case when adm then e.active or s.work > 0 else e.id = me end) x);
end $$;

-- برنامج الويندوز
create function public.device_pair(code text, device text) returns json language plpgsql security definer set search_path = '' as $$
declare e public.employees; tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''); emp uuid;
begin
  delete from public.pair_codes where hash = public.sha(upper(trim(code))) and expires_at > now() returning employee_id into emp;
  select * into e from public.employees where id = emp and active and consent_at is not null;
  if not found then return json_build_object('error','الكود غلط أو انتهى'); end if;
  insert into public.devices (employee_id, hash, name) values (emp, public.sha(tok), left(coalesce(device,''),80))
    on conflict (employee_id) do update set hash = excluded.hash, name = excluded.name, created_at = now();
  return json_build_object('token',tok,'name',e.name,'shiftStart',to_char(e.shift_start,'HH24:MI'),'shiftEnd',to_char(e.shift_end,'HH24:MI'));
end $$;

create function public.device_sync(token text, p jsonb) returns json language plpgsql security definer set search_path = '' as $$
declare e public.employees; d date; segs jsonb := coalesce(p->'segments','[]'); evs jsonb := coalesce(p->'events','[]'); m text := p->>'mode';
begin
  select x.* into e from public.employees x join public.devices v on v.employee_id = x.id where v.hash = public.sha(token) and x.active and x.consent_at is not null;
  if not found then return json_build_object('error','unlinked'); end if;
  d := (p->>'date')::date;
  if pg_column_size(p) > 400000 or jsonb_array_length(segs) > 500 or jsonb_array_length(evs) > 200 or m is null or d not between current_date - 8 and current_date + 1 then
    return json_build_object('error','بيانات غير صحيحة'); end if;
  insert into public.segments select e.id, d, s->>'kind', left(coalesce(s->>'app',''),200), public.ts((s->>'start')::bigint), public.ts((s->>'end')::bigint)
    from jsonb_array_elements(segs) s
    where (s->>'end')::bigint >= (s->>'start')::bigint and public.ts((s->>'end')::bigint) < now() + interval '5 minutes' and public.ts((s->>'start')::bigint) > now() - interval '8 days'
    on conflict (employee_id, start_at) do update set end_at = greatest(public.segments.end_at, excluded.end_at);
  insert into public.events select e.id, d, v->>'type', public.ts((v->>'at')::bigint) from jsonb_array_elements(evs) v
    where public.ts((v->>'at')::bigint) between now() - interval '8 days' and now() + interval '5 minutes' on conflict do nothing;
  insert into public.live as l (employee_id, mode, idle, app, open, since, seen, ended) values (e.id, m, coalesce((p->>'idle')::boolean,false), left(coalesce(p->>'current',''),200),
      array(select left(o,200) from jsonb_array_elements_text(coalesce(p->'open','[]')) o limit 100),
      least(now(), greatest(now() - interval '24 hours', public.ts(coalesce((p->>'since')::bigint, public.ms(now()))))), now(), coalesce(left(p->>'ended',10),''))
    on conflict (employee_id) do update set mode=excluded.mode, idle=excluded.idle, app=excluded.app, open=excluded.open, since=excluded.since, seen=excluded.seen, ended=excluded.ended;
  if random() < 0.005 then
    delete from public.segments where work_date < current_date - 70;
    delete from public.events where work_date < current_date - 70;
  end if;
  return json_build_object('name',e.name,'shiftStart',to_char(e.shift_start,'HH24:MI'),'shiftEnd',to_char(e.shift_end,'HH24:MI'));
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.whoami(), public.consent(), public.new_pair_code(), public.unlink_device(uuid), public.save_employee(uuid,text,text,time,time,boolean),
  public.delete_employee(uuid), public.admin_live(), public.day(uuid,date), public.report(date,date) to authenticated;
grant execute on function public.device_pair(text,text), public.device_sync(text,jsonb) to anon;

