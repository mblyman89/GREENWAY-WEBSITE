-- ============================================================================
-- 0379 - WA QUARTERLY: FIGURES ENTERED FOR COMPARISON  (WA1)
--
-- WHY. Owner: "add in Washington state forms, l&I, esd, pfml, and wa cares,
-- comparisons." The four WA returns are computed by buildWaQuarter. This keeps
-- what Sage's quarterly reports (source 'sage') or the filed EAMS / Paid Leave /
-- L&I confirmations (source 'filed') said, so /admin/books/wa-quarterly can lay
-- them beside the computed return. Same shape and rules as 0367 (Sage pay
-- comparison): comparison only - never a filing, journal or pay record.
-- Service role only; the app writes behind books access and audits every save.
-- ============================================================================

create table if not exists public.wa_quarter_comparisons (
  tax_year    int  not null,
  quarter     int  not null,
  source      text not null,
  figures     jsonb not null default '{}'::jsonb,
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  primary key (tax_year, quarter, source),
  constraint wa_quarter_comparisons_year_chk check (tax_year between 2020 and 2100),
  constraint wa_quarter_comparisons_quarter_chk check (quarter between 1 and 4),
  constraint wa_quarter_comparisons_source_chk check (source in ('sage', 'filed')),
  constraint wa_quarter_comparisons_figures_obj_chk check (jsonb_typeof(figures) = 'object')
);

alter table public.wa_quarter_comparisons enable row level security;
revoke all on table public.wa_quarter_comparisons from public, anon, authenticated;
grant select, insert, update, delete on table public.wa_quarter_comparisons to service_role;

comment on table public.wa_quarter_comparisons is
  'WA1 (0379): WA quarterly figures (ESD, Paid Leave, WA Cares, L&I) typed from Sage or the filed confirmations, compared with buildWaQuarter. Comparison only. Service role only.';
comment on column public.wa_quarter_comparisons.figures is
  'Object: WA_COMPARE_FIELDS key (src/lib/payroll/wa-compare-core.ts) -> integer cents (counts for hours/headcount). CONSUMER: /admin/books/wa-quarterly only.';
