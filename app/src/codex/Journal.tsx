import { useEffect, useMemo, useRef, useState } from "react";
import type { Entry } from "../content/schema";
import { t } from "../i18n";
import type { CodexStore } from "../state/codex";
import { exportProgress, importProgress, today, type Progress } from "../state/progress";
import { encodeSlip } from "../state/slip";
import type { Molecule } from "../useMolecule";

/**
 * The field journal: what a learner found comes back for review on a spaced schedule
 * (practice testing and spaced practice, the two study techniques rated most useful by
 * Dunlosky et al. 2013). Cards are made from the entry's own data: every labelled part
 * ("which part is lit up?") and every predict-then-reveal question. No authoring needed.
 */

interface ReviewCard {
  id: string;
  kind: "part" | "predict";
  /** Part id, or tour stop id. */
  target: string;
}

/** Parts a card can ask about: labelled and present in the model on screen. */
function askable(entry: Entry, molecule: Molecule | null) {
  const present = new Set(molecule?.meta.parts.filter((p) => p.atoms > 0).map((p) => p.id) ?? []);
  return entry.parts.filter((p) => p.label && present.has(p.id));
}

function entryCards(entry: Entry, progress: Progress, molecule: Molecule | null): (ReviewCard & { due: number })[] {
  const parts = new Set(askable(entry, molecule).map((p) => p.id));
  const stops = new Map(entry.tour.filter((s) => s.predict).map((s) => [s.id, s]));
  const out: (ReviewCard & { due: number })[] = [];
  for (const [id, card] of Object.entries(progress.cards)) {
    const [kind, e, target] = id.split(":");
    if (e !== entry.id) continue;
    if (kind === "part" && parts.has(target)) out.push({ id, kind, target, due: card.due });
    // A question card counts only while the question is the one that was answered.
    if (kind === "predict" && stops.has(target) && progress.answers[entry.id]?.[target]?.key === stops.get(target)!.predict!.key) {
      out.push({ id, kind, target, due: card.due });
    }
  }
  return out.sort((a, b) => a.due - b.due || a.id.localeCompare(b.id));
}

