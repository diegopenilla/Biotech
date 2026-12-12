import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CodexIndex } from "../content/schema";
import { t } from "../i18n";
import { entryHref, params, reviewHref } from "../state/params";
import { commitProgress, dueByEntry, readProgress, type Progress } from "../state/progress";
import { ContentsView, entryNumber } from "./Contents";
import { cloudLayout, shelfLayout, type Layout, type Specimen } from "./homeLayout";
import { MarkIcon, NextIcon } from "./icons";
import { loadInk, reducedMotion, turnRound, type Ink } from "./inks";
import { LanguageControl } from "./LanguageMenu";
import { LegalLinks } from "./LegalLinks";
import { chapterOf, readingOrder, unitGroups, type IndexEntry } from "./nav";

/**
 * The home page, at the bare address: what the atlas is, a way in (where the learner left
 * off, or the first page with a lesson's opening question), the review cards due, and the
 * cabinet: every specimen ready to open, drawn to one true scale. Each specimen is a link to
 * its page; pointing at one turns it round and names it (on a touch screen the first tap
 * names it and the second opens it). The ones already opened carry a small mark. The Contents
 * are in the top bar too, to find a specimen by its name.
 */
export function Home({ index }: { index: CodexIndex }) {
  const [progress, setProgress] = useState(() => readProgress(params.persist));
  const setSecond = (lang: string | null) =>
    setProgress((p) =>
      commitProgress(params.persist, p, (q) => {
        const { second: _, ...settings } = q.settings; // the other settings stay
        return { ...q, settings: lang ? { ...settings, second: lang } : settings };
      }),
    );
  const ready = useMemo(() => readingOrder(index).filter((e) => e.status === "available"), [index]);
  const last = ready.find((e) => e.id === progress.last?.entry);
  // Nothing read yet: the first page that opens with a question (a hook), else the first page.
  const start = last ?? ready.find((e) => e.hook) ?? ready[0];
  // Review cards due today, and the page with the most of them to start the review on.
  const due = dueByEntry(progress);
  const dueHere = ready.filter((e) => due.has(e.id));
  const dueCount = dueHere.reduce((n, e) => n + due.get(e.id)!, 0);
  const review = [...dueHere].sort((a, b) => due.get(b.id)! - due.get(a.id)!)[0];
  const phone = useNarrow();
  // A first visit's way in leads with what the lesson is about in plain words, its name and length under them.
  const invite = !last ? start?.invite : undefined;
  const steps = (
    <ol className="home-steps" aria-label={t("home.steps")}>
      <li>{t("home.step1")}</li>
      <li>{t("home.step2")}</li>
      <li>{t("home.step3")}</li>
    </ol>
  );

  return (
    <div className="home">
      <header className="home-top">
        <span className="wordmark">
          <MarkIcon />
          <span className="wordmark-name">{t("app.name")}</span>
          <span className="wordmark-tag">{t("home.tagline")}</span>
        </span>
        <span className="home-top-gap" />
        <div className="home-tools">
          <ContentsView index={index} current={null} progress={progress} />
          <LanguageControl locales={index.locales} second={progress.settings.second ?? null} setSecond={setSecond} />
        </div>
      </header>
      <main className="home-main">
        <section className="home-copy">
          <p className="home-eyebrow">{t("home.eyebrow")}</p>
          <h1 className="home-headline" tabIndex={-1}>{t("home.headline")}</h1>
          <p className="home-lede">{t("home.lede")}</p>
          {start && (
            <p className="home-way-in">
              <a className="home-start" href={entryHref(start.id)} data-entry={start.id}>
                {invite ? (
                  <span className="home-start-words">
                    <span>{t("home.startInvite", { invite })}</span>
                    <small>
                      {start.title}
                      {start.minutes && ` · ${t("lesson.minutes", { n: start.minutes })}`}
                    </small>
                  </span>
                ) : (
                  t(last ? "home.continue" : "home.start", { title: start.title })
                )}
                <NextIcon />
              </a>
              <span className="home-or">{t("home.orPick")}</span>
            </p>
          )}
          {review && (
            <p className="home-due">
              <a className="home-review" href={reviewHref(review.id)} data-action="review">
                {t("home.due", { n: dueCount })}
                <NextIcon />
              </a>
            </p>
          )}
          {/* On phones the steps follow the cabinet, so the cabinet starts in the first screen. */}
          {!phone && steps}
        </section>
        <Cabinet index={index} entries={ready} progress={progress} after={phone ? steps : null} />
      </main>
      <footer className="home-foot">
        <LegalLinks className="home-legal" />
      </footer>
    </div>
  );
}

