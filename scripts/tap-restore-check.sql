-- Run as database owner after taking a new snapshot, then compare the counts.
-- New bookings between scheduled captures can otherwise make matches_current false.
begin isolation level repeatable read;
select tp_recovery.capture();
select tp_recovery.drill();
commit;
