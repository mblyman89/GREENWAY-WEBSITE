# Brother QL-1110NWBC label printing (D288)

> Owner (D288, verbatim in `docs/sop-program/00-OWNER-REQUEST-VERBATIM.md`): switch the label maker from the
> Rollo to the Brother QL-1110NWBC; mostly 2.4″ × 100′ continuous rolls, all other sizes available, continuous
> and pre-cut; mostly QR codes for products whose code is missing or damaged; works on Mac and Windows.
> The Rollo X1040 is decommissioned and all Rollo logic was removed (the old `docs/rollo-label-printing.md` is gone).

## How it connects

Brother publishes no cloud print API for the QL-1110NWB, so we print the way the D177/D191/D196 Label Studio has
always printed: the browser builds a page **exactly the label's size** (`@page { size: W H; margin: 0 }`) and the
operating system's **Brother driver** prints it. Per-device calibration (nudge / scale / turn) stays in localStorage.

## Printer facts (sources)

| Fact | Value | Source |
|---|---|---|
| Resolution | 300 dpi | [Brother product page](https://www.brother-usa.com/p/thermal-printers-labelers/QL1110NWB) |
| Max label width | 4.09″ (103.6 mm) | same |
| Unprintable side strip | 1.5 mm each side on most tapes; 1.9 mm (54 mm tape), 1.0 mm (103.6 mm tape), DK-1247 1 mm | [Raster command reference](https://download.brother.com/welcome/docp100366/cv_ql1100_eng_raster_100.pdf) |
| Continuous feed margin | 3 mm minimum at each end; length 25.4 mm – 3000 mm | same |
| Die-cut end margin | 3 mm (4×6 6.1 mm, 4×2 3.05 mm, DK-1247 5 mm); round 2–3 mm | same |
| Cut setting | Continuous: "Cut Every" ticked; die-cut: cleared. Mac: "Cut at end of job" | [User guide](https://download.brother.com/welcome/docp100364/ql-1110nwb_use_ug_03.pdf) |
| DK roll sizes | DK-22xx continuous / DK-1xxx die-cut | [DK finder](https://www.ptouchdirect.com/ptouch/brother-dk-label-finder.html), [DK chart](https://docs.rs-online.com/8edb/0900766b8168e05e.pdf) |

The QL-1110NWB prints black only; DK-2251 (black/red) prints black on it.

## What Label Studio does

- Printer profile `brother-ql1110nwb` (generic 300/203 dpi profiles remain). Retired ids (`rollo-x1040`,
  `rollo-*` stock) fall back to the Brother defaults when prefs or saved designs are read.
- Size tabs: **Continuous roll** (15 DK continuous rolls, default DK-2205 62 mm / 2.4″; any length 1″–12″ via
  ids like `dk-2205-l2.5`, no schema change), **Die-cut** (DK-1209, 1201, 1208, 1204, 1203, 1221, 1202, 1234,
  1240, 1241, 1247, round 1219/1218/1207 and three driver-only sizes), **Custom**.
- Layout keeps text and codes inside Brother's unprintable strips; the 🎯 test label draws its border inside them.
- Defaults: lot labels `dk-2205-l2.5`, Other Inventory `dk-2205` (1.5″).
- Print Setup shows Brother one-time setup for the detected OS plus a Brother symptom list.

## One-time setup

**Mac:** install the Brother driver DMG from support.brother.com → System Settings → Printers → add the QL-1110NWB
with the **Brother** driver (not AirPrint) → load the roll. In Chrome press ⌥⌘P → Paper Size → Manage Custom
Sizes → + → the size Label Studio shows (e.g. "GW 62x38.1mm"), margins 0 → Finishing/Cut: "Cut at the end of
job" → save as a preset.

**Windows:** install the full driver package from support.brother.com → Printing preferences → Advanced →
Continuous Tape Format → Settings → New: width/length in mm as Label Studio shows, feed 3 mm. Continuous: tick
Cut Every; die-cut: clear it and pick the DK paper size. In Chrome's dialog pick that paper size, Margins None,
Scale 100%.
