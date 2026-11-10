import { useEffect, useId, useState } from "react";
import type { Explain, Predict, TourStop } from "../content/schema";
import { t, type MessageKey } from "../i18n";
import type { CodexStore } from "../state/codex";
import { CheckIcon, CrossIcon } from "./icons";
import { LiveText } from "./LiveText";

/**
 * The checks a tour stop may hold: a prediction and an explanation. Both ask before they tell:
 *
 * - **Predict:** pick an answer, say how sure you are, and only then is it locked in and judged.
 *   The verdict is an icon and words (never colour alone), followed by that option's own
 *   feedback, the reveal, and a flight to the view that shows the answer on the model.
 * - **Explain:** put it in your own words (the text box is never saved, anywhere), then compare
 *   with a model answer and its key points, and grade yourself. Only the grade is kept.
 */

export const CONFIDENCE: readonly MessageKey[] = ["check.conf0", "check.conf1", "check.conf2"];
const GRADES: readonly MessageKey[] = ["explain.g0", "explain.g1", "explain.g2"];
type Level = 0 | 1 | 2;

export function PredictCheck({ store, stop, predict }: { store: CodexStore; stop: TourStop; predict: Predict }) {
  // The first answer given on this device counts; a question answered before opens answered.
  const saved = store((s) => {
    const a = s.progress.answers[s.entry.id]?.[stop.id];
    return a?.key === predict.key ? a : undefined;
  });
  const answer = store((s) => s.answer);
  const observe = store((s) => s.observe);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [predict.key]);
  const id = useId();
  const locked = saved !== undefined;
  const choice = locked ? saved.choice : picked;

  const lock = (conf: Level) => {
    if (picked === null) return;
    answer(stop.id, predict.key, picked, picked === predict.answer, conf);
    if (predict.observe) observe();
  };

  return (
    <aside className={`check predict${locked ? " locked" : ""}`} aria-labelledby={`${id}-q`}>
      <p className="check-kind">{t("check.label")}</p>
      <p className="q" id={`${id}-q`}>
        {predict.question}
      </p>
      <div className="options" role="group" aria-label={t("tour.prediction")}>
        {predict.options.map((o, i) => {
          const right = locked && i === predict.answer;
          const wrong = locked && i === choice && i !== predict.answer;
          return (
            <button
              key={i}
              data-option={i}
              onClick={() => !locked && setPicked(i)}
              aria-pressed={choice === i}
              aria-disabled={locked || undefined}
              className={right ? "right" : wrong ? "wrong" : ""}
            >
              {right && <CheckIcon />}
              {wrong && <CrossIcon />}
              <span>{o}</span>
              {locked && i === choice && <span className="sr"> ({t("check.yours")})</span>}
              {right && i !== choice && <span className="sr"> ({t("check.correct")})</span>}
            </button>
          );
        })}
      </div>
      {!locked && picked !== null && (
        <div className="confidence" role="group" aria-labelledby={`${id}-c`}>
          <p id={`${id}-c`}>
            {t("check.confidence")} <span className="hint">{t("check.confHint")}</span>
          </p>
          <div className="confidence-options">
            {CONFIDENCE.map((key, level) => (
              <button key={key} data-conf={level} onClick={() => lock(level as Level)}>
                {t(key)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="verdict-region" role="status" aria-live="polite">
        {locked && (
          <>
            <p className={`verdict ${saved.correct ? "right" : "wrong"}`}>
              {saved.correct ? <CheckIcon /> : <CrossIcon />}
              <span>
                {saved.correct ? t("check.right") : t("check.wrong", { answer: predict.options[predict.answer] })}
                {!saved.correct && (saved.conf ?? 0) >= 1 && <> {t("check.sureWrong")}</>}
              </span>
            </p>
            {saved.conf !== undefined && (
              <p className="you-said">{t("check.youSaid", { conf: t(CONFIDENCE[saved.conf]) })}</p>
            )}
            {predict.feedback?.[saved.choice] && (
              <p className="feedback">
                <LiveText store={store} text={predict.feedback[saved.choice]} />
              </p>
            )}
            <p className="reveal">
              <LiveText store={store} text={predict.reveal} />
            </p>
          </>
        )}
      </div>
      {locked && predict.observe && (
        <button className="check-show" data-action="observe" onClick={observe}>
          {t("check.show")}
        </button>
      )}
    </aside>
  );
}

export function ExplainCheck({ store, stop, explain }: { store: CodexStore; stop: TourStop; explain: Explain }) {
  const graded = store((s) => {
    const g = s.progress.explained[s.entry.id]?.[stop.id];
    return g?.key === explain.key ? g : undefined;
  });
  const grade = store((s) => s.explain);
  // What the learner writes lives only in this component: never stored, sent or put in the URL.
  const [draft, setDraft] = useState("");
  const [shown, setShown] = useState(graded !== undefined);
  useEffect(() => setShown(graded !== undefined), [explain.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const id = useId();
  return (
    <aside className="check explain" aria-labelledby={`${id}-q`}>
      <p className="check-kind">{t("explain.label")}</p>
      <p className="q" id={`${id}-q`}>
        {explain.prompt}
      </p>
      <label className="explain-draft">
        <span>{t("explain.yours")}</span>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          autoComplete="off"
          data-private
        />
      </label>
      {!shown ? (
        <button className="explain-show" onClick={() => setShown(true)}>
          {t("explain.show")}
        </button>
      ) : (
        <div className="explain-model">
          <h3>{t("explain.model")}</h3>
          <p>
            <LiveText store={store} text={explain.model} />
          </p>
          {explain.points.length > 0 && (
            <>
              <h4>{t("explain.points")}</h4>
              <ul>
                {explain.points.map((p, i) => (
                  <li key={i}>
                    <LiveText store={store} text={p} />
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="grade" role="group" aria-labelledby={`${id}-g`}>
            <p id={`${id}-g`}>{t("explain.grade")}</p>
            <div className="grade-options">
              {GRADES.map((key, level) => (
                <button
                  key={key}
                  data-grade={level}
                  aria-pressed={graded?.grade === level}
                  onClick={() => grade(stop.id, explain.key, level as Level)}
                >
                  {t(key)}
                </button>
              ))}
            </div>
            <p className="graded" role="status">
              {graded && t("explain.graded")}
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}
