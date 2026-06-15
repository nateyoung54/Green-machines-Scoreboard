/* ============================================================
   Green Machines KPI Scoreboard
   Flood-fill ("paint bucket") on the real facility map.
   Clicking a machine fills its interior — body + bar feeder —
   with color, bounded by the actual CAD lines.
   ============================================================ */

const MAP_W = 1072;
const MAP_H = 661;
const STORAGE_KEY = "greenMachinesState";

// Colors (RGB) used for the fills.
const GREEN = [22, 163, 74];
const AMBER = [224, 169, 46]; // gold/amber — "opportunity / not running"

// Pixels at or below this luminance are treated as CAD lines / label
// strokes and kept; anything lighter is "white" and gets filled.
const DARK_CORE = 150;
// Seed flood fill: a pixel is fillable interior if every channel is
// this light. Calibrated from the map (interiors are pure white).
const WHITE_MIN = 205;
// Safety cap so a seed fill that leaks through a gap rolls back
// instead of flooding the whole map.
const LEAK_CAP = 9000;

/* ------------------------------------------------------------
   Machine layout, traced from the facility map (map pixels).
   Each machine: body box + optional bar-feeder box. These drive
   both click hit-testing and where we drop flood-fill seeds.
   ------------------------------------------------------------ */
const machines = [
  { id: "M44", body: { x: 74, y: 138, w: 75, h: 93 } },
  { id: "M29", body: { x: 234, y: 101, w: 39, h: 83 }, feeder: { x: 244, y: 184, w: 16, h: 148 } },
  { id: "M25", body: { x: 323, y: 101, w: 40, h: 74 }, feeder: { x: 336, y: 175, w: 16, h: 172 } },
  { id: "M23", body: { x: 419, y: 101, w: 43, h: 74 }, feeder: { x: 432, y: 175, w: 16, h: 172 } },
  { id: "M33", body: { x: 511, y: 101, w: 41, h: 74 }, feeder: { x: 526, y: 175, w: 16, h: 172 } },
  { id: "M35", body: { x: 607, y: 101, w: 42, h: 74 }, feeder: { x: 622, y: 175, w: 16, h: 172 } },
  { id: "M37", body: { x: 698, y: 101, w: 49, h: 88 }, feeder: { x: 713, y: 189, w: 16, h: 159 } },
  { id: "M39", body: { x: 795, y: 101, w: 44, h: 74 }, feeder: { x: 810, y: 175, w: 16, h: 156 } },
  { id: "M41", body: { x: 894, y: 101, w: 29, h: 64 }, feeder: { x: 899, y: 165, w: 16, h: 166 } },
  { id: "M42", body: { x: 977, y: 100, w: 49, h: 77 }, feeder: { x: 996, y: 177, w: 16, h: 171 } },
  { id: "M28", body: { x: 5, y: 357, w: 74, h: 69 } },
  { id: "M30", body: { x: 177, y: 347, w: 42, h: 77 }, feeder: { x: 184, y: 177, w: 16, h: 170 } },
  { id: "M27", body: { x: 278, y: 348, w: 42, h: 75 }, feeder: { x: 277, y: 177, w: 16, h: 170 } },
  { id: "M17", body: { x: 366, y: 348, w: 43, h: 75 }, feeder: { x: 371, y: 177, w: 16, h: 170 } },
  { id: "M32", body: { x: 456, y: 348, w: 34, h: 75 }, feeder: { x: 462, y: 178, w: 16, h: 169 } },
  { id: "M34", body: { x: 548, y: 348, w: 42, h: 76 }, feeder: { x: 558, y: 177, w: 16, h: 170 } },
  { id: "M36", body: { x: 647, y: 348, w: 43, h: 76 }, feeder: { x: 654, y: 177, w: 16, h: 170 } },
  { id: "M38", body: { x: 724, y: 348, w: 58, h: 91 }, feeder: { x: 738, y: 189, w: 15, h: 160 } },
  { id: "M40", body: { x: 834, y: 363, w: 44, h: 78 }, feeder: { x: 838, y: 194, w: 16, h: 168 } },
  { id: "M43", body: { x: 919, y: 347, w: 51, h: 79 }, feeder: { x: 931, y: 177, w: 16, h: 170 } },
  { id: "M31", body: { x: 1020, y: 348, w: 52, h: 74 }, feeder: { x: 1032, y: 177, w: 16, h: 170 } },
  { id: "M22", body: { x: 0, y: 516, w: 73, h: 70 } },
  { id: "M26", body: { x: 153, y: 581, w: 54, h: 80 } },
  { id: "M20", body: { x: 251, y: 581, w: 54, h: 80 } },
  { id: "M16", body: { x: 349, y: 581, w: 55, h: 80 } }, // was M24, renumbered
  { id: "M7", body: { x: 461, y: 572, w: 54, h: 49 } },
  { id: "M6", body: { x: 558, y: 572, w: 55, h: 49 } },
];

const TOTAL = machines.length;

