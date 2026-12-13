# Register scan fixes — recon findings (2026-12-13, production DB, read-only)

## QR codes from the employee
| Employee said | Code | DB says |
|---|---|---|
| 420 sunflower oil cbg | 07825682862 | REAL: lot+CCRS id of "420 Bar-Topical-Daytime 1:1:1-500mg THC-500mg CBD-500mg CBG-50g" (Evergreen Herbal, 5 on hand, active). Name differs from employee's. |
| 420 sunflower oil cbn | 07825682877 | NOT FOUND anywhere. Nearest: 07825682762 = 420 Bar-Topical-Nighttime 1:1:1 CBN 50g (sold out). Likely new unreceived lot or typo. |
| Argo couture 4:1 cbc | 18825584578593467 | NOT FOUND anywhere |
| Argo couture 4:1 cbg | 18825672070775542 | NOT FOUND anywhere |
| Argo couture 1:4 thc | 18823537980231348 | REAL: "A.C. Topical Drops - 250mg THC 1000 CBD 1:4" (AGRO COUTURE, 37 on hand) |
| Argo couture 4:1 cbn | 18825672389818305 | NOT FOUND anywhere |
| Goodgood (6 products) | 603353555 | Not a lot code (producer UBI-like). Real Goodgood lot codes are 2036573988561xxxx etc. |
- No product named sunflower, no 4:1 CBC/CBG/CBN Agro Couture in lots or published menu.

## Duplicate barcodes (same code -> 2 different product keys)
- ~29 codes; e.g. MWAH gf43425805766534 (2 keys, 4 live lots), Slusheez, Fire Bros Silver Tier, Bacon's Buds, wa413287.* Gas Tank, MAJOR Shot 07825682919/23, BLAZE 07825683015, Wyld/DOHC elderberry.
- Today: buildBarcodeIndex POISONS them -> scan says nothing / falls to search silently.

## Expiry
- expires_on_source: null 2665, rule 888, manifest 774, owner 19.
- manifest expiry ALWAYS = COA expire date (774/774) (intake-parser: expires_on = lab.coa_expire_date). WCIA coa_expire_date is the COA's validity date, not product expiry.
- 41 lots have manifest expiry BEFORE received date (39 on hand). 16 Evergreen lots (coa_expire==coa_release) were auto-QUARANTINED by the expired-quarantine cron because of this false date.
- Vendors: Evergreen 16, Walden 17, Translucency 3, Buddies 3, Harmony 2.

## Lot counts
- 6 lots status sold_out but on_hand>0; 1 active with 0 (Cormorant GF35538705590419).
- Per product key: received + adjustments - completed sales vs on hand: 3210 balanced, 287 missing units, 292 extra units (of 3789).