/** Slide a specimen's name sideways, if need be, so all of it stays on screen (long names, narrow phones). */
function fitTag(spec: HTMLElement) {
  const tag = spec.querySelector<HTMLElement>(".cab-tag");
  if (!tag) return;
  // Measured where it would sit unshifted, without the slide animating the measurement.
  tag.style.transition = "none";
  tag.style.setProperty("--shift", "0px");
  const r = tag.getBoundingClientRect();
  const margin = 8;
  const right = document.documentElement.clientWidth - margin;
  const shift = r.left < margin ? margin - r.left : r.right > right ? right - r.right : 0;
  tag.style.setProperty("--shift", `${Math.round(shift)}px`);
  void tag.offsetWidth;
  tag.style.transition = "";
}

type Arrangement = "cloud" | "shelves";
const ARRANGEMENTS: Arrangement[] = ["cloud", "shelves"];
const SPOTLIGHT_MS = 3400;
/** How many times the spotlight names a specimen before it stops for good. */
const SPOTLIGHTS = 3;

const NARROW = "(max-width: 900px)";
const narrow = () => window.matchMedia(NARROW).matches;

/** Whether the page is laid out for a phone (one column), kept up to date. */
function useNarrow() {
  const [phone, setPhone] = useState(narrow);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const change = () => setPhone(mq.matches);
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);
  return phone;
}

/** What the learner has done with a specimen: opened its page, or finished its lesson. */
function markOf(progress: Progress, id: string): "seen" | "done" | null {
  if (progress.done[id] !== undefined) return "done";
  return progress.visited[id]?.length || progress.discovered[id]?.length ? "seen" : null;
}

