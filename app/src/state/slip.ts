/**
 * Completion slips: a short code a learner shows a teacher after finishing an entry's tour.
 * It holds no name and nothing personal: only the entry, how much of it was done, and the day.
 * The teacher decodes slips on this device (?teacher=1); nothing is sent anywhere.
 *
 * 12 bytes, Crockford base-32, in groups of five: ABCDE-FGHJK-MNPQR-STVWX
 *   entry number (2) · tour stops, visited (1+1) · questions, right (1+1) · parts, found (1+1)
 *   · day since 1970 (3) · CRC-8 (1)
 */

export interface Slip {
  entry: number;
  stops: number;
  visited: number;
  questions: number;
  right: number;
  parts: number;
  found: number;
  day: number;
}

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function crc8(bytes: number[]): number {
  let c = 0;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  }
  return c;
}

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

export function encodeSlip(s: Slip): string {
  const bytes = [
    (s.entry >> 8) & 0xff, s.entry & 0xff,
    clamp(s.stops), clamp(s.visited), clamp(s.questions), clamp(s.right), clamp(s.parts), clamp(s.found),
    (s.day >> 16) & 0xff, (s.day >> 8) & 0xff, s.day & 0xff,
  ];
  bytes.push(crc8(bytes));
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  bits = bits.padEnd(Math.ceil(bits.length / 5) * 5, "0");
  let out = "";
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
  return out.match(/.{1,5}/g)!.join("-");
}

export function decodeSlip(code: string): Slip | null {
  const clean = code.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (clean.length !== 20) return null;
  let bits = "";
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    bits += v.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= 96; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  if (crc8(bytes.slice(0, 11)) !== bytes[11]) return null;
  const [e1, e0, stops, visited, questions, right, parts, found, d2, d1, d0] = bytes;
  return { entry: (e1 << 8) | e0, stops, visited, questions, right, parts, found, day: (d2 << 16) | (d1 << 8) | d0 };
}
