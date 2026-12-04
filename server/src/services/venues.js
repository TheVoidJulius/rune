// The stadiums and their seats. A seat is known by its index (0, 1, 2, ...),
// counted block by block and row by row, exactly as the 3D site counts them.
import { readFileSync } from "node:fs";

const raw = JSON.parse(readFileSync(new URL("../../data/venues.json", import.meta.url), "utf8"));

function build(v) {
  const seats = []; // seat index -> [section, row index, seat number]
  const sections = v.sections.map((s) => {
    const section = { ...s, start: seats.length };
    s.rows.forEach(([, n], row) => {
      for (let j = 1; j <= n; j++) seats.push([section, row, j]);
    });
    section.count = seats.length - section.start;
    return section;
  });
  return { ...v, sections, seats, count: seats.length };
}

const venues = new Map(raw.map((v) => [v.id, build(v)]));
export const VENUE_IDS = [...venues.keys()];
export const getVenue = (id) => venues.get(id);

export function seatInfo(venue, index) {
  const [section, row, number] = venue.seats[index];
  const rowName = section.rows[row][0];
  const block = section.kind === "skybox" ? section.block : `Block ${section.block}`;
  return {
    index,
    id: `${section.id}-${rowName}-${number}`,
    label: `${section.stand}, ${block}, Row ${rowName}, Seat ${number}`,
    category: section.category,
  };
}

// ---------------------------------------------------------------- demo "already sold" seats
// Same numbers as web/src/lib/seed.ts, so the site and the API agree.
function rand(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function textSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const PULL = { VIP: 1.25, Premium: 1.15, Gold: 1.0, Silver: 0.88, Bronze: 0.75 };
const cache = new Map();

/** Uint8Array with 1 for every seat sold before launch. */
export function presoldSeats(event) {
  const key = `${event.slug}|${event.venueId}|${event.demand}`;
  if (cache.has(key)) return cache.get(key);
  const venue = getVenue(event.venueId);
  const out = new Uint8Array(venue.count);
  if (event.demand > 0) {
    const seed = textSeed(event.slug);
    venue.seats.forEach(([section, row], i) => {
      const rowPref = 1 - Math.abs(row / section.rows.length - 0.35) * 0.8; // front-middle rows sell first
      const chance = Math.min(0.97, event.demand * PULL[section.category] * (0.75 + 0.45 * rowPref));
      const roll = rand(seed, i >> 2) * 0.8 + rand(seed + 7, i) * 0.2; // groups of 4 sell together
      if (roll < chance) out[i] = 1;
    });
  }
  if (cache.size > 100) cache.clear();
  cache.set(key, out);
  return out;
}

/** Packs the flags 8 to a byte, so 50,000 seats travel as about 6 KB. */
export function toBitmap(flags) {
  const bytes = Buffer.alloc(Math.ceil(flags.length / 8));
  flags.forEach((f, i) => {
    if (f) bytes[i >> 3] |= 1 << (i & 7);
  });
  return bytes;
}
