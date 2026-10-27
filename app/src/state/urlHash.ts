import { z } from "zod";
import type { Cam, CodexStore, ViewState } from "./codex";

/**
 * Shareable view in the URL hash: #e=<entry>&v=<variant>&view=<id>&lod=<n>&stop=<n>&sel=<part>&cam=az,el,dist,x,y,z
 * Values are rounded so links stay short; anything invalid is ignored.
 */
const HashSchema = z.object({
  e: z.string().optional(),
  v: z.string().optional(),
  view: z.string().optional(),
  lod: z.coerce.number().int().min(0).max(4).optional(),
  stop: z.coerce.number().int().min(0).optional(),
  sel: z.string().optional(),
  cam: z
    .string()
    .transform((s) => s.split(",").map(Number))
    .refine((a) => a.length === 6 && a.every(Number.isFinite))
    .optional(),
});

export interface HashState extends Partial<ViewState> {
  entry?: string;
  stop?: number;
  selected?: string;
}

export function parseHash(hash = window.location.hash): HashState {
  const raw = Object.fromEntries(new URLSearchParams(hash.replace(/^#/, "")));
  const out: HashState = {};
  for (const [k, v] of Object.entries(raw)) {
    const one = HashSchema.safeParse({ [k]: v });
    if (!one.success) continue;
    const d = one.data;
    if (d.e) out.entry = d.e;
    if (d.v) out.variant = d.v;
    if (d.view) out.view = d.view;
    if (d.lod !== undefined) out.lod = d.lod;
    if (d.stop !== undefined) out.stop = d.stop;
    if (d.sel) out.selected = d.sel;
    if (d.cam) out.cam = { az: d.cam[0], el: d.cam[1], dist: d.cam[2], target: [d.cam[3], d.cam[4], d.cam[5]] };
  }
  return out;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function formatHash(s: { entry: string } & ViewState & { stop: number; selected: string | null }): string {
  const q = new URLSearchParams();
  q.set("e", s.entry);
  q.set("v", s.variant);
  q.set("view", s.view);
  q.set("lod", String(s.lod));
  q.set("stop", String(s.stop));
  if (s.selected) q.set("sel", s.selected);
  if (s.cam) q.set("cam", [s.cam.az, s.cam.el, s.cam.dist, ...s.cam.target].map(r1).join(","));
  return `#${q.toString().replace(/%2C/g, ",")}`;
}

/** Keep the hash in step with the store (debounced, replaceState so history isn't flooded). */
export function syncHash(store: CodexStore): () => void {
  let timer: number | undefined;
  const write = () => {
    const s = store.getState();
    const next = formatHash({ ...s, entry: s.entry.id });
    if (next !== window.location.hash) history.replaceState(null, "", next);
  };
  write();
  const unsub = store.subscribe((s, prev) => {
    if (s.variant === prev.variant && s.view === prev.view && s.lod === prev.lod && s.cam === prev.cam &&
        s.stop === prev.stop && s.selected === prev.selected) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(write, 150);
  });
  return () => {
    window.clearTimeout(timer);
    unsub();
  };
}

export function camEquals(a: Cam | null, b: Cam | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return r1(a.az) === r1(b.az) && r1(a.el) === r1(b.el) && r1(a.dist) === r1(b.dist) &&
    a.target.every((v, i) => r1(v) === r1(b.target[i]));
}
