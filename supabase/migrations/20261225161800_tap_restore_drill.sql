-- Restore into an isolated copy with genuine column types, checks and uniqueness.
-- All caller privileges are checked as the invoking database owner.
create function tp_recovery.drill() returns jsonb
language plpgsql security invoker set search_path = 'pg_temp' as $$
declare stats record;
begin

create temporary table tap_calendar_drill (like public.ca_venues including constraints including indexes) on commit drop;
insert into tap_calendar_drill(id,revision,data)
select distinct on(centre) centre,revision,data
from tp_recovery.calendars order by centre,captured_at desc;
with latest as (
 select distinct on(centre) centre,revision,checksum,data from tp_recovery.calendars order by centre,captured_at desc
)
select count(*) as centres, sum(jsonb_array_length(d.data->'bookings')) as restored,
 bool_and(d.data=b.data and b.revision=d.revision and sha256(convert_to(d.data::text,'UTF8'))=b.checksum) as integrity_ok,
 bool_and(coalesce(v.revision=d.revision and v.data=d.data,false)) as matches_current,
 (select count(*) from public.ca_venues where id='comun-nuovo' or id ~ '^tp-venue-[a-f0-9-]{36}$')=count(*) as all_venues
into stats from tap_calendar_drill d join latest b on b.centre=d.id left join public.ca_venues v on v.id=d.id;

  if coalesce(stats.integrity_ok and stats.all_venues,false) is not true then
    raise exception 'Tap calendar drill failed';
  end if;
  return to_jsonb(stats);
end;
$$;
revoke all on function tp_recovery.drill() from public,anon,authenticated,service_role;
select cron.schedule('tap-calendar-drill','7 3 * * *','select tp_recovery.drill()');
