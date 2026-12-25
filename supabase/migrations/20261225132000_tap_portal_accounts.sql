-- Only users with a verified Tap&Play session enter the production directory.
-- Venue roles remain attached to the venue. Only an explicit database grant
-- by the operator can designate a platform administrator.
create table public.tp_portal_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '' check (char_length(name)<=70),
  email text not null,
  role text not null default 'player' check (role in ('player','admin')),
  created_at timestamptz not null default now()
);
alter table public.tp_portal_accounts enable row level security;
revoke all on table public.tp_portal_accounts from public, anon, authenticated, service_role;
grant select,insert(user_id,name,email),update(name,email) on table public.tp_portal_accounts to service_role;
