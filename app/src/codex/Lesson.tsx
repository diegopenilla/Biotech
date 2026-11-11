import { useEffect, useMemo, useRef } from "react";
import type { Entry } from "../content/schema";
import { formatLocale, t } from "../i18n";
import { lessonSteps, stepIndex, type CodexStore, type Step } from "../state/codex";
import { entryHref, params } from "../state/params";
import { today, type Progress } from "../state/progress";
import { ExplainCheck, PredictCheck } from "./Checks";
import { entryNumber } from "./Contents";
import { NextIcon, PrevIcon } from "./icons";
import { LiveText } from "./LiveText";
import { neighbours } from "./nav";

/**
 * Every entry as a short lesson with a beginning, a middle and an end:
 *
 *   Begin (the hook question; only when the entry has one) → each tour stop → Recap
 *
 * The step bar shows where the learner is and lets them jump; Back and Next (also the `n` and
 * `p` keys) walk through. Reaching the recap marks the entry done. Nothing here knows which
 * molecule it is: the hook, the stops, their checks and the recap lines are all page data.
 */
export function Lesson({ store }: { store: CodexStore }) {
  const entry = store((s) => s.entry);
  const phase = store((s) => s.phase);
  const stop = store((s) => s.stop);
  const current = store(stepIndex);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(current);
  useLessonKeys(store);
  // A new step takes focus to its heading (and scrolls it into view), but not on opening the page.
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    // Focus without the browser's own scroll (it stops wherever the heading first shows), then
    // bring the step to the top of its page if its heading is out of sight: the lesson's step
    // bar and heading, the same place every time.
    const h = heading.current;
    h?.focus({ preventScroll: true });
    const page = h?.closest<HTMLElement>(".page-left");
    const lesson = h?.closest<HTMLElement>(".lesson");
    if (!h || !page || !lesson) return;
    const view = page.getBoundingClientRect();
    const at = h.getBoundingClientRect();
    if (at.top < view.top || at.bottom > view.bottom) page.scrollTop += lesson.getBoundingClientRect().top - view.top - 32; // clear of the sheet's handle on a phone
  }, [current]);
  return (
    <section id="lesson" className="lesson" data-phase={phase} aria-label={t("lesson.nav")} tabIndex={-1}>
      <StepBar store={store} />
      {phase === "begin" ? (
        <BeginCard store={store} heading={heading} />
      ) : phase === "recap" ? (
        <Recap store={store} heading={heading} />
      ) : (
        <StopPage key={entry.tour[stop]?.id} store={store} heading={heading} />
      )}
    </section>
  );
}

/** n / p walk the lesson, unless the learner is typing or holding a modifier, or a dialog or review is open. */
function useLessonKeys(store: CodexStore) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("input, textarea, select, [contenteditable], dialog")) return;
      const { reviewing, nextStep, prevStep } = store.getState();
      if (reviewing) return;
      const key = e.key.toLowerCase();
      if (key === "n") nextStep();
      else if (key === "p") prevStep();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store]);
}

function stepLabel(entry: Entry, step: Step): string {
  if (step.phase === "begin") return t("lesson.beginStep");
  if (step.phase === "recap") return t("lesson.recapStep");
  return t("lesson.stop", { n: step.stop + 1, title: entry.tour[step.stop].title });
}

function StepBar({ store }: { store: CodexStore }) {
  const entry = store((s) => s.entry);
  const current = store(stepIndex);
  const goToStep = store((s) => s.goToStep);
  const steps = useMemo(() => lessonSteps(entry), [entry]);
  return (
    <nav className="step-bar" aria-label={t("lesson.nav")}>
      <ol>
        {steps.map((step, k) => (
          <li key={k} className={k === current ? "current" : k < current ? "done" : ""} data-phase={step.phase}>
            <button data-step={k} onClick={() => goToStep(k)} aria-current={k === current ? "step" : undefined} title={stepLabel(entry, step)}>
              <span className="dot" aria-hidden />
              <span className="sr">{stepLabel(entry, step)}</span>
            </button>
          </li>
        ))}
      </ol>
      <span className="step-count">{t("lesson.count", { n: current + 1, total: steps.length })}</span>
    </nav>
  );
}

/** Back and Next at the foot of a step. Next is the page's one obvious action once the step's question is answered. */
function StepNav({ store, ready = true }: { store: CodexStore; ready?: boolean }) {
  const entry = store((s) => s.entry);
  const current = store(stepIndex);
  const { nextStep, prevStep } = store.getState();
  const steps = lessonSteps(entry);
  const finishing = steps[current + 1]?.phase === "recap";
  return (
    <div className="step-nav">
      <button className="step-back" data-action="back" onClick={prevStep} disabled={current === 0} title={t("lesson.keys")}>
        <PrevIcon />
        <span>{t("lesson.back")}</span>
      </button>
      <button className={`step-next${ready ? " primary" : ""}`} data-action="next" onClick={nextStep} title={t("lesson.keys")}>
        <span>{t(finishing ? "lesson.finish" : "lesson.next")}</span>
        <NextIcon />
      </button>
    </div>
  );
}

type HeadingRef = { heading: React.RefObject<HTMLHeadingElement | null> };

