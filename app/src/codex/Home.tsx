import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { asset, loadMeta } from "../content/load";
import type { CodexIndex } from "../content/schema";
import { t } from "../i18n";
import { entryHref, params } from "../state/params";
import { commitProgress, readProgress } from "../state/progress";
import { entryNumber } from "./Contents";
import { cloudLayout, shelfLayout, type Layout, type Specimen } from "./homeLayout";
import { MarkIcon, NextIcon } from "./icons";
import { LanguageControl } from "./LanguageMenu";
import { LegalLinks } from "./LegalLinks";
import { chapterOf, readingOrder, unitGroups, type IndexEntry } from "./nav";

/**
 * The home page, at the bare address: what the atlas is, a way in (where the learner left
 * off, or the first page), and the cabinet: every specimen ready to open, drawn to one true
 * scale. Each specimen is a link to its page; pointing at one turns it round and names it.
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
  const start = last ?? ready[0];

  return (
    <div className="home">
      <header className="home-top">
        <span className="wordmark">
          <MarkIcon />
          <span className="wordmark-name">{t("app.name")}</span>
          <span className="wordmark-tag">{t("home.tagline")}</span>
        </span>
        <span className="home-top-gap" />
        <LanguageControl locales={index.locales} second={progress.settings.second ?? null} setSecond={setSecond} />
      </header>
      <main className="home-main">
        <section className="home-copy">
          <p className="home-eyebrow">{t("home.eyebrow")}</p>
          <h1 className="home-headline" tabIndex={-1}>{t("home.headline")}</h1>
          <p className="home-lede">{t("home.lede")}</p>
          {start && (
            <p className="home-way-in">
              <a className="home-start" href={entryHref(start.id)} data-entry={start.id}>
                {t(last ? "home.continue" : "home.start", { title: start.title })}
                <NextIcon />
              </a>
              <span className="home-or">{t("home.orPick")}</span>
            </p>
          )}
          <ol className="home-steps" aria-label={t("home.steps")}>
            <li>{t("home.step1")}</li>
            <li>{t("home.step2")}</li>
            <li>{t("home.step3")}</li>
          </ol>
        </section>
        <Cabinet index={index} entries={ready} />
      </main>
      <footer className="home-foot">
        <LegalLinks className="home-legal" />
      </footer>
    </div>
  );
}

/** One ink drawing, ready to show: an object URL and its size in ångström (its viewBox). */
interface Ink {
  url: string;
  w: number;
  h: number;
}

const inks = new Map<string, Promise<Ink>>();

