-- 0401_lunch_choices.sql   (GW-155: the owner's switch for working through lunch)
--
-- A row with no employee is the store switch. A row with an employee is that
-- person's own choice. Rows are never edited or deleted. No rows means
-- everybody has a lunch break, which is how it works today, so running this
-- file changes nothing.
--
-- Idempotent. Service role only.

create table if not exists public.lunch_choices (
  id             uuid primary key default gen_random_uuid(),
  saved_seq      bigint generated always as identity,
  employee_id    uuid references public.employees(id),
  skips_lunch    boolean not null,
  from_day       date not null,
  signed_on      date,
  note           text not null,
  set_by         uuid not null,
  set_by_name    text not null,
  set_at         timestamptz not null default now(),
  constraint lunch_choices_note_chk check (length(btrim(note)) between 3 and 300),
  constraint lunch_choices_signed_chk check (signed_on is null or (employee_id is not null and skips_lunch))
);

create unique index if not exists lunch_choices_seq_idx on public.lunch_choices (saved_seq);
create index if not exists lunch_choices_employee_idx on public.lunch_choices (employee_id, saved_seq);

alter table public.lunch_choices enable row level security;
revoke all on table public.lunch_choices from public, anon, authenticated, service_role;
grant select, insert on table public.lunch_choices to service_role;
grant usage, select on sequence public.lunch_choices_saved_seq_seq to service_role;

comment on table public.lunch_choices is
  'GW-155 (0401): who works through lunch. employee_id null is the store switch. The last saved row whose from_day is on or before a day decides that day; no row means lunch breaks as normal. Both the store switch and the person must say yes (WAC 296-126-092; L&I policy ES.C.6.1 question 8). Never edited or deleted. Service role only.';

select 'the switch is off' as check_name, not exists (select 1 from public.lunch_choices where employee_id is null and skips_lunch) as ok
union all
select 'nobody is marked as skipping lunch', not exists (select 1 from public.lunch_choices where skips_lunch)
union all
select 'row security is on', (select relrowsecurity from pg_class where oid = 'public.lunch_choices'::regclass);
