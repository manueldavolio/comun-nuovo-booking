-- One compare-and-set for both sides of a transfer, callable only by the server.
create function public.tp_save_pair(p_demo boolean,p_first jsonb,p_first_revision bigint,p_second jsonb,p_second_revision bigint)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  a text:=p_first->>'id';
  b text:=p_second->>'id';
  prev jsonb;
  dest jsonb;
  affected integer;
begin
  if p_demo is null or a is null or b is null or a=b or p_first_revision is null or p_second_revision is null then return false; end if;
  if p_demo then
    if a !~ '^tp-venue-d3e00000-0000-4000-8000-00000000000[123]$' or b !~ '^tp-venue-d3e00000-0000-4000-8000-00000000000[123]$' then return false; end if;
    perform id from public.tp_practice_venues where id in (a,b) order by id for update;
    select data into prev from public.tp_practice_venues where id=a and revision=p_first_revision;
    select data into dest from public.tp_practice_venues where id=b and revision=p_second_revision;
    if prev is null or dest is null or nullif(prev->>'networkName','') is null or prev->>'networkName' is distinct from dest->>'networkName'
       or prev->>'networkName' is distinct from p_first->>'networkName' or dest->>'networkName' is distinct from p_second->>'networkName' then return false; end if;
    update public.tp_practice_venues set revision=revision+1,data=case when id=a then p_first else p_second end
      where (id=a and revision=p_first_revision) or (id=b and revision=p_second_revision);
  else
    if a like 'tp-venue-d3e00000-0000-4000-8000-%' or b like 'tp-venue-d3e00000-0000-4000-8000-%' then return false; end if;
    perform id from public.ca_venues where id in (a,b) order by id for update;
    select data into prev from public.ca_venues where id=a and revision=p_first_revision and data @> '{"listed":true,"application":{"status":"approved"}}';
    select data into dest from public.ca_venues where id=b and revision=p_second_revision and data @> '{"listed":true,"application":{"status":"approved"}}';
    if prev is null or dest is null or prev->'members' is distinct from p_first->'members' or dest->'members' is distinct from p_second->'members'
       or not exists (select 1 from jsonb_array_elements(prev->'members') x join jsonb_array_elements(dest->'members') y
         on x->>'id'=y->>'id' where x->>'role'='owner' and y->>'role'='owner' and x->>'id' like 'tp-%') then return false; end if;
    update public.ca_venues set revision=revision+1,data=case when id=a then p_first else p_second end
      where (id=a and revision=p_first_revision) or (id=b and revision=p_second_revision);
  end if;
  get diagnostics affected=row_count;
  if affected<>2 then raise exception 'Network revisions changed'; end if;
  return true;
end;
$$;
revoke all on function public.tp_save_pair(boolean,jsonb,bigint,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.tp_save_pair(boolean,jsonb,bigint,jsonb,bigint) to service_role;
