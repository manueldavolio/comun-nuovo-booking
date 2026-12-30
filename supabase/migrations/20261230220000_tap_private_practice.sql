-- No synchronization with the booking calendar, push workers or payments.
create table public.tp_practice_venues (
  id text primary key check (id ~ '^tp-venue-d3e00000-0000-4000-8000-[0-9a-f]{12}$'),
  data jsonb not null,
  baseline jsonb not null,
  revision integer not null default 1 check (revision>0),
  constraint tp_practice_private check (
    (data->>'id') is not distinct from id and (baseline->>'id') is not distinct from id
    and data @> '{"demo":true,"listed":false,"application":{"status":"practice"},"entrance":{"enabled":false}}'
    and baseline @> '{"demo":true,"listed":false,"application":{"status":"practice"},"entrance":{"enabled":false}}'
    and not (data->'entrance' ? 'sealed') and not (baseline->'entrance' ? 'sealed')
    and data->'members'='[]'::jsonb and data->'operators'='[]'::jsonb and data->'invites'='[]'::jsonb
  )
);
alter table public.tp_practice_venues enable row level security;
revoke all on public.tp_practice_venues from public, anon, authenticated, service_role;
grant select, update(data,revision) on public.tp_practice_venues to service_role;
