-- Optional sports profiles and community activity. No booking, price or role migration.
create table public.tp_club (
  id smallint primary key check (id=1),
  revision bigint not null default 1 check (revision>0),
  data jsonb not null check (jsonb_typeof(data)='object' and jsonb_typeof(data->'people')='array')
);
alter table public.tp_club enable row level security;
revoke all on public.tp_club from public, anon, authenticated, service_role;
grant select on public.tp_club to service_role;
insert into public.tp_club(id,data) values (1,'{"people":[],"attendance":[],"events":[],"claims":[],"rewards":[],"notifications":[],"league":{},"stasera":{},"studio":{}}');

-- Check the read versions again in the same transaction. The function can only
-- update Club data. Calendar edits always use the pre-existing venue adapter.
create or replace function public.tp_save_club(p_revision bigint,p_data jsonb,p_checks jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare item record;
begin
  if jsonb_typeof(p_checks) is distinct from 'object' or p_revision is null then return false; end if;
  for item in select key,value from jsonb_each_text(p_checks) order by key loop
    perform 1 from public.ca_venues where id=item.key and revision=item.value::bigint for share;
    if not found then return false; end if;
  end loop;
  update public.tp_club set data=p_data,revision=revision+1 where id=1 and revision=p_revision;
  return found;
end;
$$;
revoke all on function public.tp_save_club(bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.tp_save_club(bigint,jsonb,jsonb) to service_role;
