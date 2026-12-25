-- Requests are handled by the service and the verified portal director only.
create table public.tp_support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.tp_portal_accounts(user_id) on delete cascade,
  kind text not null check (kind in ('help','privacy','delete')),
  body text not null check (char_length(body)<=1000),
  state text not null default 'open' check (state in ('open','review','resolved','withdrawn')),
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now(),
  reply text not null default '' check (char_length(reply)<=1000)
);
create unique index tp_support_active on public.tp_support_requests(user_id,kind) where state in ('open','review');
create index tp_support_recent on public.tp_support_requests(user_id,created_at desc);
create index tp_support_queue on public.tp_support_requests(state,created_at);
alter table public.tp_support_requests enable row level security;
revoke all on public.tp_support_requests from public,anon,authenticated,service_role;
grant select,insert(user_id,kind,body),update(state,changed_at,reply) on public.tp_support_requests to service_role;
