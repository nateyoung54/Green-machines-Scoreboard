# Green Machines KPI Scoreboard

A printable weekly scoreboard that shows how many machines are "green" (running)
by filling them in on the real facility map. The rest are flagged as
**Opportunity**.

## Open it

Double-click `index.html` (opens in your browser). No install, no server.

## Make this week's board

1. **Week of** — pick the week's date (defaults to this Monday).
2. Mark which machines are green, either way:
   - **Click any machine** on the map to toggle it Green ↔ Opportunity, or
   - Type a number in **Set green count** and click **Fill** to turn the first
     N machines green at once, then fine-tune by clicking.
3. The big KPI number, the percentage, and the progress bar update live.
4. Click **Print board** (or Ctrl+P) and print. The control bar is hidden on
   the printout — you get a clean landscape sheet for the board.

Your selections and the week date are saved in the browser, so the board is
still there next time you open the page.

## What shows on the map

- This is your **real facility map**. Each machine is colored in with a
  flood fill ("paint bucket") that stays inside the actual CAD lines, so the
  machine outlines and printed labels still show through.
- **Green machines** fill green — the whole machine *and* its bar feeder.
- **Opportunity machines** fill light amber.
- A legend and the running count / percentage sit in the header.

## How it works (the "fill" tool)

The map is drawn on an HTML canvas. Clicking a machine drops the color into its
interior with a flood fill that stops at the surrounding lines — the same idea
as the paint-bucket tool in MS Paint / Paint.NET / GIMP, but wired to count
machines and toggle on/off.

## Setup notes

- Total machines: 27 (`M44`, `M29` … `M16`). The old bottom-right VMCs (M16 and
  the untracked M4) were removed, and the former M24 was renumbered to M16.
- The real map is embedded as a data URL in `map-data.js` so the canvas fill
  works straight from `file://` (no server, no browser security warnings).
- Machine positions are in `app.js` (`machines` array), in map pixels on the
  1072 × 661 image. Each entry has a `body` box and optional `feeder` box; these
  drive click hit-testing and where fill seeds are dropped.
- Tuning knobs in `app.js`: `WHITE_MIN` (how light a pixel must be to count as
  fillable interior) and `LEAK_CAP` (auto-rollback if a fill leaks through a gap
  in the lines).
- No database; state lives in your browser's local storage.

## Print tips

- The board is sized for **Tabloid (11 × 17 in), landscape** — the whole sheet
  is one page. In the print dialog, pick **Tabloid** paper if it isn't already
  the default, and **Landscape**.
- Print in **color** and enable "Background graphics" if your browser asks, so
  the green/amber fills come through.
- To change the paper size, edit the `@page` rule in `styles.css` (e.g.
  `size: letter landscape;`) and the `#mapCanvas { max-height }` in the same
  `@media print` block so the map still fits one page.
