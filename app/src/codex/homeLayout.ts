/**
 * Where the home page's specimens stand: every drawing at one true scale (pixels per
 * ångström, the unit the ink drawings are measured in), so a big machine really looks that
 * much bigger than a small protein. Two arrangements of the same drawings: a cloud packed
 * round its biggest specimens, and shelves, one course unit after another.
 */

export interface Specimen {
  id: string;
  /** The drawing's width and height, in ångström. */
  w: number;
  h: number;
}

export interface Placed {
  /** Centre of the drawing, in pixels from the field's top left. */
  x: number;
  y: number;
}

export interface Shelf {
  /** The shelf's top edge, in pixels: specimens stand on it. */
  y: number;
  /** The unit whose specimens start on this shelf (a long unit carries on onto the next one). */
  unit?: string;
  /** Where that unit's name sits (its top edge, in pixels): above the specimens, as a row's title. */
  label?: number;
}

export interface Layout {
  /** Pixels per ångström. */
  scale: number;
  at: Map<string, Placed>;
  shelves: Shelf[];
  /** Height the arrangement takes, in pixels (shelves may need less than the field). */
  height: number;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * The cloud: biggest first, each specimen takes the free spot nearest the middle (on a
 * sunflower spiral, stretched to the field's shape). The largest scale at which every one
 * fits wins.
 */
export function cloudLayout(specs: Specimen[], width: number, height: number): Layout {
  const order = [...specs].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h));
  const area = order.reduce((sum, s) => sum + Math.max(s.w, s.h) ** 2, 0);
  let scale = Math.sqrt((width * height * 0.62) / Math.max(area, 1));
  for (let tries = 0; tries < 40; tries++, scale *= 0.95) {
    const at = packCloud(order, width, height, scale);
    if (at) return { scale, at, shelves: [], height };
  }
  return { scale, at: new Map(), shelves: [], height };
}

function packCloud(order: Specimen[], width: number, height: number, scale: number): Map<string, Placed> | null {
  const placed: { x: number; y: number; r: number }[] = [];
  const at = new Map<string, Placed>();
  const aspect = width / height;
  const sx = Math.sqrt(aspect);
  const sy = 1 / sx;
  const step = Math.min(width, height) / 220;
  for (const s of order) {
    // A circle a little inside the drawing's box: outlines are lumpy, so neighbours may nestle.
    const r = (Math.max(s.w, s.h) * scale) / 2 * 0.86 + 3;
    let spot: Placed | null = null;
    for (let k = 0; k < 40000 && !spot; k++) {
      const rad = step * Math.sqrt(k);
      const x = width / 2 + rad * Math.cos(k * GOLDEN) * sx;
      const y = height / 2 + rad * Math.sin(k * GOLDEN) * sy;
      if (rad * Math.min(sx, sy) > Math.max(width, height)) break;
      if (x - r < 0 || x + r > width || y - r < 0 || y + r > height) continue;
      if (placed.every((p) => (x - p.x) ** 2 + (y - p.y) ** 2 >= (r + p.r) ** 2)) spot = { x, y };
    }
    if (!spot) return null;
    placed.push({ ...spot, r });
    at.set(s.id, spot);
  }
  return at;
}

const GAP = 8;
/** Room above a unit's first shelf for its name. */
const LABEL = 30;

/**
 * Shelves: each unit starts a shelf and its specimens stand side by side in reading order,
 * carrying on onto the next shelf when one is full. The largest scale at which the shelves
 * fit the field's height wins; with `grow`, the width alone decides and the shelves take the
 * height they need (phones, where the page scrolls).
 */
export function shelfLayout(units: { id: string; specs: Specimen[] }[], width: number, height: number, grow = false): Layout {
  const tallest = Math.max(...units.flatMap((u) => u.specs.map((s) => s.h)), 1);
  let scale = Math.min(width / 4, height / 2.2) / tallest;
  for (let tries = 0; tries < 80; tries++, scale *= 0.96) {
    const layout = stack(units, width, scale);
    if (layout && (grow || layout.height <= height)) return layout;
  }
  return stack(units, width, scale) ?? { scale, at: new Map(), shelves: [], height };
}

function stack(units: { id: string; specs: Specimen[] }[], width: number, scale: number): Layout | null {
  const rows: { unit?: string; specs: Specimen[] }[] = [];
  for (const u of units) {
    const widths = u.specs.map((s) => s.w * scale);
    if (widths.some((w) => w > width)) return null;
    // As many shelves as the unit needs, filled evenly rather than one full and one nearly bare.
    const total = widths.reduce((a, w) => a + w + GAP, -GAP);
    const target = total / fill(widths, width) + GAP;
    let row: Specimen[] = [];
    let used = 0;
    let first = true;
    const shelve = () => {
      rows.push({ unit: first ? u.id : undefined, specs: row });
      first = false;
      row = [];
      used = 0;
    };
    u.specs.forEach((s, i) => {
      const w = widths[i];
      if (row.length && (used + GAP + w > width || used + w / 2 > target)) shelve();
      used += (row.length ? GAP : 0) + w;
      row.push(s);
    });
    if (row.length) shelve();
  }
  const at = new Map<string, Placed>();
  const shelves: Shelf[] = [];
  let top = 0;
  for (const row of rows) {
    const label = row.unit ? top : undefined;
    if (row.unit) top += LABEL;
    const base = top + Math.max(...row.specs.map((s) => s.h * scale));
    let x = 0;
    for (const s of row.specs) {
      at.set(s.id, { x: x + (s.w * scale) / 2, y: base - (s.h * scale) / 2 });
      x += s.w * scale + GAP;
    }
    shelves.push({ y: base, unit: row.unit, label });
    top = base + 22;
  }
  return { scale, at, shelves, height: top };
}

/** How many shelves of `width` the widths fill, packed greedily. */
function fill(widths: number[], width: number): number {
  let rows = 1;
  let used = 0;
  for (const w of widths) {
    if (used && used + GAP + w > width) {
      rows++;
      used = 0;
    }
    used += (used ? GAP : 0) + w;
  }
  return rows;
}
