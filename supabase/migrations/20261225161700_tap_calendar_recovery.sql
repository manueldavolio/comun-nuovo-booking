-- Recovery points for calendar rows only. No auth, device tokens or test centres.
create extension if not exists pg_cron;
create schema tp_recovery;
revoke all on schema tp_recovery from public,anon,authenticated,service_role;
create table tp_recovery.calendars (
  centre text not null,
  revision bigint not null,
  captured_at timestamptz not null default now(),
  data jsonb not null,
  checksum bytea not null,
  primary key (centre,captured_at),
  check (data->>'id'=centre and jsonb_typeof(data->'bookings')='array')
);
alter table tp_recovery.calendars enable row level security;
revoke all on tp_recovery.calendars from public,anon,authenticated,service_role;

create function tp_recovery.capture() returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  if not pg_try_advisory_xact_lock(617001451) then return 0; end if;
  insert into tp_recovery.calendars(centre,revision,data,checksum)
  select id,revision,data,sha256(convert_to(data::text,'UTF8'))
    from public.ca_venues v
    where (id='comun-nuovo' or id ~ '^tp-venue-[a-f0-9-]{36}$')
    and data->>'id'=id and jsonb_typeof(data->'bookings')='array'
    and not exists (
      select 1 from tp_recovery.calendars b where b.centre=v.id and b.revision=v.revision
        and b.captured_at>=date_trunc('day',now(),'UTC')
    );
  get diagnostics n = row_count;
  -- Keep changes for the last hour, one snapshot per hour for a day,
  -- then the last snapshot per UTC day for at most 14 days.
  with ranked as (
    select centre,captured_at,
      row_number() over(partition by centre,date_trunc('hour',captured_at,'UTC') order by captured_at desc) hr,
      row_number() over(partition by centre,date_trunc('day',captured_at,'UTC') order by captured_at desc) dy
    from tp_recovery.calendars
  )
  delete from tp_recovery.calendars b using ranked r
    where b.centre=r.centre and b.captured_at=r.captured_at
    and ((r.captured_at<now()-interval '1 hour' and r.hr>1)
      or (r.captured_at<now()-interval '1 day' and r.dy>1)
      or r.captured_at<now()-interval '14 days');
  return n;
end;
$$;
revoke all on function tp_recovery.capture() from public,anon,authenticated,service_role;
select tp_recovery.capture();
select cron.schedule('tap-calendar-recovery','*/5 * * * *','select tp_recovery.capture()');
