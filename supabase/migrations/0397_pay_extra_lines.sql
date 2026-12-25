-- 0397_pay_extra_lines.sql   (GW-102: bonuses and holiday pay on a paycheck)
--
-- One row per extra amount the owner adds to one person's paycheck. The pay run
-- adds it to gross, so every tax, the books and the W-2 see it. Rows are never
-- edited or deleted: a mistake is taken back with a reason, and stays readable.
--
-- Holiday pay carries its hours: Washington unemployment and paid family leave
-- reports count paid hours off (WAC 192-310-040(1)). Bonuses add none ((11)).
--
-- Idempotent. Service role only. Nothing existing is changed.

create table if not exists public.pay_extra_lines (
  id             uuid primary key default gen_random_uuid(),
  pay_period_id  uuid not null, -- the server checks it exists; no link, because this table is kept by every reset rule
  employee_id    uuid not null references public.employees(id) on delete restrict,
  kind           text not null,
  amount_cents   bigint not null,
  minutes        integer,
  note           text not null,
  entered_by     uuid not null,
  entered_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid,
  void_reason    text,
  constraint pay_extra_lines_kind_chk check (kind in ('gift_bonus', 'earned_bonus', 'holiday_pay')),
  constraint pay_extra_lines_amount_chk check (amount_cents between 1 and 10000000),
  constraint pay_extra_lines_minutes_chk check (
    (kind = 'holiday_pay' and minutes is not null and minutes between 1 and 6000)
    or (kind <> 'holiday_pay' and minutes is null)
  ),
  constraint pay_extra_lines_note_chk check (length(btrim(note)) between 3 and 300),
  constraint pay_extra_lines_void_chk check (
    (voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and length(btrim(coalesce(void_reason, ''))) >= 3)
  )
);

create index if not exists pay_extra_lines_period_idx on public.pay_extra_lines (pay_period_id, employee_id);

-- The same line twice in one payday is almost always a double press.
create unique index if not exists pay_extra_lines_no_double_idx
  on public.pay_extra_lines (pay_period_id, employee_id, kind, amount_cents, lower(btrim(note)))
  where voided_at is null;

alter table public.pay_extra_lines enable row level security;
revoke all on table public.pay_extra_lines from public, anon, authenticated, service_role;
grant select, insert on table public.pay_extra_lines to service_role;
grant update (voided_at, voided_by, void_reason) on table public.pay_extra_lines to service_role;

comment on table public.pay_extra_lines is
  'GW-102 (0397): bonuses and holiday pay added to a paycheck by the owner. Never edited or deleted; taken back with a reason. Service role only.';
comment on column public.pay_extra_lines.kind is
  'gift_bonus: not promised, not in the overtime rate (29 CFR 778.211). earned_bonus: promised or for the work, raises the overtime rate (29 CFR 778.209). holiday_pay: hours not worked, not in the overtime rate (29 CFR 778.218).';
