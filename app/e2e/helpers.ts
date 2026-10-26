import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import { decodeSpherePack, type SpherePack } from "../src/io/spherePack";

const here = dirname(fileURLToPath(import.meta.url));
export const APP = resolve(here, "..");
export const REPO = resolve(APP, "..");

export function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function readPack(packId: string, file = "l0.spk"): SpherePack {
  const buf = readFileSync(resolve(APP, "public/packs", packId, file));
  return decodeSpherePack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

export function readMeta(packId: string) {
  return JSON.parse(readFileSync(resolve(APP, "public/packs", packId, "meta.json"), "utf8"));
}

/** Navigate and wait until the requested framing has been drawn. */
export async function openView(page: Page, query: string, errors: string[] = []) {
  page.on("pageerror", (e) => errors.push(e.message));
  // Network failures are judged by URL below: third-party CDNs (e.g. XR controller models)
  // may be unreachable in sandboxes, but our own assets must always load.
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  page.on("requestfailed", (r) => r.url().startsWith("http://localhost") && errors.push(`request failed: ${r.url()}`));
  page.on("response", (r) => r.url().startsWith("http://localhost") && r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));
  await page.goto(`/?${query}`);
  await expect(page.locator('body[data-ready="1"]')).toBeAttached();
}

export async function screenshotPng(page: Page, path?: string): Promise<PNG> {
  return PNG.sync.read(await page.screenshot({ path }));
}

export function pixel(png: PNG, x: number, y: number): [number, number, number] {
  const i = (y * png.width + x) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2]];
}

export function near(a: [number, number, number], b: [number, number, number], tol: number) {
  return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
}
