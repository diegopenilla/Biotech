import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** How long the pointer rests on a control before its tip shows, ms. */
const DELAY = 350;
/** Space between a tip and its control, and between a tip and the window's edge, px. */
const GAP = 8;

/**
 * The names of icon-only controls, in the atlas's own small paper tips (not the browser's
 * `title` tooltips, which are slow, look like the system's and never show on touch). A control
 * gives its tip as `data-tip` and keeps its `aria-label`: the tip is for the eye only. It shows
 * under the control once the pointer has rested there, at once on keyboard focus, and goes on
 * a press, Escape, scrolling or leaving. One layer serves the whole page.
 */
export function Tips() {
  const [tip, setTip] = useState<{ text: string; el: HTMLElement } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    let target: HTMLElement | null = null;
    const owner = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tip]") : null);
    const show = (el: HTMLElement, wait: number) => {
      target = el;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const text = el.dataset.tip ?? "";
        // An open menu covers its tip's place; a control whose words already say it, or that
        // a note on screen describes (aria-describedby), needs none.
        const said = el.textContent?.trim() === text || el.hasAttribute("aria-describedby");
        setTip(el.isConnected && text && !said && el.getAttribute("aria-expanded") !== "true" ? { text, el } : null);
      }, wait);
    };
    const hide = () => {
      target = null;
      window.clearTimeout(timer);
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      const el = owner(e);
      if (e.pointerType === "mouse" && el && el !== target) show(el, DELAY);
    };
    const out = (e: PointerEvent) => {
      if (target && !(e.relatedTarget instanceof Node && target.contains(e.relatedTarget))) hide();
    };
    const focus = (e: FocusEvent) => {
      const el = owner(e);
      if (el?.matches(":focus-visible")) show(el, 0);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);

  // Under the control (above it if there is no room below), never past the window's edges.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const r = tip.el.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, GAP), window.innerWidth - GAP - w);
    const below = r.bottom + GAP;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(below + h > window.innerHeight - GAP ? r.top - GAP - h : below)}px`;
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div className="tip" role="tooltip" ref={box}>
      {tip.text}
    </div>,
    document.body,
  );
}
