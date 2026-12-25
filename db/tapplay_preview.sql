-- Previews have a dedicated namespace. No copying, links or triggers on live bookings.
create table public.tp_preview_venues (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  data jsonb not null check (data ? 'id' and data->>'id'=id),
  revision integer not null default 1 check (revision>0)
);
create table public.tp_preview_devices (
  id text primary key,
  account text not null,
  endpoint text not null unique,
  origin text not null,
  seen jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  lease_until timestamptz not null default now(),
  failures int not null default 0
);
create index tp_preview_accounts on public.tp_preview_devices (account);
create index tp_preview_delivery on public.tp_preview_devices (origin,lease_until);
create table public.tp_preview_keys (
  id text primary key,
  public_key text not null,
  private_key text not null
);
alter table public.tp_preview_venues enable row level security;
alter table public.tp_preview_devices enable row level security;
alter table public.tp_preview_keys enable row level security;
revoke all on public.tp_preview_venues, public.tp_preview_devices, public.tp_preview_keys from public, anon, authenticated;
grant select,insert,update on public.tp_preview_venues to service_role;
grant select,insert,update,delete on public.tp_preview_devices to service_role;
grant select,insert on public.tp_preview_keys to service_role;
notify pgrst, 'reload schema';