// For each machine, precompute (a) seed points for the main interior
// flood fill and (b) the bounding rect used to mop up enclosed pockets.
function seedsFor(m) {
  const seeds = [];
  const b = m.body;
  [0.3, 0.5, 0.7].forEach((fx) => {
    [0.28, 0.72].forEach((fy) => {
      seeds.push([Math.round(b.x + b.w * fx), Math.round(b.y + b.h * fy)]);
    });
  });
  if (m.feeder) {
    const f = m.feeder;
    const cx = Math.round(f.x + f.w / 2);
    for (let y = f.y + 6; y < f.y + f.h - 4; y += 16) {
      seeds.push([cx, Math.round(y)]);
    }
  }
  return seeds;
}

machines.forEach((m) => {
  m.seeds = seedsFor(m);
  const b = m.body;
  let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  if (m.feeder) {
    const f = m.feeder;
    x0 = Math.min(x0, f.x);
    y0 = Math.min(y0, f.y);
    x1 = Math.max(x1, f.x + f.w);
    y1 = Math.max(y1, f.y + f.h);
  }
  m.rect = { x: x0 - 1, y: y0 - 1, w: x1 - x0 + 2, h: y1 - y0 + 2 };
});

/* ---------- elements ---------- */

const canvas = document.querySelector("#mapCanvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });

const runningCount = document.querySelector("#runningCount");
const targetCount = document.querySelector("#targetCount");
const percentLine = document.querySelector("#percentLine");
const progressFill = document.querySelector("#progressFill");
const weekLine = document.querySelector("#weekLine");
const footerRight = document.querySelector("#footerRight");

const weekInput = document.querySelector("#weekInput");
const countInput = document.querySelector("#countInput");
const applyCount = document.querySelector("#applyCount");
const resetBtn = document.querySelector("#resetBtn");
const allGreenBtn = document.querySelector("#allGreenBtn");
const printBtn = document.querySelector("#printBtn");

let greenSet = new Set();
let weekDate = "";
let baseImage = null; // pristine map, redrawn before every repaint

targetCount.textContent = String(TOTAL);
countInput.max = String(TOTAL);

/* ------------------------------------------------------------
   Seed flood fill: fills the connected near-white interior from
   each seed. Rolls back if it leaks past LEAK_CAP. This lays down
   the solid body + feeder color reliably (handles connector stubs
   etc., since it works outward from inside).
   ------------------------------------------------------------ */
function floodFill(data, sx, sy, [r, g, b]) {
  const idx = (x, y) => (y * MAP_W + x) * 4;
  const start = idx(sx, sy);
  if (
    data[start] < WHITE_MIN ||
    data[start + 1] < WHITE_MIN ||
    data[start + 2] < WHITE_MIN
  ) {
    return;
  }

  const stack = [sx, sy];
  const filled = [];
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
    const i = idx(x, y);
    if (data[i] < WHITE_MIN || data[i + 1] < WHITE_MIN || data[i + 2] < WHITE_MIN) {
      continue;
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
    filled.push(i);
    if (filled.length > LEAK_CAP) {
      filled.forEach((p) => {
        data[p] = 255;
        data[p + 1] = 255;
        data[p + 2] = 255;
        data[p + 3] = 255;
      });
      return;
    }
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
}

/* ------------------------------------------------------------
   Fill every enclosed light region inside a machine's rectangle.
   A pixel is "white" (fillable) if it is lighter than DARK_CORE
   and not already a fill color. We flood inward from the rect's
   border to mark the outside background, then color every white
   pixel the border could NOT reach. That captures the interior,
   the digit counters, and the feeder compartments in one shot,
   while leaving the dark CAD lines and label strokes intact.
   ------------------------------------------------------------ */
function isWhite(data, gx, gy) {
  const i = (gy * MAP_W + gx) * 4;
  const r = data[i], g = data[i + 1], b = data[i + 2];
  if (r === GREEN[0] && g === GREEN[1] && b === GREEN[2]) return false;
  if (r === AMBER[0] && g === AMBER[1] && b === AMBER[2]) return false;
  return 0.3 * r + 0.59 * g + 0.11 * b > DARK_CORE;
}

function fillEnclosed(data, rect, [cr, cg, cb]) {
  const rx = Math.max(0, rect.x);
  const ry = Math.max(0, rect.y);
  const w = Math.min(MAP_W - rx, rect.w);
  const h = Math.min(MAP_H - ry, rect.h);
  if (w <= 0 || h <= 0) return;

  const exterior = new Uint8Array(w * h);
  const stack = [];

  const seed = (lx, ly) => {
    const li = ly * w + lx;
    if (!exterior[li] && isWhite(data, rx + lx, ry + ly)) {
      exterior[li] = 1;
      stack.push(lx, ly);
    }
  };

  for (let lx = 0; lx < w; lx++) { seed(lx, 0); seed(lx, h - 1); }
  for (let ly = 0; ly < h; ly++) { seed(0, ly); seed(w - 1, ly); }

  while (stack.length) {
    const ly = stack.pop();
    const lx = stack.pop();
    if (lx > 0) seed(lx - 1, ly);
    if (lx < w - 1) seed(lx + 1, ly);
    if (ly > 0) seed(lx, ly - 1);
    if (ly < h - 1) seed(lx, ly + 1);
  }

  for (let ly = 0; ly < h; ly++) {
    for (let lx = 0; lx < w; lx++) {
      if (exterior[ly * w + lx]) continue;
      const gx = rx + lx, gy = ry + ly;
      if (!isWhite(data, gx, gy)) continue;
      const i = (gy * MAP_W + gx) * 4;
      data[i] = cr;
      data[i + 1] = cg;
      data[i + 2] = cb;
      data[i + 3] = 255;
    }
  }
}

/* ---------- repaint everything ---------- */

function repaint() {
  if (!baseImage) return;

  ctx.clearRect(0, 0, MAP_W, MAP_H);
  ctx.drawImage(baseImage, 0, 0, MAP_W, MAP_H);

  const img = ctx.getImageData(0, 0, MAP_W, MAP_H);
  const data = img.data;

  machines.forEach((m) => {
    const color = greenSet.has(m.id) ? GREEN : AMBER;
    // 1) Lay down the solid interior from inside.
    m.seeds.forEach(([x, y]) => floodFill(data, x, y, color));
    // 2) Mop up enclosed pockets (digit counters, feeder compartments)
    //    that the seeds couldn't reach across the strokes.
    fillEnclosed(data, m.rect, color);
  });

  ctx.putImageData(img, 0, 0);
  updateReadout();
}

function updateReadout() {
  const count = greenSet.size;
  const pct = TOTAL ? Math.round((count / TOTAL) * 100) : 0;
  runningCount.textContent = String(count);
  percentLine.textContent = `${pct}% green`;
  progressFill.style.width = `${pct}%`;
  countInput.value = String(count);
}

/* ---------- click hit-testing ---------- */

function inRect(px, py, r, pad = 4) {
  return (
    px >= r.x - pad &&
    px <= r.x + r.w + pad &&
    py >= r.y - pad &&
    py <= r.y + r.h + pad
  );
}

function machineAt(px, py) {
  // Prefer the smallest matching box so tight neighbors resolve well.
  let best = null;
  let bestArea = Infinity;
  machines.forEach((m) => {
    const hit = inRect(px, py, m.body) || (m.feeder && inRect(px, py, m.feeder));
    if (!hit) return;
    const area = m.body.w * m.body.h;
    if (area < bestArea) {
      best = m;
      bestArea = area;
    }
  });
  return best;
}

canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  const px = Math.round(((e.clientX - rect.left) / rect.width) * MAP_W);
  const py = Math.round(((e.clientY - rect.top) / rect.height) * MAP_H);
  const m = machineAt(px, py);
  if (!m) return;
  toggleMachine(m.id);
});

