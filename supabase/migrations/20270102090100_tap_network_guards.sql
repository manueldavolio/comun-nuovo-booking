-- Validate shared staff and carnet availability against the entire authorized
-- read set, even when only one venue changes. Lock in the same order as transfers.
create function public.tp_save_guarded(p_demo boolean,p_item jsonb,p_expected jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  target text:=p_item->>'id';
  expected_count integer;
  revision_ok boolean;
  found_count integer;
begin
  if p_demo is null or target is null or jsonb_typeof(p_expected) is distinct from 'object' or not p_expected ? target then return false; end if;
  select count(*) into expected_count from jsonb_object_keys(p_expected);
  if p_demo then
    if exists (select 1 from jsonb_object_keys(p_expected) k where k !~ '^tp-venue-d3e00000-0000-4000-8000-00000000000[123]$') then return false; end if;
    perform id from public.tp_practice_venues where p_expected ? id order by id for update;
    select count(*),bool_and((p_expected->>id)::bigint=revision and data->>'networkName'=p_item->>'networkName')
      into found_count,revision_ok from public.tp_practice_venues where p_expected ? id;
    if found_count<>expected_count or revision_ok is not true then return false; end if;
    update public.tp_practice_venues set revision=revision+1,data=p_item where id=target and revision=(p_expected->>target)::bigint;
  else
    if exists (select 1 from jsonb_object_keys(p_expected) k where k like 'tp-venue-d3e00000-0000-4000-8000-%') then return false; end if;
    perform id from public.ca_venues where p_expected ? id order by id for update;
    select count(*),bool_and((p_expected->>id)::bigint=revision and data @> '{"listed":true,"application":{"status":"approved"}}'
      and exists (select 1 from jsonb_array_elements(data->'members') x join jsonb_array_elements(p_item->'members') y on x->>'id'=y->>'id'
         where x->>'role'='owner' and y->>'role'='owner' and x->>'id' like 'tp-%'))
      into found_count,revision_ok from public.ca_venues where p_expected ? id;
    if found_count<>expected_count or revision_ok is not true then return false; end if;
    update public.ca_venues set revision=revision+1,data=p_item where id=target and revision=(p_expected->>target)::bigint and data->'members'=p_item->'members';
  end if;
  return found;
end;
$$;
revoke all on function public.tp_save_guarded(boolean,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.tp_save_guarded(boolean,jsonb,jsonb) to service_role;
