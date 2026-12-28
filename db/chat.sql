-- المحادثات: كل موظف له محادثة واحدة مع الأدمن، والموظف بيتحدد من الدخول أو الجهاز، مش من الطلب
alter table public.employees add column channel text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table public.admins add column channel text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
create table public.messages (
  id bigint generated always as identity primary key, employee_id uuid not null references public.employees on delete cascade,
  from_admin boolean not null, kind text not null check (kind in ('text','voice','call')), body text not null default '' check (length(body) <= 2000),
  secs int not null default 0, at timestamptz not null default now(), read_at timestamptz
);
create index messages_emp on public.messages (employee_id, id);
create table public.voices (message_id bigint primary key references public.messages on delete cascade, mime text not null, data text not null);
create table public.calls (
  id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees on delete cascade,
  offer text not null, answer text, state text not null default 'ringing' check (state in ('ringing','active','ended','declined','missed')),
  at timestamptz not null default now(), answered_at timestamptz
);
create index calls_emp on public.calls (employee_id, at);
do $$ declare t text; begin
  foreach t in array array['messages','voices','calls'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- إشارة "فيه جديد" من غير أي محتوى؛ المحتوى بيتقري من chat() بس
create function public.chat_ping(emp uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  for c in select channel from public.employees where id = emp union all select channel from public.admins loop
    perform realtime.send('{}'::jsonb, 'ping', c, false);
  end loop;
exception when others then null;
end $$;

create function public.chat_end(cid uuid, how text) returns void language plpgsql security definer set search_path = '' as $$
declare c public.calls;
begin
  update public.calls set state = how where id = cid and state in ('ringing','active') returning * into c;
  if not found then return; end if;
  insert into public.messages (employee_id, from_admin, kind, body, secs) values (c.employee_id, true, 'call', how, case when c.answered_at is null then 0 else extract(epoch from now() - c.answered_at)::int end);
  update public.calls set offer = '', answer = null where id = cid;
  perform public.chat_ping(c.employee_id);
end $$;

create function public.chat(op text, p jsonb default '{}', token text default null) returns json language plpgsql security definer set search_path = '' as $$
declare emp uuid; adm boolean := false; mid bigint; c public.calls; b text; l public.live;
begin
  if token is not null then
    select e.id into emp from public.employees e join public.devices d on d.employee_id = e.id where d.hash = public.sha(token) and e.active and e.consent_at is not null;
  elsif public.is_admin() then
    adm := true;
    if op = 'inbox' then
      return json_build_object('topic', (select channel from public.admins where email = public.my_email()), 'list', (select coalesce(json_agg(x order by x.at desc nulls last, x.name), '[]') from (
        select e.id, e.name, (select count(*) from public.messages m where m.employee_id = e.id and not m.from_admin and m.read_at is null) as unread,
          public.ms(z.at) as at, z.kind, left(z.body, 80) as body, coalesce(z.from_admin, false) as mine
        from public.employees e left join lateral (select * from public.messages m where m.employee_id = e.id order by m.id desc limit 1) z on true where e.active and e.user_id is not null) x));
    end if;
    select id into emp from public.employees where id = (p->>'emp')::uuid;
  else
    emp := public.my_employee();
  end if;
  if emp is null then raise exception 'غير مسموح'; end if;

  if op = 'get' then
    select * into c from public.calls where employee_id = emp order by at desc limit 1;
    if c.state = 'ringing' and c.at < now() - interval '50 seconds' then perform public.chat_end(c.id, 'missed'); c.state := 'missed'; c.offer := ''; end if;
    if c.state = 'active' and c.at < now() - interval '3 hours' then perform public.chat_end(c.id, 'ended'); c.state := 'ended'; end if;
    return json_build_object('topic', case when adm then null else (select channel from public.employees where id = emp) end,
      'messages', (select coalesce(json_agg(json_build_object('id', m.id, 'mine', m.from_admin = adm, 'kind', m.kind, 'body', m.body, 'secs', m.secs, 'at', public.ms(m.at)) order by m.id), '[]')
        from (select * from public.messages where employee_id = emp and id > coalesce((p->>'after')::bigint, 0) order by id desc limit 100) m),
      'unread', (select count(*) from public.messages where employee_id = emp and from_admin <> adm and kind <> 'call' and read_at is null),
      'seen', (select coalesce(max(id), 0) from public.messages where employee_id = emp and from_admin = adm and read_at is not null),
      'call', case when c.id is not null and c.at > now() - interval '3 hours' then json_build_object('id', c.id, 'state', c.state, 'offer', case when not adm and c.state = 'ringing' then c.offer end, 'answer', case when adm then c.answer end) end);
  elsif op = 'read' then
    update public.messages set read_at = now() where employee_id = emp and from_admin <> adm and read_at is null;
    if found then perform public.chat_ping(emp); end if;
    return json_build_object('ok', true);
  elsif op = 'audio' then
    return (select json_build_object('mime', v.mime, 'data', v.data) from public.voices v join public.messages m on m.id = v.message_id where m.id = (p->>'id')::bigint and m.employee_id = emp);
  elsif op in ('text','voice') then
    if (select count(*) from public.messages where employee_id = emp and from_admin = adm and at > now() - interval '1 minute') >= 30 then raise exception 'رسايل كتير ورا بعض، استنى شوية'; end if;
    b := case when op = 'text' then trim(coalesce(p->>'body','')) else '' end;
    if op = 'text' and (b = '' or length(b) > 2000) then raise exception 'الرسالة فاضية أو طويلة'; end if;
    if op = 'voice' and (coalesce(p->>'mime','') !~ '^audio/[a-z0-9.+-]+(;[ ]?codecs=[a-zA-Z0-9.,"-]+)?$' or coalesce(length(p->>'data'),0) not between 100 and 900000 or p->>'data' !~ '^[A-Za-z0-9+/=]+$') then raise exception 'التسجيل مش سليم'; end if;
    insert into public.messages (employee_id, from_admin, kind, body, secs) values (emp, adm, op, b, case when op = 'voice' then least(60, greatest(1, coalesce((p->>'secs')::int, 1))) else 0 end) returning id into mid;
    if op = 'voice' then
      insert into public.voices values (mid, p->>'mime', p->>'data');
      delete from public.voices v using public.messages m where m.id = v.message_id and m.at < now() - interval '14 days';
    end if;
    if random() < 0.02 then delete from public.messages where at < now() - interval '70 days'; delete from public.calls where at < now() - interval '1 day'; end if;
    perform public.chat_ping(emp);
    return json_build_object('id', mid);
  elsif op = 'call' and adm then
    if coalesce(length(p->>'offer'),0) not between 50 and 30000 then raise exception 'المكالمة مش سليمة'; end if;
    select * into l from public.live where employee_id = emp;
    if l.mode is distinct from 'working' or (not l.phone and l.seen < now() - interval '3 minutes') then raise exception 'الموظف مش في وقت شغل دلوقتي. ابعتله رسالة، وهيشوفها لما يفتح'; end if;
    for c in select * from public.calls where employee_id = emp and state in ('ringing','active') loop perform public.chat_end(c.id, 'ended'); end loop;
    insert into public.calls (employee_id, offer) values (emp, p->>'offer') returning * into c;
    perform public.chat_ping(emp);
    return json_build_object('id', c.id);
  elsif op = 'answer' and not adm then
    if coalesce(length(p->>'answer'),0) not between 50 and 30000 then raise exception 'المكالمة مش سليمة'; end if;
    update public.calls set state = 'active', answer = p->>'answer', answered_at = now() where id = (p->>'id')::uuid and employee_id = emp and state = 'ringing';
    if not found then raise exception 'المكالمة خلصت'; end if;
    perform public.chat_ping(emp);
    return json_build_object('ok', true);
  elsif op = 'end' then
    select * into c from public.calls where id = (p->>'id')::uuid and employee_id = emp;
    if found then perform public.chat_end(c.id, case when c.state = 'active' then 'ended' when adm then 'missed' else 'declined' end); end if;
    return json_build_object('ok', true);
  end if;
  raise exception 'غير مسموح';
end $$;
revoke execute on function public.chat_ping(uuid), public.chat_end(uuid,text), public.chat(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.chat(text,jsonb,text) to anon, authenticated;