/** A stable pseudo-random number for shuffling options the same way all day. */
function hash(s: string): number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function FieldJournal({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  const progress = store((s) => s.progress);
  const setReviewing = store((s) => s.setReviewing);
  const merge = store((s) => s.mergeProgress);
  const [note, setNote] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const cards = entryCards(entry, progress, molecule);
  const now = today();
  const due = cards.filter((c) => c.due <= now).length;
  const next = cards.length && !due ? cards[0].due - now : null;

  // The completion slip: every stop visited and every question answered.
  const visited = entry.tour.filter((s) => progress.visited[entry.id]?.includes(s.id)).length;
  const questions = entry.tour.filter((s) => s.predict);
  const answered = questions.filter((s) => progress.answers[entry.id]?.[s.id]?.key === s.predict!.key);
  const parts = askable(entry, molecule);
  const complete = visited === entry.tour.length && answered.length === questions.length;
  const slip = complete
    ? encodeSlip({
        entry: entry.number,
        stops: entry.tour.length,
        visited,
        questions: questions.length,
        right: answered.filter((s) => progress.answers[entry.id]![s.id].correct).length,
        parts: parts.length,
        found: parts.filter((p) => progress.discovered[entry.id]?.includes(p.id)).length,
        day: now,
      })
    : null;

  const save = () => {
    const url = URL.createObjectURL(new Blob([exportProgress(progress)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "atlas-progress.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    const p = importProgress(await f.text());
    if (p) merge(p);
    setNote(t(p ? "journal.loaded" : "journal.loadFailed"));
    if (file.current) file.current.value = "";
  };

  return (
    <section className="journal" aria-label={t("journal.label")}>
      <h3>{t("journal.label")}</h3>
      <p className="journal-status">
        {due > 0 ? t("journal.due", { n: due }) : next !== null ? t("journal.next", { days: next }) : t("journal.empty")}
      </p>
      {due > 0 && (
        <button className="journal-review" onClick={() => setReviewing(true)}>
          {t("journal.review")}
        </button>
      )}
      {slip && (
        <div className="slip">
          <p>{t("journal.slip")}</p>
          <code translate="no">{slip}</code>
          <p className="hint">{t("journal.slipHint")}</p>
        </div>
      )}
      <div className="journal-file">
        <button onClick={save}>{t("journal.save")}</button>
        <label>
          {t("journal.load")}
          <input ref={file} type="file" accept="application/json,.json" onChange={(e) => load(e.target.files?.[0])} />
        </label>
      </div>
      {note && (
        <p className="journal-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}

/** One review session: the cards due now, each asked once; then back to the tour. */
export function ReviewSession({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  const grade = store((s) => s.grade);
  const select = store((s) => s.select);
  const setReviewing = store((s) => s.setReviewing);
  // The queue is fixed when the session starts, so grading a card doesn't reshuffle it.
  const [queue] = useState(() => entryCards(entry, store.getState().progress, molecule).filter((c) => c.due <= today()));
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const card = queue[i];
  const day = today();

  const question = useMemo(() => {
    if (!card) return null;
    if (card.kind === "predict") {
      const stop = entry.tour.find((s) => s.id === card.target)!;
      return { prompt: stop.predict!.question, options: stop.predict!.options, answer: stop.predict!.answer, reveal: stop.predict!.reveal };
    }
    const right = entry.parts.find((p) => p.id === card.target)!;
    const others = askable(entry, molecule)
      .filter((p) => p.id !== right.id)
      .sort((a, b) => hash(`${card.id}|${day}|${a.id}`) - hash(`${card.id}|${day}|${b.id}`))
      .slice(0, 3);
    const options = others.map((p) => p.name);
    const at = hash(`${card.id}|${day}`) % (options.length + 1);
    options.splice(at, 0, right.name);
    return { prompt: t("review.whichPart"), options, answer: at, reveal: null as string | null };
  }, [card, entry, molecule, day]);

  // Light up the part being asked about (its name stays hidden: labels are off while reviewing).
  useEffect(() => {
    select(card?.kind === "part" ? card.target : null);
  }, [card, select]);

  if (!card || !question) {
    return (
      <section className="review" aria-label={t("review.title")}>
        <h2>{t("review.title")}</h2>
        <p>{t("review.done")}</p>
        <button className="review-back" onClick={() => setReviewing(false)}>
          {t("review.back")}
        </button>
      </section>
    );
  }
  const answered = picked !== null;
  return (
    <section className="review" aria-label={t("review.title")} aria-live="polite">
      <h2>
        {t("review.title")} <span className="review-count">{t("review.count", { n: i + 1, total: queue.length })}</span>
      </h2>
      <p className="q">{question.prompt}</p>
      <div className="options" role="group">
        {question.options.map((o, k) => (
          <button
            key={k}
            disabled={answered}
            aria-pressed={picked === k}
            className={!answered ? "" : k === question.answer ? "right" : k === picked ? "wrong" : ""}
            onClick={() => {
              setPicked(k);
              grade(card.id, k === question.answer);
            }}
          >
            {o}
          </button>
        ))}
      </div>
      {answered && (
        <>
          <p className="review-feedback">
            {picked === question.answer ? t("review.right") : t("review.wrong", { name: question.options[question.answer] })}
          </p>
          {question.reveal && <p className="reveal">{question.reveal}</p>}
          <button
            className="review-next"
            onClick={() => {
              setI(i + 1);
              setPicked(null);
            }}
          >
            {t("review.next")}
          </button>
        </>
      )}
      <button className="review-back quiet" onClick={() => setReviewing(false)}>
        {t("review.back")}
      </button>
    </section>
  );
}

