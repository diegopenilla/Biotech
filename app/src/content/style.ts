/** House-style colour handling shared by the renderer, the page and the tests. */

export type Rgb = [number, number, number];

/** sRGB hex -> [r, g, b] in 0..1, passed to shaders untouched (the canvas runs in `linear` mode). */
export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Specimen colours are the palette desaturated slightly so they sit on paper like a wash. */
export const SPECIMEN_SATURATION = 0.85;

export function specimenColor(hex: string, saturation = SPECIMEN_SATURATION): Rgb {
  const [r, g, b] = hexToRgb(hex);
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const mix = (c: number) => Math.min(1, Math.max(0, luma + (c - luma) * saturation));
  return [mix(r), mix(g), mix(b)];
}

/** 0..255 integers of a specimen colour, as they appear on screen. */
export function specimenColor255(hex: string): Rgb {
  return specimenColor(hex).map((c) => Math.round(c * 255)) as Rgb;
}
