-- 0372_brother_label_printer.sql - D288
-- Owner: "I need your help changing the label maker from the rollo to this new one, Brother QL-1110NWBC ...
-- Remove all rollo logic and methods, it has been decommissioned."
-- Re-points the registered label printer PRN-LABEL-01 (seeded as the Rollo by 0061) at the Brother.
-- Data-only and idempotent. One UPDATE by asset tag, re-running changes nothing. No schema change.
update public.equipment_assets
set name = 'Label printer (QR / barcode labels)',
    manufacturer = 'Brother',
    model = 'QL-1110NWBC',
    notes = '300 dpi, DK labels up to 4.09in wide (DK-2205 2.4in continuous is the everyday roll, die-cut DK labels too). Prints from the browser print dialog through the Brother driver (Mac DMG or Windows package from support.brother.com), see docs/brother-label-printing.md. Replaced the Rollo X1040 (D288). Reprint only, not a CCRS tag.'
where asset_tag = 'PRN-LABEL-01'
  and (manufacturer is distinct from 'Brother' or model is distinct from 'QL-1110NWBC');
