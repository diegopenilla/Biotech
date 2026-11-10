/**
 * Leader-label layout, renderer-agnostic: the same placements can be drawn as an
 * SVG overlay (desktop) or as in-world text (XR, later).
 *
 * Labels sit in two margin columns. Each label goes to the side its anchor is on,
 * is stacked by anchor height with a minimum gap, and crossing leaders on a side
 * are untangled by swapping slots (each swap shortens the total ink, so it ends).
 * On narrow canvases they all share the left column when they fit there (labelSides).
 */

/** Width reserved for each margin column of labels (px), shared by layout and camera framing. */
export function labelColumn(width: number): number {
  return width < 560 ? 112 : 176;
}

/** Space kept free above and below the stacks of labels, px. */
export const LABEL_MARGIN = 56;
/** Room one label may need in a stack, px: a name wrapped onto two lines, at the narrow size. */
const ONE_SIDE_PITCH = 32;

/** Margins that hold labels: both, or (phones) only the left one. */
export type LabelSides = "both" | "left";

/**
 * Narrow canvases (phones) put every label in the left margin when they all fit there, so the
 * framing keeps only that column clear and the model gets the other column's width.
 * `count` is how many labels the model can have; shared by layout and camera framing.
 */
export function labelSides(width: number, height: number, count: number): LabelSides {
  if (width >= 560) return "both";
  return count * ONE_SIDE_PITCH <= height - 2 * LABEL_MARGIN ? "left" : "both";
}

export interface LabelInput {
  part: string;
  text: string;
  /** A shorter name to use when the full one does not fit its column. */
  short?: string | null;
  /** Anchor on screen, px. */
  ax: number;
  ay: number;
  /** Lines of text after fitting (fitLabel); one line of `text` if absent. */
  lines?: string[];
  /** Height of the drawn text, px (taller when wrapped); the gap minus 2 if absent. */
  height?: number;
}

export interface PlacedLabel extends LabelInput {
  side: "left" | "right";
  /** Where the label text sits (x is the leader's end next to the text). */
  x: number;
  y: number;
}

export interface FittedLabel {
  lines: string[];
  /** Drawn smaller (CSS class "small", 85%) to fit. */
  small: boolean;
}

const SMALL = 0.85;
const SOFT_HYPHEN = "\u00ad";

/**
 * Fit a label's name into its margin column. Longer languages need this: German compounds,
 * French and Portuguese phrases. In order, the first that fits wins:
 *   1. the full name on one line
 *   2. the short name (if the entry gives one) on one line
 *   3. two lines, broken at spaces, hyphens or soft hyphens (U+00AD, shown as "-" only at a break)
 *   4. the same at 85% size
 *   5. one line at 85%, cut with an ellipsis (the full name stays in the label's tooltip)
 * `measure` returns a string's width at full size, px.
 */
export function fitLabel(text: string, short: string | null | undefined, maxWidth: number,
                         measure: (s: string) => number): FittedLabel {
  const clean = (s: string) => s.replaceAll(SOFT_HYPHEN, "");
  for (const name of short && short !== text ? [text, short] : [text]) {
    if (measure(clean(name)) <= maxWidth) return { lines: [clean(name)], small: false };
  }
  const base = short || text;
  for (const small of [false, true]) {
    const width = small ? maxWidth / SMALL : maxWidth;
    const lines = wrap(base, width, measure);
    if (lines && lines.length <= 2) return { lines, small };
  }
  const width = maxWidth / SMALL;
  let cut = clean(base);
  while (cut.length > 1 && measure(`${cut}…`) > width) cut = cut.slice(0, -1);
  return { lines: [`${cut.trimEnd()}…`], small: true };
}

/** Greedy line breaking at spaces, after hyphens and at soft hyphens; null if a piece is too wide. */
function wrap(text: string, width: number, measure: (s: string) => number): string[] | null {
  // Pieces end where a line may break; `sep` is what joins a piece to the next on one line.
  const pieces: { text: string; sep: string }[] = [];
  let cur = "";
  for (const ch of text) {
    if (ch === " ") {
      if (cur) pieces.push({ text: cur, sep: " " });
      cur = "";
    } else if (ch === "-" || ch === SOFT_HYPHEN) {
      pieces.push({ text: cur + (ch === "-" ? "-" : ""), sep: "" });
      if (ch === SOFT_HYPHEN) pieces[pieces.length - 1].sep = SOFT_HYPHEN;
      cur = "";
    } else cur += ch;
  }
  if (cur) pieces.push({ text: cur, sep: "" });

  const lines: string[] = [];
  let line = "";
  let soft = false; // the line so far ends at a soft hyphen
  for (const [i, p] of pieces.entries()) {
    const join = i === 0 || !line ? "" : pieces[i - 1].sep === " " ? " " : "";
    const candidate = line + join + p.text;
    if (!line || measure(candidate) <= width) {
      if (measure(p.text) > width) return null;
      line = candidate;
    } else {
      if (measure(p.text) > width) return null;
      lines.push(soft ? `${line}-` : line);
      line = p.text;
    }
    soft = p.sep === SOFT_HYPHEN;
  }
  if (line) lines.push(line);
  return lines;
}

