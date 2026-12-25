-- Applied on the hosted project as 20261225154037. Repository order follows tap_restore_drill.
-- Only active work needs a reference to the requesting account.
-- The linked profile and its support text can disappear together on deletion.
alter table public.tp_operator_sessions
  add column last_active_at timestamptz not null default now();
grant update(last_active_at) on public.tp_operator_sessions to service_role;

create table public.tp_erasure_cases (
  request_id uuid primary key,
  subject_id uuid references auth.users(id) on delete set null,
  opened_at timestamptz not null,
  prepared_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text check(outcome in ('withdrawn','refused','erased','restricted')),
  check ((outcome is null)=(finished_at is null)),
  check (outcome is null or subject_id is null)
);
create index tp_erasure_pending on public.tp_erasure_cases (prepared_at) where outcome is null;
create index tp_erasure_subject on public.tp_erasure_cases (subject_id) where subject_id is not null;
alter table public.tp_erasure_cases enable row level security;
revoke all on public.tp_erasure_cases from public, anon, authenticated, service_role;
grant select,insert,update(finished_at,outcome,subject_id) on public.tp_erasure_cases to service_role;

-- Preserve a minimal case reference through a later, separately approved account removal.
-- No service_role access to the private schema or to recovery data is required.
create function tp_recovery.track_erasure_case() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  if new.state='review' then
    if old.state<>'open' or length(btrim(new.reply))=0 then
      raise exception 'Missing response before processing';
    end if;
    insert into public.tp_erasure_cases(request_id,subject_id,opened_at)
      values(new.id,new.user_id,new.created_at);
  elsif new.state in ('withdrawn','resolved') then
    if new.state='resolved' and length(btrim(new.reply))=0 then
      raise exception 'Missing reason for refusal';
    end if;
    insert into public.tp_erasure_cases(request_id,opened_at,finished_at,outcome)
      values(new.id,new.created_at,now(),case when new.state='withdrawn' then 'withdrawn' else 'refused' end)
      on conflict (request_id) do update
      set subject_id=null,finished_at=excluded.finished_at,outcome=excluded.outcome
      where tp_erasure_cases.finished_at is null;
  end if;
  return new;
end;
$$;
revoke all on function tp_recovery.track_erasure_case() from public,anon,authenticated,service_role;
create trigger tp_track_erasure_case after update of state on public.tp_support_requests
  for each row when (new.kind='delete' and old.state<>new.state)
  execute function tp_recovery.track_erasure_case();
select cron.schedule('tap-erasure-evidence-expiry','16 2 * * *',
  $job$delete from public.tp_erasure_cases where finished_at < now() - interval '12 months'$job$);
