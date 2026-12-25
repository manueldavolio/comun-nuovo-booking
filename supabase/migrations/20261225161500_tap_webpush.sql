-- Each subscription belongs to a verified account and a single browser.
-- Keep it off client-readable tables and out of shared calendar snapshots.
create table public.tp_push_devices (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references public.tp_portal_accounts(user_id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  subscription jsonb not null check (jsonb_typeof(subscription)='object' and octet_length(subscription::text)<=3500),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  seen jsonb not null default '[]'::jsonb check (jsonb_typeof(seen)='array' and jsonb_array_length(seen)<=250),
  failures smallint not null default 0,
  lease_until timestamptz not null default now()
);
create index tp_push_account_idx on public.tp_push_devices(user_id);
create index tp_push_expiry_idx on public.tp_push_devices(expires_at);
alter table public.tp_push_devices enable row level security;
revoke all on table public.tp_push_devices from public, anon, authenticated, service_role;
grant select,insert,delete,update on table public.tp_push_devices to service_role;
