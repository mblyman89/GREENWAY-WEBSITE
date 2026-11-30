# CV-ML: lines Cultivera left out of a rebuilt manifest (Ceres ORD-44778)

## Owner request (verbatim, standing rule 1)

> I need your help solving an error made by cultivera before we migrated from them to my new system. I have an invoice, manifest and json to give you that needs to be entered into the system so we can sell them. I need you to login to my supabase account as a read only user, find the invoice and the two or so products that are in our system so you can help me add the ones that are not in our system. please clone the repo, read agents.md, it is your standing rules you will follow when building. then recon the relevant code sections to familiarize yourself with the system. then go to supabase.com login page and then stop, I will log you in, then let you get to work. please follow the standing rules. thank you. https://files.cultivera.com/435553542D5753363133/Interop/26/39/J0S4J1YS385ESH3K/Cultivera_ORD-44778_413541.json I will adjust the quantities after you get all missing lots into our system. make sure this wont break ccrs upload, or wont cause problems from this.

> you are in, please continue. I have another agent working, so please finish all tasks, push out of the sandbox to keep it safe, then wait to merge until I tell you it is safe to do so. follow the standing rules. thank you.

> please continue. follow the standing rules. thank you.

## What was measured (production, read-only, 2026-11-30)

The delivery is Ceres (license 435011) transfer `00005187025265601`, order ORD-44778, invoice OrderReport-45179: 9 lines, $1,124.04.

The rebuilt manifest is `inbound_manifests` `41162bde-cfae-4020-8489-c22814e4132c`:

- kind `cultivera-reconstructed`, status accepted, accepted 2026-10-12.
- `raw_payload.barcodes` holds 2 barcodes, and `raw_payload.other_lines` = 7.
- So Cultivera's POS export had only 2 of the 9 lines.

On the manifest (from the POS export):

| Barcode | Product | Received | On hand | Document says |
|---|---|---|---|---|
| 00005117601314288 | Ceres Balls Indica Malt Balls 3oz | 12 | 9 | 12 |
| 00005117601324379 | Satori chews assorted 20pk | 23 | 16 | **36** (not changed; shown as a warning) |

Missing: no lot exists anywhere for these 7, and no order line sold one.

- 00005117601123947 Chocolope cart
- 00005117601113993 Mac Killer
- 00005117601224048 Moroccan Peaches
- 00005117601214035 Orange Bubble Gum
- 00005117601224174 Phat Gary
- 00005117601214137 Gumi
- 00005117601224217 The WOAH

The CCRS ledger (`ccrs_filed_entities`) holds all 9 barcodes:

- Each is an Inventory row in state `seed` (source `seed:2026-11-17-delivery`), with a filed Product and filed name. Cultivera filed them with the LCB.
- CCRS shows Phat Gary at QoH 7 (Cultivera sold 1 of 8).

## Why a new tool (the existing ones cannot)

- "Create the missing lots" on the reconcile page re-runs the POS import's lot step. These 7 lines were never in the POS export, so it cannot make them.
- Receiving would treat them as a new delivery. That means an InventoryTransfer, plus Insert rows CCRS would refuse: an External Identifier "must be unique for each row" [G L0219-L0221], and CCRS answers a second Insert with `Duplicate External Identifier` (bible Part 04 §H #3).

## What it does

The page is `/admin/menu-imports/missing-lines`. It is linked from the "Moved from Cultivera" banner on a rebuilt manifest. Steps:

1. The manager picks the rebuilt manifest by number.
2. They give the vendor's WCIA transfer link (or paste the JSON). It is kept in private `pos-raw` storage under `missing-lines/<manifest>/<sha256>.json`.
3. A preview shows every line, what CCRS holds, and the outcome. The preview writes nothing.
4. Apply re-plans on the server from the kept document. It refuses unless the plan matches the previewed one exactly (digest, including the manifest's `updated_at`). Then it writes:
   - the lab results that are not yet on file;
   - the manifest lineage, with a compare-and-set on `updated_at`: `raw_payload.added_barcodes` plus an `added_lines` log entry (document sha, link, external id), and `accepted_lot_count` recounted;
   - all new lots in one insert;
   - a manifest timeline event;
   - an audit row (`cultivera_missing_lines.applied` / `.refused`).

Each added lot mirrors its migrated siblings on the same manifest:

- status `active`, no disposition;
- received = on hand = the document's quantity;
- received date = the Pacific day the manifest was accepted (2026-10-12), source `manifest`;
- the same brand and vendor;
- no "receive" adjustment (opening inventory; drift = received + adjustments - sold + voided).

It also carries what delivery intake writes from a WCIA file:

- lab result, expiry, unit cost;
- vendor inventory id (source `wcia_json`).

### CCRS safety

- `ccrs_inventory_external_id` is the vendor's barcode byte for byte. The ledger already holds it, so the next Inventory.csv routes it as an **Update** under the filed product name (`resolveProductName`). It is never an Insert, and no new id is minted.
- The note starts with `MIGRATION_MARKER`, so the lot counts as "via Cultivera". The InventoryTransfer builder skips it because the transfer was Cultivera's. No transfer row is made.
- Quantities after the owner's adjustments travel as ordinary InventoryAdjustment rows, the same as for any migrated lot.

### Refusals (never a guess)

The tool refuses when:

- the manifest is not a rebuilt Cultivera manifest, is not accepted, or has no vendor;
- the document is not a WCIA transfer, is not addressed to 413541, or is for another manifest number;
- a barcode already has a lot anywhere;
- CCRS does not hold the barcode with a named, filed product;
- the CCRS ledger cannot be read;
- a line is a sample, has no positive quantity or no cost, or its lab result FAILED;
- a barcode appears on two lines;
- the received date is unknown or in the future;
- the lots on the manifest carry more than one brand;
- anything changed since the preview.

### Re-home and rollback

- Added barcodes are kept in `added_barcodes`, never in `barcodes` (the export lineage). The re-home rollback moves only `barcodes` lots, so it leaves them alone.
- The re-home planner treats an added lot as home (`isAddedLineLot`): it is never moved and never refused as "foreign".
- "Remove the added lots" deletes only an added lot that is still active, with on hand = received, nothing held, and nothing referring to it. It checks every table that refers to a lot id, sales, and our CCRS file rows. Each delete is guarded.

## Expected result for ORD-44778 (verified against the real document with the production facts)

- 7 to add, 2 already here: 84 units, $756.00 at cost, received 2026-10-12, unit `ea`.
- One warning: the chew line, received 23 by us vs 36 on the document. It is not changed.
- Lab WA-260617-064 is reused (already on file); 6 lab results are new.

## After it is applied (owner)

- Adjust any quantity from the lot page. Phat Gary: CCRS holds QoH 7, while the document says 8.
- The 7 lots have no menu card yet. They sell through "Fix later" at the register until onboarded in Product Onboarding.
- The go / no-go reconcile page will list them as 7 `extra_lot` lines: on our side, not in Cultivera's file. Explain them with a note, e.g. "Added from the vendor's WCIA document (CV-ML); Cultivera's export left them out".

## Wider gap (not changed here)

459 rebuilt manifests carry `other_lines` (9,343 lines in total). The same tool works on each of them, one manifest and one vendor document at a time.