-- Private service-only state. No copies of access tokens, OTPs, raw IP addresses or user agents.
create table public.tp_trusted_factors(
 user_id uuid primary key references auth.users(id) on delete cascade,
 factor_id uuid not null, created_at timestamptz not null default now()
);
create table public.tp_backup_runs(
 day date primary key,attempts smallint not null check(attempts between 1 and 4),
 lease_until timestamptz not null, status text not null check(status in ('running','failed','verified')),
 completed_at timestamptz,centres int,bookings int,bytes bigint
);
create table public.tp_live_sessions(
 sid uuid primary key, kind text not null check(kind in ('portal','legacy')),
 user_id uuid references auth.users(id) on delete cascade,
 device text not null check(length(device)<=60),
 created_at timestamptz not null default now(),
 last_seen timestamptz not null default now(), expires_at timestamptz not null, revoked_at timestamptz,
 check((kind='portal')=(user_id is not null))
);
create index tp_live_user on public.tp_live_sessions(user_id,last_seen desc);
create index tp_live_expiry on public.tp_live_sessions(expires_at);
alter table public.tp_operator_sessions add column public_id uuid not null default gen_random_uuid();
create unique index tp_desk_public_id on public.tp_operator_sessions(public_id);
alter table public.tp_operator_sessions add column started_at timestamptz not null default now();
create table public.tp_security_events(
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 actor text not null check(length(actor)<=48),event text not null check(length(event)<=48),
 success boolean not null,device text not null check(length(device)<=60),centre text check(length(centre)<=48)
);
create index tp_events_time on public.tp_security_events(created_at desc);
create table public.tp_security_alerts(
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 category text not null check(category in ('attempts','throttle','privileged','revocation','backup')),
 bucket text not null unique,read_at timestamptz, delivered_at timestamptz, lease_until timestamptz not null default now()
);
create index tp_alerts_by_time on public.tp_security_alerts(created_at desc);
create table public.tp_security_buckets(
 label text primary key check(length(label)=64),cnt integer not null,expires_at timestamptz not null
);
create index tp_bucket_expiry on public.tp_security_buckets(expires_at);
create table public.tp_backup_health(
 singleton boolean primary key default true check(singleton),captured_at timestamptz,verified_at timestamptz,
 bookings integer,integrity_ok boolean not null
);
do $private$
declare t text;
begin
 foreach t in array array['tp_backup_health','tp_trusted_factors','tp_backup_runs','tp_live_sessions','tp_security_buckets','tp_security_alerts','tp_security_events'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 end loop;
end
$private$;
grant select on public.tp_backup_health to service_role;
grant select,insert on public.tp_trusted_factors,public.tp_security_events to service_role;
grant select,insert,update,delete on public.tp_backup_runs to service_role;
grant select,insert,update(last_seen,revoked_at) on public.tp_live_sessions to service_role;
grant select,insert,update(read_at,delivered_at,lease_until) on public.tp_security_alerts to service_role;
grant select,insert,update on public.tp_security_buckets to service_role;

create function public.tp_security_count(p_label text,p_seconds integer)
returns integer language sql security invoker set search_path='' as $$
 insert into public.tp_security_buckets as s(label,cnt,expires_at)
 values(p_label,1,now()+make_interval(secs=>least(greatest(p_seconds,30),3600)))
 on conflict(label) do update set cnt=case when s.expires_at<=now() then 1 else least(s.cnt+1,10000000) end,
 expires_at=case when s.expires_at<=now() then excluded.expires_at else s.expires_at end
 returning cnt;
$$;
revoke all on function public.tp_security_count(text,integer) from public, anon, authenticated;
grant execute on function public.tp_security_count(text,integer) to service_role;

-- Session IDs come only from the verified Auth session. Revocation survives refreshes.
create function public.tp_session_touch(p_sid uuid,p_user uuid,p_device text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s public.tp_live_sessions%rowtype;
begin
 select * into s from public.tp_live_sessions where sid=p_sid;
 if not found then
  insert into public.tp_live_sessions(sid,kind,user_id,device,expires_at)
  values(p_sid,'portal',p_user,p_device,now()+interval '30 days') on conflict(sid) do nothing;
  select * into s from public.tp_live_sessions where sid=p_sid;
 end if;
 if s.user_id is distinct from p_user or s.kind<>'portal' or s.revoked_at is not null or s.expires_at<=now() then return false; end if;
 if s.last_seen<now()-interval '2 minutes' then
  update public.tp_live_sessions set last_seen=now() where sid=p_sid and revoked_at is null;
  if not found then return false; end if;
 end if;
 return true;
end;
$$;
revoke all on function public.tp_session_touch(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.tp_session_touch(uuid,uuid,text) to service_role;

-- A private job publishes only aggregate recovery status. Calendar bodies stay in tp_recovery.
create function tp_recovery.refresh_health() returns void language plpgsql security invoker set search_path='' as $$
begin
 with latest as (
   select distinct on (centre) centre, captured_at, data, checksum from tp_recovery.calendars order by centre,captured_at desc
 )
 insert into public.tp_backup_health(singleton,captured_at,verified_at,bookings,integrity_ok)
 select true,max(captured_at),now(),sum(jsonb_array_length(data->'bookings'))::integer,
 coalesce(bool_and(sha256(convert_to(data::text,'UTF8'))=checksum) and count(*)=(select count(*) from public.ca_venues where id='comun-nuovo' or id ~ '^tp-venue-[a-f0-9-]{36}$') and exists (select from cron.job where jobname='tap-calendar-recovery' and active)
 and exists(select from cron.job_run_details r join cron.job j using(jobid) where j.jobname='tap-calendar-recovery' and r.status='succeeded' and r.end_time>now()-interval '12 minutes'),false)
 from latest
 on conflict(singleton) do update set captured_at=excluded.captured_at,verified_at=excluded.verified_at,bookings=excluded.bookings,integrity_ok=excluded.integrity_ok;
end;
$$;
revoke all on function tp_recovery.refresh_health() from public,anon,authenticated,service_role;
select tp_recovery.refresh_health();
select cron.schedule('tap-calendar-health','2-59/5 * * * *','select tp_recovery.refresh_health()');
-- No deletion of a portal revocation while its upstream session still exists.
create function tp_recovery.purge_security() returns void language plpgsql security invoker set search_path='' as $$
begin
 delete from public.tp_security_buckets where expires_at<=now();
 delete from public.tp_security_events where created_at<now()-interval '90 days';
 delete from public.tp_security_alerts where created_at<now()-interval '30 days';
 delete from public.tp_live_sessions l where (kind='legacy' and expires_at<now()) or
  (kind='portal' and not exists(select from auth.sessions s where s.id=l.sid) and last_seen<now()-interval '90 minutes');
 delete from public.tp_operator_sessions where expires_at<now() or last_active_at<now()-interval '5 minutes';
end;
$$;
revoke all on function tp_recovery.purge_security() from public,anon,authenticated,service_role;
select cron.schedule('tap-security-retention','*/15 * * * *','select tp_recovery.purge_security()');
