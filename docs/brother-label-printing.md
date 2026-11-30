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

## Direct printing through the shop Pi (D289)

Owner: "is it possible to have the back office set the settings for the size? ... I want to use the pi for this."

Label Studio now has a **Print on Brother** button. The back office draws each label at the Brother's own 300 dpi
grid and builds a Brother raster job (Brother "QL-1100/1110NWB/1115NWB Raster Command Reference",
https://download.brother.com/welcome/docp100366/cv_ql1100_eng_raster_100.pdf, and pklaus/brother_ql,
https://github.com/pklaus/brother_ql). The roll width, label length, cut mode and quality are commands *inside* the
job, so there is no paper size to choose anywhere. The job waits in `label_print_jobs`; the shop Pi
(`pi-agent/greenway_label_printer.py`) picks it up within ~3 seconds and sends it to the Brother on TCP port 9100,
then reports printed / failed back. The browser print dialog is still there as a fallback.

Extra settings this unlocks (Label Studio, saved per computer): cut after each label / every N labels / once at the end
/ no cut, best-quality mode, 600 dpi lengthwise (sharper small text and barcodes on continuous tape), a test label, and a
live status badge (what roll is loaded, cover open, out of labels). A job for the wrong roll is stopped before it
prints. Copies of the same label are sent once and repeated, so long runs stay small.

**QR size:** Label Studio -> layout -> "QR size" slider (Auto, or 30-100% of the biggest square that fits). If a size is
too small to scan at the printer's resolution, it grows itself to the smallest scannable size.

### Putting the agent on the Pi (no git clone)

The Pi never needs the repo. Exactly like the receipt printer (`/printer/install-printer.sh`), the website serves the
two files the Pi needs from `public/label-printer/`, and one command downloads, checks and installs them:

```
curl -fsSL https://greenwaywebsite1.vercel.app/label-printer/install-label-printer.sh | sudo bash -s -- \
  --site https://greenwaywebsite1.vercel.app --token TOKEN-FROM-EQUIPMENT-LABEL-PRINTER
```

Re-run the same command to upgrade. `--uninstall` removes it. `--printer-ip 192.168.x.y` is optional. Use the
vercel.app address: the main domain is behind a security gateway the Pi can't pass. Useful commands on the Pi:
`journalctl -u greenway-label-printer -f`, `sudo greenway-label-printer status`, `sudo greenway-label-printer find`.

### Setup checklist

1. Run migration 0373 (docs/MIGRATIONS_TO_RUN.md).
2. Back office -> Equipment -> Label Printer -> **Make token**, and enter the Brother's IP (hold the Brother's
   Wi-Fi/feed button or print its settings report to see it). Give it a fixed address with a DHCP reservation in the
   router so it never moves. Leave it blank and the Pi will look for the Brother by itself.
3. On the Pi, run the install command above (it shows the token-filled line on the Equipment page).
4. Label Studio -> **Test label**. The status badge should say "Ready, 62 mm continuous tape loaded" (or whatever roll).

### Troubleshooting

- "Pi offline": the agent isn't polling. On the Pi: `journalctl -u greenway-label-printer -n 50`.
- "Printer not answering": wrong IP, Brother asleep/off, or on a different Wi-Fi. `sudo greenway-label-printer find`.
- "Wrong roll": the loaded roll doesn't match the label stock picked in Label Studio. Change one or the other.
- Job stuck "queued": the Pi is off or can't reach the internet. It prints as soon as it's back (jobs never vanish;
  cancel or retry them on Equipment -> Label Printer).

## QR Label Studio (D290)

Admin -> QR Label Studio (`/admin/labels/qr-studio`, also a tab on Equipment). Permission: `inventory.manage`.
A free-form designer for your own QR labels, printed through the same direct path as above (or the browser dialog).

What it does:
- **QR content**: website (with UTM tracking), phone, text message, email, map, Wi-Fi, contact card, plain text.
- **Styles**: 12 dot shapes (classic, rounded, dots, liquid, diamonds, stars, pot leaves, hearts, crosses, hexagons,
  vertical/horizontal bars), 6 eye frames, 7 eye centres, shape size, 10 one-click looks.
- **Logo in the middle**: modules are knocked out (not covered) and error correction is forced to H (30% repair,
  ISO/IEC 18004 table 13). **Logo behind**: the QR has no background; the logo prints pale (tone slider), every light
  module keeps a small white centre (the "halftone QR" idea, Chu et al., SIGGRAPH Asia 2013) because decoders sample
  module centres, and an optional white halo outlines each dot.
- **Scan-safe structure**: finder eyes and alignment patterns (ISO/IEC 18004 Annex E positions) are always drawn
  solid; fancy eye centres sit on a solid 3x3 core. Quiet zone default 4 modules (the spec value).
- **Text**: any number of text boxes, each with its own rotation (drag the round handle, 0/90/180/270 buttons or
  +/-15 deg), arc bend, 7 fonts, bold/italic/caps, letter spacing, line height, shrink-to-fit, white-on-black.
- Pictures (white background removed automatically, optional crisp black-and-white), boxes, circles, lines, Code 128.
- Drag/resize/rotate on the canvas, arrow-key nudges, snap grid, align to the printable area, layers, lock/hide,
  undo/redo, duplicate.
- **Printer dots view**: the exact 300 dpi black/white image the Brother will print. **Halftone print** turns greys
  into a 4x4 ordered-dither screen (Bayer) instead of a hard cut-off.
- **Live scan check**: every QR is decoded from the printer-dot image with jsQR (a ZXing port), then again smaller and
  blurred, and graded Excellent / Good / Fair / Fails. **Make it scan** tries the gentlest fixes first and keeps the
  first one that reads. Printing a failing code needs an explicit "I tested it with my phone".
- **Batch**: numbered labels (`{n}` with start/step/digits) or one label per pasted row (`{data}`, `{col1}`..`{col5}`,
  tab or `|` separated), plus `{date}`, in text, QR content and barcodes. Up to 200 different labels per run.
- Pixel-perfect checks: module size in mil and printer dots per module (10 mil minimum, 15+ recommended).
- Downloads: label PNG (300 dpi) / SVG, and the QR alone as a transparent PNG (2048 px) or SVG, in screen colours and
  gradients.
- Saved designs live in this browser (no database table); export/import `.gwqr.json` files to back up or move them.

Always test-scan one printed label with a phone before printing a big batch.