function loadInk(path: string): Promise<Ink> {
  let ink = inks.get(path);
  if (!ink) {
    ink = fetch(asset(path))
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${path}: HTTP ${r.status}`))))
      .then((svg) => {
        const box = /viewBox="([^"]+)"/.exec(svg)?.[1].split(/[\s,]+/).map(Number) ?? [];
        if (box.length !== 4 || !(box[2] > 0 && box[3] > 0)) throw new Error(`${path}: no viewBox`);
        return { url: URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), w: box[2], h: box[3] };
      });
    ink.catch(() => inks.delete(path));
    inks.set(path, ink);
  }
  return ink;
}

/** The drawings of a specimen turning round (its pack's orbit views), loaded on first use. */
const orbits = new Map<string, Promise<Ink[]>>();

function loadOrbit(pack: string): Promise<Ink[]> {
  let frames = orbits.get(pack);
  if (!frames) {
    frames = loadMeta(pack).then((meta) => Promise.all(meta.orbit.map((o) => loadInk(pack + o.ink))));
    frames.catch(() => orbits.delete(pack));
    orbits.set(pack, frames);
  }
  return frames;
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
const FRAME_MS = 130;
const SPOTLIGHT_MS = 3400;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrow = () => window.matchMedia("(max-width: 900px)").matches;

function Cabinet({ index, entries }: { index: CodexIndex; entries: IndexEntry[] }) {
  const field = useRef<HTMLDivElement>(null);
  const [arrange, setArrange] = useState<Arrangement>("cloud");
  const [size, setSize] = useState<{ w: number; h: number; phone: boolean } | null>(null);
  const [drawn, setDrawn] = useState<Map<string, Ink> | null>(null);

  // Every specimen's resting drawing (its side view), before anything is laid out.
  useEffect(() => {
    let live = true;
    const shown = entries.filter((e) => e.thumbnail);
    Promise.all(shown.map((e) => loadInk(e.thumbnail!).then((ink) => [e.id, ink] as const, () => null))).then((all) => {
      if (live) setDrawn(new Map(all.filter((x) => x !== null)));
    });
    return () => void (live = false);
  }, [entries]);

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
    if (!size || !drawn || size.w < 40 || size.h < 40) return null;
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
    let timer = 0;
    let stopped = false;
    const show = (ink: Ink | undefined) => {
      const img = imgs.current.get(e.id);
      if (!img || !ink) return;
      img.src = ink.url;
      // At rest the drawing fills its place (codex.css); a turning view has its own size.
      img.style.width = ink === rest ? "" : `${ink.w * scale}px`;
      img.style.height = ink === rest ? "" : `${ink.h * scale}px`;
    };
    const stop = () => {
      stopped = true;
      window.clearInterval(timer);
      show(rest);
    };
    stopSpin(e.id);
    spins.current.set(e.id, stop);
    loadOrbit(e.pack).then(
      (frames) => {
        if (stopped || !frames.length) return;
        let frame = 0;
        let left = turns * frames.length;
        timer = window.setInterval(() => {
          show(frames[++frame % frames.length]);
          if (--left <= 0) {
            stop();
            done?.();
          }
        }, FRAME_MS);
      },
      () => undefined, // no orbit drawings: the specimen stays still
    );
  };
  // A new arrangement or scale: every specimen back at rest.
  useEffect(() => () => [...spins.current.keys()].forEach(stopSpin), [layout]);

  // Every few seconds, while nobody is pointing at one, a specimen turns once and says its name.
  useEffect(() => {
    if (!layout || reducedMotion()) return;
    let lit: HTMLElement | null = null;
    let fade = 0;
    const timer = window.setInterval(() => {
      const el = field.current;
      if (!el || document.hidden || el.querySelector(".cab-spec:hover, .cab-spec:focus-visible")) return;
      const all = el.querySelectorAll<HTMLElement>(".cab-spec");
      const pick = all[Math.floor(Math.random() * all.length)];
      const e = entries.find((x) => x.id === pick?.dataset.entry);
      if (!pick || !e) return;
      lit?.classList.remove("lit");
      window.clearTimeout(fade);
      lit = pick;
      fitTag(pick);
      pick.classList.add("lit");
      spin(e, 1, () => (fade = window.setTimeout(() => pick.classList.remove("lit"), 900)));
    }, SPOTLIGHT_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(fade);
      lit?.classList.remove("lit");
    };
  }, [layout, entries]); // eslint-disable-line react-hooks/exhaustive-deps

  // The specimens drift a little against the pointer, the small ones more, as if nearer.
  const drift = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || reducedMotion()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  };

  const biggest = drawn ? Math.max(...[...drawn.values()].map((i) => Math.max(i.w, i.h)), 1) : 1;
  const rank = useMemo(() => {
    const ids = drawn ? [...drawn.entries()].sort((a, b) => Math.max(b[1].w, b[1].h) - Math.max(a[1].w, a[1].h)).map(([id]) => id) : [];
    return new Map(ids.map((id, i) => [id, i]));
  }, [drawn]);
  const unitTitle = new Map(units.map((u) => [u.id, u.title]));

  return (
    <section className="home-field" aria-label={t("home.cabinet")}>
      <div className="seg home-arrange" role="radiogroup" aria-label={t("home.arrange")}>
        {ARRANGEMENTS.map((a) => (
          <button key={a} role="radio" aria-checked={arrange === a} data-arrange={a} onClick={() => setArrange(a)}>
            {t(a === "cloud" ? "home.cloud" : "home.shelves")}
          </button>
        ))}
      </div>
      <div
        className="cab"
        ref={field}
        data-arrange={arrange}
        style={size?.phone && layout ? { height: arrange === "cloud" ? size.h : layout.height } : undefined}
        onPointerMove={drift}
        onPointerLeave={(e) => {
          e.currentTarget.style.setProperty("--mx", "0");
          e.currentTarget.style.setProperty("--my", "0");
        }}
      >
        {layout &&
          arrange === "shelves" &&
          layout.shelves.map((s, i) => (
            <div key={i} className="cab-shelf" style={{ top: s.y }}>
              {s.unit && <span className="cab-unit">{unitTitle.get(s.unit)}</span>}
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
            return (
              <a
                key={e.id}
                className="cab-spec"
                href={entryHref(e.id)}
                data-entry={e.id}
                aria-label={name}
                style={
                  {
                    left: at.x - w / 2,
                    top: at.y - h / 2,
                    width: w,
                    height: h,
                    "--depth": (1 - Math.max(ink.w, ink.h) / biggest).toFixed(2),
                    "--arrive": `${(0.1 + n * 0.035).toFixed(2)}s`,
                    "--bob": `${(-((n * 0.618) % 1) * 7).toFixed(2)}s`,
                  } as React.CSSProperties
                }
                onPointerEnter={(ev) => {
                  fitTag(ev.currentTarget);
                  spin(e, Infinity);
                }}
                onPointerLeave={() => stopSpin(e.id)}
                onFocus={(ev) => {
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
                  </span>
                </span>
                <span className="cab-tag" aria-hidden>
                  <b>{e.title}</b>
                  <small>
                    {entryNumber(e.number)}
                    {chapter && ` · ${chapter.title}`}
                  </small>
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
    </section>
  );
}