export interface LayoutOptions {
  width: number;
  height: number;
  column: number; // px from each edge to the leader end
  gap: number; // min vertical distance between labels
  margin: number; // top/bottom margin
  sides?: LabelSides; // "left": all in the left column, if they fit there
}

function segmentsCross(a: PlacedLabel, b: PlacedLabel): boolean {
  const orient = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  const o1 = orient(a.x, a.y, a.ax, a.ay, b.x, b.y);
  const o2 = orient(a.x, a.y, a.ax, a.ay, b.ax, b.ay);
  const o3 = orient(b.x, b.y, b.ax, b.ay, a.x, a.y);
  const o4 = orient(b.x, b.y, b.ax, b.ay, a.ax, a.ay);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

const heightOf = (l: PlacedLabel, gap: number) => l.height ?? gap - 2;

/** Centre-to-centre distance two neighbouring labels need: at least the gap, and never touching. */
const spacing = (a: PlacedLabel, b: PlacedLabel, gap: number) =>
  Math.max(gap, (heightOf(a, gap) + heightOf(b, gap)) / 2 + 2);

/** Place labels in order of `target` (their anchors, or their current slots), keeping them apart. */
function stack(labels: PlacedLabel[], o: LayoutOptions, target: (l: PlacedLabel) => number) {
  labels.sort((a, b) => target(a) - target(b));
  // Keep tall (wrapped) labels' edges, not just their centres, within the margins.
  const half = (l: PlacedLabel) => Math.max(0, (heightOf(l, o.gap) - o.gap) / 2);
  labels.forEach((l, i) => {
    const top = o.margin + half(l);
    const bottom = o.height - o.margin - half(l);
    l.y = Math.max(Math.min(Math.max(target(l), top), bottom), i ? labels[i - 1].y + spacing(labels[i - 1], l, o.gap) : top);
  });
  for (let i = labels.length - 1; i >= 0; i--) {
    const l = labels[i];
    const limit = i === labels.length - 1 ? o.height - o.margin - half(l) : labels[i + 1].y - spacing(l, labels[i + 1], o.gap);
    if (l.y > limit) l.y = limit;
  }
}

/** Whether these labels, stacked in one column, fit between the margins. */
function fitsOneColumn(inputs: LabelInput[], o: LayoutOptions): boolean {
  const sorted = [...inputs].sort((a, b) => a.ay - b.ay) as PlacedLabel[];
  const half = (l: PlacedLabel) => Math.max(0, (heightOf(l, o.gap) - o.gap) / 2);
  let need = sorted.length ? half(sorted[0]) + half(sorted[sorted.length - 1]) : 0;
  for (let i = 1; i < sorted.length; i++) need += spacing(sorted[i - 1], sorted[i], o.gap);
  return need <= o.height - 2 * o.margin;
}

export function layoutLabels(inputs: LabelInput[], o: LayoutOptions): PlacedLabel[] {
  const sides: Record<"left" | "right", PlacedLabel[]> = { left: [], right: [] };
  // One column when asked and there is room (wrapped names may need more than was guessed).
  const oneSide = o.sides === "left" && fitsOneColumn(inputs, o);
  for (const l of inputs) {
    const side = oneSide || l.ax < o.width / 2 ? "left" : "right";
    sides[side].push({ ...l, side, x: side === "left" ? o.column : o.width - o.column, y: l.ay });
  }
  for (const group of Object.values(sides)) {
    stack(group, o, (l) => l.ay);
    // Untangle: swap the slots of any two crossing leaders until none cross. Labels of
    // different heights (wrapped names) then get re-spaced in their new order.
    for (let round = 0; round < 4; round++) {
      let swappedAny = false;
      for (let pass = 0; pass < group.length * group.length; pass++) {
        let swapped = false;
        for (let i = 0; i < group.length; i++) {
          for (let j = i + 1; j < group.length; j++) {
            if (segmentsCross(group[i], group[j])) {
              const y = group[i].y;
              group[i].y = group[j].y;
              group[j].y = y;
              swapped = swappedAny = true;
            }
          }
        }
        if (!swapped) break;
      }
      if (!swappedAny) break;
      stack(group, o, (l) => l.y);
    }
  }
  return [...sides.left, ...sides.right];
}

export function anyCrossing(labels: PlacedLabel[]): boolean {
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++) if (segmentsCross(labels[i], labels[j])) return true;
  return false;
}