/* ---------- state changes ---------- */

function toggleMachine(id) {
  if (greenSet.has(id)) greenSet.delete(id);
  else greenSet.add(id);
  repaint();
  save();
}

function setCount(n) {
  const count = Math.min(Math.max(Math.trunc(Number(n) || 0), 0), TOTAL);
  greenSet = new Set(machines.slice(0, count).map((m) => m.id));
  repaint();
  save();
}

function setAll(green) {
  greenSet = green ? new Set(machines.map((m) => m.id)) : new Set();
  repaint();
  save();
}

/* ---------- week label ---------- */

function setWeek(isoDate) {
  weekDate = isoDate || "";
  weekInput.value = weekDate;
  if (weekDate) {
    const [y, m, d] = weekDate.split("-").map(Number);
    const formatted = new Intl.DateTimeFormat("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(new Date(y, m - 1, d));
    weekLine.textContent = `Week of ${formatted}`;
  } else {
    weekLine.textContent = "Week of —";
  }
  save();
}

function defaultWeek() {
  const now = new Date();
  const diff = (now.getDay() + 6) % 7; // days since Monday
  now.setDate(now.getDate() - diff);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/* ---------- persistence ---------- */

function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ green: [...greenSet], week: weekDate })
    );
  } catch {
    /* storage may be unavailable */
  }
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function stampFooter() {
  const now = new Date();
  footerRight.textContent = `Generated ${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(now)}`;
}

/* ---------- wiring ---------- */

applyCount.addEventListener("click", () => setCount(countInput.value));
countInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") setCount(countInput.value);
});
resetBtn.addEventListener("click", () => setAll(false));
allGreenBtn.addEventListener("click", () => setAll(true));
printBtn.addEventListener("click", () => window.print());
weekInput.addEventListener("change", () => setWeek(weekInput.value));

/* ---------- init ---------- */

function init() {
  const saved = load();
  if (saved?.green) {
    const known = new Set(machines.map((m) => m.id));
    greenSet = new Set(saved.green.filter((id) => known.has(id)));
  }
  setWeek(saved?.week || defaultWeek());
  stampFooter();

  baseImage = new Image();
  baseImage.onload = repaint;
  baseImage.src = MAP_DATA_URL;
}

init();