function BeginCard({ store, heading }: { store: CodexStore } & HeadingRef) {
  const entry = store((s) => s.entry);
  const resume = store((s) => s.resume);
  const { nextStep, goToStop } = store.getState();
  const hook = entry.hook!;
  const checks = entry.tour.reduce((n, s) => n + (s.predict ? 1 : 0) + (s.explain ? 1 : 0), 0);
  const meta = [
    entry.minutes ? t("lesson.minutes", { n: entry.minutes }) : null,
    t("lesson.steps", { n: entry.tour.length }),
    checks ? t("lesson.checks", { n: checks }) : null,
  ].filter(Boolean);
  return (
    <div className="begin">
      <p className="check-kind">{t("lesson.hook")}</p>
      <h2 ref={heading} tabIndex={-1} className="hook">
        {hook.question}
      </h2>
      {hook.text && (
        <p className="hook-text">
          <LiveText store={store} text={hook.text} />
        </p>
      )}
      <p className="lesson-meta">{meta.join(" · ")}</p>
      <div className="begin-actions">
        <button className="step-next primary" data-action="begin" onClick={nextStep}>
          <span>{t("lesson.begin")}</span>
          <NextIcon />
        </button>
        {resume !== null && (
          <button className="quiet" data-action="resume" onClick={() => goToStop(resume)}>
            {t("lesson.continue", { n: resume + 1 })}
          </button>
        )}
      </div>
    </div>
  );
}

function StopPage({ store, heading }: { store: CodexStore } & HeadingRef) {
  const entry = store((s) => s.entry);
  const stop = store((s) => s.stop);
  const here = entry.tour[stop];
  const answered = store((s) => {
    const p = here?.predict;
    return !p || s.progress.answers[s.entry.id]?.[here.id]?.key === p.key;
  });
  if (!here) return null;
  return (
    <div className="narrative">
      <h2 ref={heading} tabIndex={-1}>
        {here.title}
      </h2>
      <p>
        <LiveText store={store} text={here.text} />
      </p>
      {here.predict && <PredictCheck store={store} stop={here} predict={here.predict} />}
      {here.explain && <ExplainCheck store={store} stop={here} explain={here.explain} />}
      <StepNav store={store} ready={answered} />
    </div>
  );
}

/** A confident wrong answer in this entry, the kind most worth remembering (hypercorrection). */
function surprise(entry: Entry, progress: Progress) {
  let best: { question: string; picked: string; answer: string; conf: number } | null = null;
  for (const stop of entry.tour) {
    const p = stop.predict;
    const a = p && progress.answers[entry.id]?.[stop.id];
    if (!p || !a || a.key !== p.key || a.correct || (a.conf ?? 0) < 1 || !p.options[a.choice]) continue;
    if (!best || a.conf! > best.conf) {
      best = { question: p.question, picked: p.options[a.choice], answer: p.options[p.answer], conf: a.conf! };
    }
  }
  return best;
}

/** The day to come back: when this entry's next review card is due (tomorrow, when none is waiting). */
function comeBackDay(entry: Entry, progress: Progress): number {
  const now = today();
  const due = Object.entries(progress.cards)
    .filter(([id, card]) => id.split(":")[1] === entry.id && card.due > now)
    .map(([, card]) => card.due);
  return due.length ? Math.min(...due) : now + 1;
}

function weekday(day: number): string {
  return new Intl.DateTimeFormat(formatLocale(), { weekday: "long", timeZone: "UTC" }).format(new Date(day * 86_400_000));
}

function Recap({ store, heading }: { store: CodexStore } & HeadingRef) {
  const entry = store((s) => s.entry);
  const index = store((s) => s.index);
  const progress = store((s) => s.progress);
  const goToStep = store((s) => s.goToStep);
  const { next } = useMemo(() => neighbours(index, entry.id), [index, entry.id]);
  const surprised = surprise(entry, progress);
  // "What you now know" heads the recap lines; a page without any just ends its lesson.
  const lines = entry.recap?.length ? entry.recap : null;
  return (
    <div className="recap">
      <div className="recap-head">
        <h2 ref={heading} tabIndex={-1}>
          {t(lines ? "recap.title" : "recap.end")}
        </h2>
        <Stamp label={t("recap.stampLabel", { number: entryNumber(entry.number) })} />
      </div>
      {lines && (
        <ul className="recap-lines">
          {lines.map((line, i) => (
            <li key={i}>
              <LiveText store={store} text={line} />
            </li>
          ))}
        </ul>
      )}
      {surprised && (
        <div className="surprise">
          <h3>{t("recap.surprise")}</h3>
          <p className="q">{surprised.question}</p>
          <p>{t("recap.surpriseText", { picked: surprised.picked, answer: surprised.answer })}</p>
        </div>
      )}
      <p className="come-back">{t("recap.comeBack", { day: weekday(comeBackDay(entry, progress)) })}</p>
      {next ? (
        <a className="recap-next" href={entryHref(next.id)} data-entry={next.id}>
          <span className="recap-next-label">
            {t("recap.next")}
            <NextIcon />
          </span>
          <span className="recap-next-title">
            {entryNumber(next.number)} {next.title}
          </span>
          {next.hook && <span className="recap-next-hook">{next.hook}</span>}
        </a>
      ) : (
        <p className="recap-last">{t("recap.last")}</p>
      )}
      <button className="quiet recap-again" data-action="again" onClick={() => goToStep(0)}>
        {t("recap.again")}
      </button>
    </div>
  );
}

/** An ink stamp pressed onto the page; it simply appears, without the press, under reduced motion. */
export function Stamp({ label }: { label: string }) {
  return (
    <div className={`stamp${params.motion ? "" : " still"}`} role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" aria-hidden focusable={false}>
        <circle cx="50" cy="50" r="45" />
        <circle cx="50" cy="50" r="38" className="inner" />
        <path d="M33 52 45 63 68 38" className="tick" />
      </svg>
      <span className="stamp-word" aria-hidden>
        {t("recap.stamp")}
      </span>
    </div>
  );
}
