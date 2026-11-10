import { useEffect, useMemo, useRef, useState } from "react";
import type { CodexIndex, Entry } from "../content/schema";
import { t } from "../i18n";
import type { CodexStore } from "../state/codex";
import { reviewHref } from "../state/params";
import { dueByEntry, exportProgress, importProgress, nextDueDay, today, type Progress } from "../state/progress";
import { encodeSlip } from "../state/slip";
import type { Molecule } from "../useMolecule";
import { entryNumber } from "./Contents";
import { NextIcon, ResetIcon } from "./icons";
import { Stamp } from "./Lesson";
import { readingOrder, type IndexEntry } from "./nav";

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

/**
 * The ready entries with review cards due, in reading order, and how many each has. The
 * review goes through them one entry at a time, each on its own page with its specimen.
 */
export function entriesDue(index: CodexIndex, progress: Progress, day = today()): { entry: IndexEntry; n: number }[] {
  const ready = readingOrder(index).filter((e) => e.status === "available");
  const due = dueByEntry(progress, ready.map((e) => e.id), day);
  return ready.filter((e) => due.has(e.id)).map((e) => ({ entry: e, n: due.get(e.id)! }));
}

/**
 * "3 cards to review", near the top of every entry while any card is due, in any entry: it
 * opens the review here when this entry has some, otherwise at the first entry that does.
 */
export function ReviewDue({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  const index = store((s) => s.index);
  const progress = store((s) => s.progress);
  const setReviewing = store((s) => s.setReviewing);
  const day = today();
  const here = entryCards(entry, progress, molecule).filter((c) => c.due <= day).length;
  const others = entriesDue(index, progress, day).filter((d) => d.entry.id !== entry.id);
  const total = others.reduce((n, d) => n + d.n, here);
  if (!total) return null;
  const label = (
    <>
      <ResetIcon />
      <span>{t("journal.due", { n: total })}</span>
    </>
  );
  return here > 0 ? (
    <button className="review-due" data-action="review" onClick={() => setReviewing(true)}>
      {label}
    </button>
  ) : (
    <a className="review-due" data-action="review" href={reviewHref(others[0].entry.id)}>
      {label}
    </a>
  );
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

/**
 * One review session: this entry's cards due now, each asked once; then on to the next entry
 * with cards due, or, when every one is done, the day the next card comes back.
 */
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

  if (!card || !question) return <ReviewDone store={store} />;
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

/** The end of a session: the next entry with cards due, or the stamp and when the next card comes back. */
function ReviewDone({ store }: { store: CodexStore }) {
  const entry = store((s) => s.entry);
  const index = store((s) => s.index);
  const progress = store((s) => s.progress);
  const setReviewing = store((s) => s.setReviewing);
  const day = today();
  const onward = entriesDue(index, progress, day).find((d) => d.entry.id !== entry.id);
  const next = nextDueDay(progress, day);
  const any = Object.keys(progress.cards).length > 0;
  return (
    <section className="review review-done" aria-label={t("review.title")}>
      <div className="review-head">
        <h2>{t("review.title")}</h2>
        {any && !onward && <Stamp label={t("review.stampLabel")} />}
      </div>
      {onward ? (
        <>
          <p>{t("review.doneHere")}</p>
          <a className="recap-next review-onward" href={reviewHref(onward.entry.id)} data-entry={onward.entry.id}>
            <span className="recap-next-label">
              {t("recap.next")}
              <NextIcon />
            </span>
            <span className="recap-next-title">
              {entryNumber(onward.entry.number)} {onward.entry.title}
            </span>
            <span className="review-onward-count">{t("journal.due", { n: onward.n })}</span>
          </a>
        </>
      ) : (
        <>
          <p>{t(any ? "review.done" : "journal.empty")}</p>
          {next !== null && <p className="come-back">{t("review.nextIn", { days: next - day })}</p>}
        </>
      )}
      <button className="review-back quiet" onClick={() => setReviewing(false)}>
        {t("review.back")}
      </button>
    </section>
  );
}

