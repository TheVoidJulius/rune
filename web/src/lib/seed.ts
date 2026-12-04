// Which seats were sold before the app went live, seeded per event so every
// visitor (and the API) sees the same stadium.
// Type-only imports keep this file runnable by plain Node (server/test compares it with the API).
import type { Category } from "./venue";

export interface SeedSection {
  category: Category;
  start: number;
  count: number;
  rows: unknown[];
}

function rand(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function strSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const CATEGORY_PULL: Record<Category, number> = { VIP: 1.25, Premium: 1.15, Gold: 1.0, Silver: 0.88, Bronze: 0.75 };

/** 1 = sold before launch. rowOf[i] is seat i's row within its section. */
export function presoldSeats(sections: SeedSection[], rowOf: ArrayLike<number>, total: number, eventId: string, demand: number): Uint8Array {
  const out = new Uint8Array(total);
  const seed = strSeed(eventId);
  for (const s of sections) {
    const pull = CATEGORY_PULL[s.category];
    const nRows = s.rows.length;
    for (let i = s.start; i < s.start + s.count; i++) {
      const r = rowOf[i] / nRows;
      const rowPref = 1 - Math.abs(r - 0.35) * 0.8; // front-middle rows go first
      const p = Math.min(0.97, demand * pull * (0.75 + 0.45 * rowPref));
      // groups of 4 so sold seats cluster like real bookings
      const roll = rand(seed, i >> 2) * 0.8 + rand(seed + 7, i) * 0.2;
      if (roll < p) out[i] = 1;
    }
  }
  return out;
}

/** Pack to a bitmap with bit i at byte i>>3, bit i&7 (Postgres get_bit order). */
export function toBitmap(flags: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(Math.ceil(flags.length / 8));
  for (let i = 0; i < flags.length; i++) if (flags[i]) bytes[i >> 3] |= 1 << (i & 7);
  return bytes;
}

export function bitAt(bytes: Uint8Array, i: number) {
  return (bytes[i >> 3] >> (i & 7)) & 1;
}
