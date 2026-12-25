-- Internal Tap&Play login only. No mailbox, player identity or temporary password.
create table public.tp_operator_desks (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null unique check (venue_id = 'comun-nuovo'),
  login text not null unique check (login = 'bar.comunnuovo@tapandplay.it'),
  version integer not null default 1 check(version>0),
  secret_hash text,
  updated_at timestamptz not null default now(),
  changed_by text
);
create table public.tp_operator_sessions (
  token_hash text primary key,
  desk_id uuid not null references public.tp_operator_desks(id) on delete cascade,
  version integer not null,
  expires_at timestamptz not null
);
create index tp_operator_sessions_desk_idx on public.tp_operator_sessions(desk_id,version);
create index tp_operator_sessions_expiry_idx on public.tp_operator_sessions(expires_at);
alter table public.tp_operator_desks enable row level security;
alter table public.tp_operator_sessions enable row level security;
revoke all on public.tp_operator_desks,public.tp_operator_sessions from public,anon,authenticated,service_role;
grant select,update on public.tp_operator_desks to service_role;
grant select,insert,delete on public.tp_operator_sessions to service_role;
insert into public.tp_operator_desks(venue_id,login) values ('comun-nuovo','bar.comunnuovo@tapandplay.it');
