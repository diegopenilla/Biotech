/**
 * Leader-label layout, renderer-agnostic: the same placements can be drawn as an
 * SVG overlay (desktop) or as in-world text (XR, later).
 *
 * Labels sit in two margin columns. Each label goes to the side its anchor is on,
 * is stacked by anchor height with a minimum gap, and crossing leaders on a side
 * are untangled by swapping slots (each swap shortens the total ink, so it ends).
 */

/** Width reserved for each margin column of labels (px), shared by layout and camera framing. */
export function labelColumn(width: number): number {
  return width < 560 ? 112 : 176;
}

export interface LabelInput {
  part: string;
  text: string;
  /** Anchor on screen, px. */
  ax: number;
  ay: number;
}

export interface PlacedLabel extends LabelInput {
  side: "left" | "right";
  /** Where the label text sits (x is the leader's end next to the text). */
  x: number;
  y: number;
}

export interface LayoutOptions {
  width: number;
  height: number;
  column: number; // px from each edge to the leader end
  gap: number; // min vertical distance between labels
  margin: number; // top/bottom margin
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

function stack(labels: PlacedLabel[], o: LayoutOptions) {
  labels.sort((a, b) => a.ay - b.ay);
  const top = o.margin;
  const bottom = o.height - o.margin;
  labels.forEach((l, i) => {
    l.y = Math.max(Math.min(Math.max(l.ay, top), bottom), i ? labels[i - 1].y + o.gap : top);
  });
  for (let i = labels.length - 1; i >= 0; i--) {
    const limit = i === labels.length - 1 ? bottom : labels[i + 1].y - o.gap;
    if (labels[i].y > limit) labels[i].y = limit;
  }
}

export function layoutLabels(inputs: LabelInput[], o: LayoutOptions): PlacedLabel[] {
  const sides: Record<"left" | "right", PlacedLabel[]> = { left: [], right: [] };
  for (const l of inputs) {
    const side = l.ax < o.width / 2 ? "left" : "right";
    sides[side].push({ ...l, side, x: side === "left" ? o.column : o.width - o.column, y: l.ay });
  }
  for (const group of Object.values(sides)) {
    stack(group, o);
    // Untangle: swap the slots of any two crossing leaders until none cross.
    for (let pass = 0; pass < group.length * group.length; pass++) {
      let swapped = false;
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          if (segmentsCross(group[i], group[j])) {
            const y = group[i].y;
            group[i].y = group[j].y;
            group[j].y = y;
            swapped = true;
          }
        }
      }
      if (!swapped) break;
    }
  }
  return [...sides.left, ...sides.right];
}

export function anyCrossing(labels: PlacedLabel[]): boolean {
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++) if (segmentsCross(labels[i], labels[j])) return true;
  return false;
}
