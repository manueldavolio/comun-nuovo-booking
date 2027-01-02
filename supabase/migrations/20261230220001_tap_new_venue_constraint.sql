-- For the existing Tap&Play production schema (PostgreSQL 17).
-- The portal authenticates the applicant and requires admin MFA to approve.
-- Its server uses service_role. No browser receives direct table access.
-- A single atomic statement prevents a gap between the old and new checks.
do $migration$
declare
  prior constant text := $original$(((id = 'comun-nuovo'::text) AND ((data -> 'members'::text) @> '[{"id": "cn-gestore", "role": "owner"}]'::jsonb)) OR ((id ~~ 'ca-alerts-%'::text) AND ((data ->> 'market'::text) = 'true'::text) AND (id = ('ca-alerts-'::text || (data ->> 'alertOwner'::text)))))$original$;
  marker constant text := 'Tap&Play 20261230220001 / private applications';
  current_check text;
  current_note text;
begin
  perform pg_catalog.set_config('lock_timeout', '3s', true);
  lock table public.ca_venues in access exclusive mode;
  select pg_catalog.pg_get_expr(conbin, conrelid), pg_catalog.obj_description(oid, 'pg_constraint')
    into strict current_check, current_note
    from pg_catalog.pg_constraint
    where conrelid = 'public.ca_venues'::regclass
      and conname = 'ca_venues_check1' and contype = 'c' and convalidated;

  if current_note = marker and exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.ca_venues'::regclass
      and tgname = 'tp_guard_venue_application' and tgenabled in ('O','A')
      and tgfoid = pg_catalog.to_regprocedure('public.tp_guard_venue_application()')
  ) then
    return;
  end if;
  if current_check is distinct from prior or current_note is not null then
    raise exception 'Unexpected ca_venues_check1. Review the current schema before proceeding.';
  end if;

  -- Keep the cross-table check out of the CHECK constraint. Backup drills
  -- restore historical snapshots into a temporary copy of the table.
  create function public.tp_guard_venue_application() returns trigger
    language plpgsql security invoker set search_path = pg_catalog
    as $guard$
  begin
    if tg_op = 'UPDATE' then
      if new.id <> old.id and (old.id like 'tp-venue-%' or new.id like 'tp-venue-%') then
        raise exception 'Venue identifiers cannot be reassigned' using errcode = '23514';
      end if;
      if new.id like 'tp-venue-%' and
        (new.data #>> '{members,0,id}') is distinct from (old.data #>> '{members,0,id}') then
        raise exception 'Venue owner cannot be reassigned' using errcode = '23514';
      end if;
      return new;
    end if;
    if new.id like 'tp-venue-%' then
      if new.revision is distinct from 1
         or (new.data #>> '{application,status}') is distinct from 'pending'
         or (new.data -> 'listed') is distinct from 'false'::jsonb
         or coalesce(new.data -> 'operators','[]'::jsonb) <> '[]'::jsonb
         or (new.data -> 'invites') is distinct from '[]'::jsonb
         or not exists (
           select 1 from public.tp_portal_accounts a
           where 'tp-' || a.user_id::text = new.data #>> '{members,0,id}'
             and a.role in ('player','admin')
             and lower(a.email) = lower(new.data #>> '{members,0,email}')
         ) then
        raise exception 'A new venue requires a private application from a registered owner' using errcode = '23514';
      end if;
    end if;
    return new;
  end;
  $guard$;
  revoke all on function public.tp_guard_venue_application() from public, anon, authenticated, service_role;
  create trigger tp_guard_venue_application before insert or update of id, data
    on public.ca_venues for each row execute function public.tp_guard_venue_application();

  -- Preserve both original branches, including their legacy NULL semantics.
  -- IS TRUE prevents a missing JSON property from satisfying the new branch.
  alter table public.ca_venues drop constraint ca_venues_check1,
    add constraint ca_venues_check1 check (
      (id = 'comun-nuovo' and (data -> 'members') @> '[{"id":"cn-gestore","role":"owner"}]'::jsonb)
      or (id like 'ca-alerts-%' and data ->> 'market' = 'true'
          and id = 'ca-alerts-' || (data ->> 'alertOwner'))
      or ((
        id ~ '^tp-venue-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
        and id not like 'tp-venue-d3e00000-%'
        and coalesce(data -> 'demo','false'::jsonb) = 'false'::jsonb
        and coalesce(data -> 'market','false'::jsonb) = 'false'::jsonb
        and coalesce(data -> 'readOnly','false'::jsonb) = 'false'::jsonb
        and jsonb_typeof(data -> 'members') = 'array'
        and data #>> '{members,0,role}' = 'owner'
        and data #>> '{members,0,id}' ~ '^tp-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
        and (data #> '{members,1}') is null
        and (data #>> '{application,status}') in ('pending','approved','rejected','suspended')
        and data -> 'listed' = to_jsonb((data #>> '{application,status}') = 'approved')
      ) is true)
    );
  comment on constraint ca_venues_check1 on public.ca_venues is 'Tap&Play 20261230220001 / private applications';
end;
$migration$;
