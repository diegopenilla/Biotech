import { z } from "zod";
import { LOOKS, type Cam, type CodexStore, type Look, type Phase, type ViewState } from "./codex";

/**
 * Shareable view in the URL hash:
 *   #e=<entry>&v=<variant>&view=<id>&lod=<n>&stop=<n>&at=begin|recap&sel=<part>&cam=az,el,dist,x,y,z&cut=nx,ny,nz,w&look=illustration
 * Values are rounded so links stay short; anything invalid is ignored. `at`, `cut` and `look` are
 * written only when they differ from the default (a tour stop, no cut, shaded).
 */
const numbers = (n: number) =>
  z
    .string()
    .transform((s) => s.split(",").map(Number))
    .refine((a) => a.length === n && a.every(Number.isFinite));

const HashSchema = z.object({
  e: z.string().optional(),
  v: z.string().optional(),
  view: z.string().optional(),
  lod: z.coerce.number().int().min(0).max(4).optional(),
  stop: z.coerce.number().int().min(0).optional(),
  at: z.enum(["begin", "recap"]).optional(),
  sel: z.string().optional(),
  cam: numbers(6).optional(),
  cut: numbers(4)
    .refine((a) => Math.hypot(a[0], a[1], a[2]) > 0.5)
    .optional(),
  look: z.enum(LOOKS).optional(),
});

export interface HashState extends Partial<ViewState> {
  entry?: string;
  stop?: number;
  phase?: Phase;
  selected?: string;
  look?: Look;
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
    if (d.at) out.phase = d.at;
    if (d.sel) out.selected = d.sel;
    if (d.cam) out.cam = { az: d.cam[0], el: d.cam[1], dist: d.cam[2], target: [d.cam[3], d.cam[4], d.cam[5]] };
    if (d.cut) {
      const len = Math.hypot(d.cut[0], d.cut[1], d.cut[2]); // rounding leaves the normal a hair off unit length
      out.cut = [d.cut[0] / len, d.cut[1] / len, d.cut[2] / len, d.cut[3]];
    }
    if (d.look) out.look = d.look;
  }
  return out;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function formatHash(
  s: { entry: string } & ViewState & { stop: number; phase?: Phase; selected: string | null; look: Look },
): string {
  const q = new URLSearchParams();
  q.set("e", s.entry);
  q.set("v", s.variant);
  q.set("view", s.view);
  q.set("lod", String(s.lod));
  q.set("stop", String(s.stop));
  if (s.phase && s.phase !== "tour") q.set("at", s.phase);
  if (s.selected) q.set("sel", s.selected);
  if (s.cam) q.set("cam", [s.cam.az, s.cam.el, s.cam.dist, ...s.cam.target].map(r1).join(","));
  if (s.cut) q.set("cut", [...s.cut.slice(0, 3).map(r3), r1(s.cut[3])].join(","));
  if (s.look !== "shaded") q.set("look", s.look);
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
        s.cut === prev.cut && s.look === prev.look && s.stop === prev.stop && s.phase === prev.phase && s.selected === prev.selected) return;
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
