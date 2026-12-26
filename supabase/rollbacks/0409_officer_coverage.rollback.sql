-- Rollback for 0409_officer_coverage.sql (GW-101).
--
-- Goes back to charging everyone by saving a "covered" row, and takes away the
-- server's right to save another. The history and the pay line column are
-- records and stay.
insert into public.payroll_officer_coverage (covered, officer_ids, from_payday, answer_date, answer, set_by, set_by_name)
select true, '{}', date '2027-01-01', current_date, 'Set back by the 0409 rollback', '00000000-0000-0000-0000-000000000000', 'Rollback'
where exists (select 1 from public.payroll_officer_coverage where not covered);
revoke insert on table public.payroll_officer_coverage from service_role;
