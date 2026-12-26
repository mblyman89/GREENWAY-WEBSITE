-- Rollback for 0400_tip_switch.sql (GW-154).
--
-- Turns the switch off by saving an OFF row, and takes away the server's right
-- to save another. The history and the pay line columns are records and stay.
insert into public.payroll_tip_switch (tax_tips, from_payday, reason, set_by, set_by_name)
select false, date '2027-01-01', 'Turned off by the 0400 rollback', '00000000-0000-0000-0000-000000000000', 'Rollback'
where exists (select 1 from public.payroll_tip_switch where tax_tips);
revoke insert on table public.payroll_tip_switch from service_role;
