-- Applied on the hosted project as 20261225155305. Follows the erasure ledger.
-- Only closing a general privacy request creates this minimal receipt.
-- Erasure has its own verified workflow. Regular help requests are excluded.
create table tp_recovery.privacy_receipts (
  request_id uuid primary key,
  opened_at timestamptz not null,
  finished_at timestamptz not null default now(),
  outcome text not null check (outcome in ('resolved','withdrawn'))
);
create index tp_privacy_expiry on tp_recovery.privacy_receipts(finished_at);
alter table tp_recovery.privacy_receipts enable row level security;
revoke all on tp_recovery.privacy_receipts from public,anon,authenticated,service_role;

create function tp_recovery.close_privacy_request() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into tp_recovery.privacy_receipts(request_id,opened_at,outcome)
  values(new.id,new.created_at,new.state) on conflict(request_id) do nothing;
  return new;
end;
$$;
revoke all on function tp_recovery.close_privacy_request() from public,anon,authenticated,service_role;
create trigger tp_close_privacy_request after update of state on public.tp_support_requests
  for each row when (new.kind='privacy' and old.state in ('open','review') and new.state in ('resolved','withdrawn'))
  execute function tp_recovery.close_privacy_request();
select cron.schedule('tap-privacy-evidence-expiry','17 2 * * *',
  $job$delete from tp_recovery.privacy_receipts where finished_at < now() - interval '12 months'$job$);
