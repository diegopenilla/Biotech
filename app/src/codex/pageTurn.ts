import type { CodexIndex } from "../content/schema";
import { chapterGroups } from "./nav";

/**
 * Turning to another entry without reloading the app: the spread turns like a book's leaf
 * (a same-document view transition, drawn in codex.css under `html[data-turn]`). Forward,
 * the right-hand page lifts at its outer edge and falls over the spine, its back becoming the
 * new left-hand page; backward, the left-hand page turns the other way. On phones the whole
 * page turns away at its left edge. Without view transitions, or with reduced motion, the
 * new page simply replaces the old one (codex.css fades it).
 */
export type TurnDir = "next" | "prev";

/**
 * The longest the turn waits for the new specimen's first drawing before it turns anyway. Kept
 * under what a click feels as lag: the new page is shown live under the turning leaf, so a
 * specimen that draws a moment later appears while the leaf still covers most of it.
 */
const READY_WAIT_MS = 150;

let running: ViewTransition | null = null;

/** Which way the pages turn from one entry to another: forward when the target comes later in reading order. */
export function turnDirection(index: CodexIndex, from: string, to: string): TurnDir {
  const order = chapterGroups(index).flatMap((g) => g.entries.map((e) => e.id));
  return order.indexOf(to) < order.indexOf(from) ? "prev" : "next";
}

/** Resolves once the specimen reports its framing drawn (body[data-ready], set by Scene's ReadySignal), or after `ms`. */
function specimenDrawn(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    const poll = () => {
      if (document.body.dataset.ready === "1" || performance.now() - start > ms) resolve();
      else window.setTimeout(poll, 16);
    };
    poll();
  });
}

/**
 * Swap the page with `update` (which must render the new entry synchronously) and turn to it.
 * A turn started while another runs cuts the first one short.
 */
export async function turnPage(dir: TurnDir, update: () => void): Promise<void> {
  running?.skipTransition();
  const root = document.documentElement;
  const swap = async () => {
    document.body.dataset.ready = "0";
    update();
    await specimenDrawn(READY_WAIT_MS);
  };
  if (!document.startViewTransition) {
    update();
    return;
  }
  root.dataset.turn = dir;
  const transition = document.startViewTransition(swap);
  running = transition;
  try {
    await transition.finished;
  } finally {
    if (running === transition) {
      running = null;
      delete root.dataset.turn;
    }
  }
}
