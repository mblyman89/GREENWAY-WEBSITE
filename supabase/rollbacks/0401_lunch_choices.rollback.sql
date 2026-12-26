-- Rollback for 0401_lunch_choices.sql (GW-155).
--
-- Turns the store switch off by saving an OFF row from the first day on
-- record, and takes away the server's right to save another. The history stays.
insert into public.lunch_choices (employee_id, skips_lunch, from_day, note, set_by, set_by_name)
select null, false, (select min(from_day) from public.lunch_choices), 'Turned off by the 0401 rollback', '00000000-0000-0000-0000-000000000000', 'Rollback'
where exists (select 1 from public.lunch_choices where employee_id is null and skips_lunch);
revoke insert on table public.lunch_choices from service_role;
