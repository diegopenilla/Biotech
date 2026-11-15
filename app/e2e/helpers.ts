import { expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { decodeSpherePack, type SpherePack } from "../src/io/spherePack";
import { cutAt, type Cut } from "../src/render/cut";

const here = dirname(fileURLToPath(import.meta.url));
export const APP = resolve(here, "..");
export const REPO = resolve(APP, "..");

export type Rgb = [number, number, number];

export function hexRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const json = (path: string) => JSON.parse(readFileSync(resolve(APP, "public", path), "utf8"));

/** The compiled codex in a language: registry + palette (what the app itself loads). */
export const codexIndex = (lang = "en") => json(`codex/${lang}/index.json`);
export const entryJson = (id: string, lang = "en") => json(`codex/${lang}/${id}.json`);
export const availableEntries = (): string[] =>
  codexIndex().entries.filter((e: { status: string }) => e.status === "available").map((e: { id: string }) => e.id);

/**
 * The entry and the language an address names, as the app reads it (src/state/params.ts): /<entry> and
 * /<lang>/<entry>, or the older ?entry=<id>&lang=<lang>.
 */
function addressOf(address: URL | string): { entry: string | null; lang: string | null } {
  const url = typeof address === "string" ? new URL(address) : address;
  const parts = url.pathname.split("/").filter(Boolean);
  const langs: string[] = codexIndex().locales.map((l: { id: string }) => l.id);
  const lang = langs.includes(parts[0]) ? parts.shift()! : null;
  return { entry: url.searchParams.get("entry") ?? (parts.length === 1 ? parts[0] : null), lang: url.searchParams.get("lang") ?? lang };
}
export const entryOf = (address: URL | string) => addressOf(address).entry;
export const langOf = (address: URL | string) => addressOf(address).lang;

export function readPack(packDir: string, file = "l0.spk"): SpherePack {
  const buf = readFileSync(resolve(APP, "public/packs", packDir, file));
  return decodeSpherePack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

export const readMeta = (packDir: string) => json(`packs/${packDir}/meta.json`);

/** `#cut=` for a plane along unit-ish normal n through `depth` (0..0.95) of a pack's atoms, as the app makes it. */
export function cutHash(packDir: string, n: number[], depth: number): { hash: string; cut: Cut } {
  const len = Math.hypot(n[0], n[1], n[2]);
  const cut = cutAt(readPack(packDir), n.map((x) => x / len), depth);
  return { hash: `cut=${cut.join(",")}`, cut };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const boxesOverlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function sourceFiles(dir = resolve(APP, "src")): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sourceFiles(p) : [p];
  });
}

/** Navigate and wait until the requested framing has been drawn. Progress is not persisted unless asked. */
export async function openView(page: Page, query: string, errors: string[] = [], persist = false) {
  page.on("pageerror", (e) => errors.push(e.message));
  // Network failures are judged by URL below: third-party CDNs (e.g. XR controller models)
  // may be unreachable in sandboxes, but our own assets must always load.
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  page.on("requestfailed", (r) => r.url().startsWith("http://localhost") && errors.push(`request failed: ${r.url()}`));
  page.on("response", (r) => r.url().startsWith("http://localhost") && r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));
  await page.goto(`/?${persist ? "" : "persist=0&"}${query}`);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
}

/** Wait until leader labels have been laid out for the settled camera. */
export async function waitForLabels(page: Page) {
  await expect(page.locator('svg.leaders:not([data-labels=""]):not(.hidden)')).toBeAttached();
}

/**
 * Where a review screenshot goes: test-results/shots/ normally, docs/codex/ only when
 * UPDATE_DOCS=1, so a routine test run never rewrites the committed pictures.
 */
export const shotPath = (name: string) =>
  process.env.UPDATE_DOCS ? resolve(REPO, "docs/codex", `${name}.png`) : resolve(APP, "test-results/shots", `${name}.png`);

export async function screenshotPng(page: Page, path?: string): Promise<PNG> {
  return PNG.sync.read(await page.screenshot({ path }));
}

export function pixel(png: PNG, x: number, y: number): Rgb {
  const i = (Math.round(y) * png.width + Math.round(x)) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2]];
}

export function near(a: Rgb, b: Rgb, tol: number) {
  return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
}

/** Store state of the running app (exposed as window.__atlas.store). */
export function storeState<T>(page: Page, pick: string): Promise<T> {
  return page.evaluate((expr) => {
    const s = (window as any).__atlas.store.getState();
    return new Function("s", `return ${expr}`)(s);
  }, pick) as Promise<T>;
}

export interface PlacedLabel {
  part: string;
  ax: number;
  ay: number;
  x1: number;
  y1: number;
  box: { x: number; y: number; w: number; h: number };
}

/** The leader labels as drawn: anchor, leader start and text box, in canvas px. */
export async function labelGeometry(page: Page): Promise<{ items: PlacedLabel[]; canvas: { x: number; y: number; w: number; h: number } }> {
  return page.evaluate(() => {
    const svg = document.querySelector("svg.leaders") as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const items = [...svg.querySelectorAll("g.leader-label")].map((g) => {
      const line = g.querySelector("line")!;
      const circle = g.querySelector("circle")!;
      const b = (g.querySelector("text") as SVGTextElement).getBBox();
      return {
        part: g.getAttribute("data-part")!,
        ax: Number(circle.getAttribute("cx")),
        ay: Number(circle.getAttribute("cy")),
        x1: Number(line.getAttribute("x1")),
        y1: Number(line.getAttribute("y1")),
        box: { x: b.x, y: b.y, w: b.width, h: b.height },
      };
    });
    return { items, canvas: { x: r.x, y: r.y, w: r.width, h: r.height } };
  });
}

export function leadersCross(a: PlacedLabel, b: PlacedLabel): boolean {
  const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return (
    o(a.x1, a.y1, a.ax, a.ay, b.x1, b.y1) * o(a.x1, a.y1, a.ax, a.ay, b.ax, b.ay) < 0 &&
    o(b.x1, b.y1, b.ax, b.ay, a.x1, a.y1) * o(b.x1, b.y1, b.ax, b.ay, a.ax, a.ay) < 0
  );
}

/** Every label inside the canvas, no two text boxes overlapping, no two leaders crossing. */
export function expectTidyLabels({ items, canvas }: Awaited<ReturnType<typeof labelGeometry>>) {
  for (const l of items) {
    expect(l.box.x, `${l.part} starts inside the canvas`).toBeGreaterThanOrEqual(0);
    expect(l.box.y).toBeGreaterThanOrEqual(0);
    expect(l.box.x + l.box.w, `${l.part} ends inside the canvas`).toBeLessThanOrEqual(canvas.w + 1);
    expect(l.box.y + l.box.h).toBeLessThanOrEqual(canvas.h + 1);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i].box, b = items[j].box;
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(overlap, `${items[i].part} / ${items[j].part} overlap`).toBe(false);
      expect(leadersCross(items[i], items[j]), `${items[i].part} / ${items[j].part} leaders cross`).toBe(false);
    }
  }
}