function Cabinet({ index, entries, progress, after }: {
  index: CodexIndex;
  entries: IndexEntry[];
  progress: Progress;
  /** Shown under the cabinet and its scale. */
  after?: React.ReactNode;
}) {
  const field = useRef<HTMLDivElement>(null);
  const headId = useId();
  const keysId = useId();
  const [arrange, setArrange] = useState<Arrangement>("cloud");
  // On a touch screen the first tap names a specimen and the second opens it.
  const [named, setNamed] = useState<string | null>(null);
  const pointer = useRef("");
  const [size, setSize] = useState<{ w: number; h: number; phone: boolean } | null>(null);
  const [drawn, setDrawn] = useState<Map<string, Ink> | null>(null);
  // Try again after the drawings could not be fetched.
  const [attempt, setAttempt] = useState(0);
  // The one specimen the Tab key stops at (arrow keys move it): the last one focused, else the first.
  const [active, setActive] = useState<string | null>(null);

  // Every specimen's resting drawing (its side view), before anything is laid out.
  useEffect(() => {
    let live = true;
    setDrawn(null);
    const shown = entries.filter((e) => e.thumbnail);
    Promise.all(shown.map((e) => loadInk(e.thumbnail!).then((ink) => [e.id, ink] as const, () => null))).then((all) => {
      if (live) setDrawn(new Map(all.filter((x) => x !== null)));
    });
    return () => void (live = false);
  }, [entries, attempt]);
  // None of them arrived: say so, with Try again, instead of an empty cabinet.
  const failed = drawn !== null && drawn.size === 0 && entries.some((e) => e.thumbnail);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const phone = narrow();
      const w = el.clientWidth;
      // On phones the page scrolls and the cabinet takes the height it needs.
      setSize((s) => {
        const h = phone ? Math.round(w * 1.15) : el.clientHeight;
        return s && s.w === w && s.h === h && s.phone === phone ? s : { w, h, phone };
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el.parentElement ?? el);
    measure();
    return () => ro.disconnect();
  }, []);

  const units = useMemo(
    () =>
      unitGroups(index)
        .map((u) => ({ id: u.id, title: u.title, ids: u.chapters.flatMap((c) => c.entries.map((e) => e.id)) }))
        .filter((u) => u.ids.length),
    [index],
  );

  const layout = useMemo((): Layout | null => {
    if (!size || !drawn?.size || size.w < 40 || size.h < 40) return null;
    const spec = (id: string): Specimen | null => {
      const ink = drawn.get(id);
      return ink ? { id, w: ink.w, h: ink.h } : null;
    };
    if (arrange === "cloud") {
      return cloudLayout([...drawn.keys()].map((id) => spec(id)!), size.w, size.h);
    }
    const seen = new Set<string>();
    const shelves = units.map((u) => ({
      id: u.id,
      specs: u.ids.filter((id) => !seen.has(id) && seen.add(id)).map(spec).filter((s) => s !== null),
    }));
    return shelfLayout(shelves.filter((u) => u.specs.length), size.w, size.h, size.phone);
  }, [size, drawn, arrange, units]);

  // The page counts as drawn (the turn into it may finish) once the cabinet is laid out. Every
  // name, shown or not, is slid on screen: a hidden one past the edge would still widen the page.
  useEffect(() => {
    if (!layout) return;
    let live = true;
    const fitAll = () => live && field.current?.querySelectorAll<HTMLElement>(".cab-spec").forEach(fitTag);
    fitAll();
    void document.fonts?.ready.then(fitAll); // the handwriting font widens the names once it loads
    // Again once the specimens have moved to a new arrangement (codex.css: 0.8 s).
    const settled = window.setTimeout(fitAll, 900);
    document.body.dataset.ready = "1";
    return () => {
      live = false;
      window.clearTimeout(settled);
    };
  }, [layout]);

  // A name just tapped gains its "tap again" line: slide it on screen again.
  useLayoutEffect(() => {
    const el = named ? field.current?.querySelector<HTMLElement>(`.cab-spec[data-entry="${CSS.escape(named)}"]`) : null;
    if (el) fitTag(el);
  }, [named]);

  // Turning a specimen round: its orbit drawings in turn, then back to its resting drawing.
  const imgs = useRef(new Map<string, HTMLImageElement>());
  const spins = useRef(new Map<string, () => void>());
  const stopSpin = (id: string) => {
    spins.current.get(id)?.();
    spins.current.delete(id);
  };
  const spin = (e: IndexEntry, turns: number, done?: () => void) => {
    if (!e.pack || !layout || reducedMotion()) return;
    const scale = layout.scale;
    const rest = drawn?.get(e.id);
    const show = (ink: Ink | null) => {
      const img = imgs.current.get(e.id);
      const now = ink ?? rest;
      if (!img || !now) return;
      img.src = now.url;
      // At rest the drawing fills its place (codex.css); a turning view has its own size.
      img.style.width = ink ? `${ink.w * scale}px` : "";
      img.style.height = ink ? `${ink.h * scale}px` : "";
    };
    stopSpin(e.id);
    spins.current.set(e.id, turnRound(e.pack, turns, show, done));
  };
  // A new arrangement or scale: every specimen back at rest.
  useEffect(() => () => [...spins.current.keys()].forEach(stopSpin), [layout]);

  // The spotlight: a few times, a few seconds apart, a specimen in view turns once and says its
  // name, to show that they can be pointed at. It ends for good once the learner points, taps,
  // presses a key or moves to Shelves, and waits while the pointer rests on the words beside it.
  const spot = useRef<{ el: HTMLElement | null; id: string | null; fade: number; shown: number }>({
    el: null,
    id: null,
    fade: 0,
    shown: 0,
  });
  const [spotOver, setSpotOver] = useState(false);
  /** Put the spotlit name away at once (another is being named). */
  const unlight = () => {
    const s = spot.current;
    window.clearTimeout(s.fade);
    s.el?.classList.remove("lit");
    if (s.id) stopSpin(s.id);
    s.el = null;
    s.id = null;
  };
  /** The learner has started: no more spotlight. */
  const endSpotlight = () => {
    unlight();
    setSpotOver(true);
  };
  useEffect(() => {
    if (!layout || spotOver || arrange !== "cloud" || reducedMotion()) return;
    const end = () => setSpotOver(true);
    document.addEventListener("pointerdown", end);
    document.addEventListener("keydown", end);
    const timer = window.setInterval(() => {
      const el = field.current;
      const s = spot.current;
      if (s.shown >= SPOTLIGHTS) return window.clearInterval(timer);
      if (!el || document.hidden || document.querySelector(".home-copy:hover")) return;
      if (el.querySelector(".cab-spec:hover, .cab-spec:focus-visible, .cab-spec.named")) return;
      // Only one whose name would be seen whole: inside the window, with room under it.
      const view = [...el.querySelectorAll<HTMLElement>(".cab-spec")].filter((x) => {
        const r = x.getBoundingClientRect();
        return r.top >= 0 && r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight - 70;
      });
      const pick = view[Math.floor(Math.random() * view.length)];
      const e = entries.find((x) => x.id === pick?.dataset.entry);
      if (!pick || !e) return;
      unlight();
      s.el = pick;
      s.id = e.id;
      s.shown += 1;
      fitTag(pick);
      pick.classList.add("lit");
      spin(e, 1, () => (s.fade = window.setTimeout(() => pick.classList.remove("lit"), 900)));
    }, SPOTLIGHT_MS);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("pointerdown", end);
      document.removeEventListener("keydown", end);
      unlight();
    };
  }, [layout, entries, spotOver, arrange]); // eslint-disable-line react-hooks/exhaustive-deps

  // A tap anywhere but the specimen just named puts its name away.
  useEffect(() => {
    if (!named) return;
    const away = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.(".cab-spec")?.getAttribute("data-entry") === named) return;
      stopSpin(named);
      setNamed(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [named]); // eslint-disable-line react-hooks/exhaustive-deps

  // The specimens drift a little against the pointer, the small ones more, as if nearer.
  const drift = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || reducedMotion()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };

  // The keyboard: Tab reaches the cabinet once; the arrow keys go to the nearest specimen that
  // way (as laid out on screen), Home and End to the first and last in reading order.
  const placed = layout ? entries.filter((e) => drawn?.has(e.id) && layout.at.has(e.id)) : [];
  const tabStop = placed.some((e) => e.id === active) ? active : placed[0]?.id;
  const arrows = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const from = (ev.target as Element).closest<HTMLElement>(".cab-spec")?.dataset.entry;
    const here = from ? layout?.at.get(from) : undefined;
    if (!layout || !from || !here || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    let to: string | undefined;
    if (ev.key === "Home") to = placed[0]?.id;
    else if (ev.key === "End") to = placed[placed.length - 1]?.id;
    else {
      const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[ev.key];
      if (!way) return;
      let best = Infinity;
      for (const e of placed) {
        const at = layout.at.get(e.id)!;
        const dx = at.x - here.x;
        const dy = at.y - here.y;
        const along = dx * way[0] + dy * way[1];
        if (e.id === from || along <= 0) continue;
        // Straight ahead first: a specimen off to the side counts as further away.
        const score = along + 2.5 * Math.abs(dx * way[1] - dy * way[0]);
        if (score < best) [best, to] = [score, e.id];
      }
    }
    ev.preventDefault(); // the page does not scroll, even with nothing further that way
    if (!to || to === from) return;
    setActive(to);
    field.current?.querySelector<HTMLElement>(`.cab-spec[data-entry="${CSS.escape(to)}"]`)?.focus();
  };

  const biggest = drawn ? Math.max(...[...drawn.values()].map((i) => Math.max(i.w, i.h)), 1) : 1;
  const rank = useMemo(() => {
    const ids = drawn ? [...drawn.entries()].sort((a, b) => Math.max(b[1].w, b[1].h) - Math.max(a[1].w, a[1].h)).map(([id]) => id) : [];
    return new Map(ids.map((id, i) => [id, i]));
  }, [drawn]);
  const unitTitle = new Map(units.map((u) => [u.id, u.title]));
  // On touch screens a small specimen takes a press up to 44px across (codex.css), but never over
  // another's drawing: the square stops short of the nearest one.
  const hits = useMemo(() => {
    const out = new Map<string, number>();
    if (!layout || !drawn) return out;
    const boxes = [...layout.at].flatMap(([id, at]) => {
      const ink = drawn.get(id);
      return ink ? [{ id, x: at.x, y: at.y, w: ink.w * layout.scale, h: ink.h * layout.scale }] : [];
    });
    for (const a of boxes) {
      let s = 44;
      for (const b of boxes) {
        if (b === a) continue;
        s = Math.min(s, 2 * Math.max(Math.abs(b.x - a.x) - b.w / 2, Math.abs(b.y - a.y) - b.h / 2));
      }
      out.set(a.id, Math.round(Math.max(s, 0)));
    }
    return out;
  }, [layout, drawn]);

  return (
    <section className="home-field" aria-labelledby={headId}>
      <h2 className="sr" id={headId}>
        {t("home.cabinet")}
      </h2>
      <div className="seg home-arrange" role="radiogroup" aria-label={t("home.arrange")}>
        {ARRANGEMENTS.map((a) => (
          <button key={a} role="radio" aria-checked={arrange === a} data-arrange={a} onClick={() => setArrange(a)}>
            {t(a === "cloud" ? "home.cloud" : "home.shelves")}
          </button>
        ))}
      </div>
      <p className="sr" id={keysId}>
        {t("home.cabinetKeys")}
      </p>
      <div
        className="cab"
        ref={field}
        role="group"
        aria-labelledby={headId}
        aria-describedby={keysId}
        data-arrange={arrange}
        style={size?.phone ? { height: arrange === "cloud" || !layout ? size.h : layout.height } : undefined}
        onPointerMove={drift}
        onPointerLeave={(e) => {
          e.currentTarget.style.setProperty("--mx", "0");
          e.currentTarget.style.setProperty("--my", "0");
        }}
        onKeyDown={arrows}
      >
        {!layout && (
          <div className="cab-wait">
            <span className={`cab-wait-mark${failed ? " still" : ""}`}>
              <MarkIcon size={40} />
            </span>
            {failed ? (
              <>
                <p role="alert">{t("app.error")}</p>
                <button className="retry" data-action="retry" onClick={() => setAttempt((n) => n + 1)}>
                  {t("app.retry")}
                </button>
              </>
            ) : (
              <p role="status">{t("home.loading")}</p>
            )}
          </div>
        )}
        {layout &&
          arrange === "shelves" &&
          layout.shelves.map((s, i) => (
            <div key={i} className="cab-shelf" style={{ top: s.y }}>
              {s.unit && s.label !== undefined && (
                <span className="cab-unit" style={{ top: s.label - s.y }}>
                  {unitTitle.get(s.unit)}
                </span>
              )}
            </div>
          ))}
        {layout &&
          entries.map((e) => {
            const ink = drawn?.get(e.id);
            const at = layout.at.get(e.id);
            if (!ink || !at) return null;
            const w = ink.w * layout.scale;
            const h = ink.h * layout.scale;
            const chapter = chapterOf(index, e.id);
            const name = `${entryNumber(e.number)} ${e.title}`;
            const n = rank.get(e.id) ?? 0;
            const mark = markOf(progress, e.id);
            return (
              <a
                key={e.id}
                className={`cab-spec${named === e.id ? " named" : ""}`}
                href={entryHref(e.id)}
                tabIndex={e.id === tabStop ? 0 : -1}
                data-entry={e.id}
                data-mark={mark ?? undefined}
                aria-label={mark ? t(mark === "done" ? "home.specDone" : "home.specSeen", { name }) : name}
                style={
                  {
                    left: at.x - w / 2,
                    top: at.y - h / 2,
                    width: w,
                    height: h,
                    "--depth": (1 - Math.max(ink.w, ink.h) / biggest).toFixed(2),
                    "--arrive": `${(0.1 + n * 0.035).toFixed(2)}s`,
                    "--bob": `${(-((n * 0.618) % 1) * 7).toFixed(2)}s`,
                    "--hit": `${hits.get(e.id) ?? 0}px`,
                    // The cloud packs drawings, not their boxes, so a small one can sit in a big one's empty
                    // corner: smaller drawings lie on top, so the one under the pointer is the one it names.
                    "--z": Math.min(2, Math.floor((3 * n) / Math.max(1, rank.size))),
                  } as React.CSSProperties
                }
                onPointerDown={(ev) => void (pointer.current = ev.pointerType)}
                onPointerCancel={() => void (pointer.current = "")}
                onPointerEnter={(ev) => {
                  if (ev.pointerType === "touch") return; // a tap names it instead (onClick)
                  endSpotlight();
                  fitTag(ev.currentTarget);
                  spin(e, Infinity);
                }}
                onPointerLeave={(ev) => ev.pointerType !== "touch" && stopSpin(e.id)}
                onClick={(ev) => {
                  const touch = pointer.current === "touch";
                  pointer.current = "";
                  if (!touch || named === e.id) return; // opens the page (App.tsx turns to it)
                  ev.preventDefault();
                  endSpotlight();
                  if (named) stopSpin(named);
                  setNamed(e.id);
                  fitTag(ev.currentTarget);
                  spin(e, Infinity);
                }}
                onFocus={(ev) => {
                  endSpotlight();
                  setActive(e.id);
                  fitTag(ev.currentTarget);
                  spin(e, Infinity);
                }}
                onBlur={() => stopSpin(e.id)}
              >
                <span className="cab-arrive">
                  <span className="cab-ink">
                    <img
                      ref={(img) => void (img ? imgs.current.set(e.id, img) : imgs.current.delete(e.id))}
                      src={ink.url}
                      alt=""
                      draggable={false}
                    />
                    {mark && <CabMark mark={mark} />}
                  </span>
                </span>
                <span className="cab-tag" aria-hidden>
                  <b>{e.title}</b>
                  <small>
                    {entryNumber(e.number)}
                    {chapter && ` · ${chapter.title}`}
                  </small>
                  {named === e.id && (
                    <span className="cab-again">
                      {t("home.tapAgain")}
                      <NextIcon />
                    </span>
                  )}
                </span>
              </a>
            );
          })}
      </div>
      {layout && (
        <p className="home-scale">
          <span className="home-scale-bar" style={{ width: 100 * layout.scale }} aria-hidden />
          <span>{t("home.scaleBar")}</span>
          <span className="home-scale-note">{t("home.scaleNote")}</span>
        </p>
      )}
      {after}
    </section>
  );
}

/** A specimen's mark: a small ink tick once its page was opened, the recap's seal once its lesson is done. */
function CabMark({ mark }: { mark: "seen" | "done" }) {
  return (
    <svg className={`cab-mark ${mark}`} viewBox="0 0 100 100" aria-hidden focusable={false}>
      {mark === "done" && <circle cx="50" cy="50" r="44" />}
      {mark === "done" && <circle cx="50" cy="50" r="35" className="inner" />}
      <path d={mark === "done" ? "M33 52 45 63 68 38" : "M22 54 42 74 80 28"} className="tick" />
    </svg>
  );
}
