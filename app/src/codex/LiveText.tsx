import { t } from "../i18n";
import type { CodexStore } from "../state/codex";

/** `{part-id}` or `{part-id|the words to show}` in page text. */
const LIVE = /\{([a-z0-9-]+)(?:\|([^}]*))?\}/g;

/**
 * Page text with live words: each `{part-id}` becomes a button naming the part (in the
 * text's own words when given), lit while that part is, which frames it on the model. Used
 * by any text a stop shows: the narrative, and later feedback, reveals and recaps.
 */
export function LiveText({ store, text }: { store: CodexStore; text: string }) {
  const parts = store((s) => s.entry.parts);
  const pieces: (string | { part: string; text: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(LIVE)) {
    pieces.push(text.slice(last, m.index));
    const part = parts.find((p) => p.id === m[1]);
    pieces.push({ part: m[1], text: m[2] ?? part?.name ?? m[1] });
    last = m.index! + m[0].length;
  }
  pieces.push(text.slice(last));
  return <>{pieces.map((p, i) => (typeof p === "string" ? p : <LiveWord key={i} store={store} part={p.part} text={p.text} />))}</>;
}

function LiveWord({ store, part, text }: { store: CodexStore; part: string; text: string }) {
  const lit = store((s) => (s.hovered ?? s.selected) === part);
  const alt = store((s) => s.alt?.parts.find((p) => p.id === part)?.name);
  const color = store((s) => s.entry.parts.find((p) => p.id === part)?.color ?? "#2b2118");
  const { hover, frame } = store.getState();
  return (
    <button
      className={`live-word${lit ? " lit" : ""}`}
      data-part={part}
      style={{ "--part": color } as React.CSSProperties}
      onMouseEnter={() => hover(part)}
      onMouseLeave={() => hover(null)}
      onFocus={() => hover(part)}
      onBlur={() => hover(null)}
      onClick={() => frame(part)}
      aria-label={t("tour.liveWord", { name: text })}
      title={alt}
    >
      {text}
    </button>
  );
}
