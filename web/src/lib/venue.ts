// Loads the seat layout exported from Blender (blender/build_stadium.py)
// and flattens it into typed arrays so 40k seats stay cheap to draw and pick.

export type Category = "Premium" | "Gold" | "Silver" | "Bronze";
export const CATEGORIES: Category[] = ["Premium", "Gold", "Silver", "Bronze"];

export const CATEGORY_COLOR: Record<Category, string> = {
  Premium: "#a78bfa",
  Gold: "#fbbf24",
  Silver: "#38bdf8",
  Bronze: "#34d399",
};

interface RawSection {
  id: string;
  block: string;
  tier: string;
  stand: string;
  category: Category;
  rows: [string, number][];
  pos: number[];
  yaw: number[];
  count: number;
  center: [number, number, number];
}

interface RawLayout {
  venue: string;
  totalSeats: number;
  sections: RawSection[];
}

export interface Section {
  index: number;
  id: string;
  block: string;
  tier: string;
  stand: string;
  category: Category;
  rows: [string, number][];
  rowStarts: number[]; // global seat index of each row's first seat
  count: number;
  start: number; // global index of first seat
  center: [number, number, number];
}

export interface Venue {
  name: string;
  count: number;
  sections: Section[];
  positions: Float32Array; // xyz per seat, metres
  yaw: Float32Array; // radians, seat faces +Z rotated by yaw
  sectionOf: Uint16Array;
  rowOf: Uint16Array;
  numOf: Uint16Array;
}

let cache: Promise<Venue> | null = null;

export function loadVenue(): Promise<Venue> {
  if (!cache) {
    cache = fetch("/models/stadium-layout.json")
      .then((r) => {
        if (!r.ok) throw new Error(`Seat layout failed to load (${r.status})`);
        return r.json() as Promise<RawLayout>;
      })
      .then(buildVenue)
      .catch((e) => {
        cache = null;
        throw e;
      });
  }
  return cache;
}

function buildVenue(raw: RawLayout): Venue {
  const count = raw.sections.reduce((n, s) => n + s.count, 0);
  const positions = new Float32Array(count * 3);
  const yaw = new Float32Array(count);
  const sectionOf = new Uint16Array(count);
  const rowOf = new Uint16Array(count);
  const numOf = new Uint16Array(count);
  const sections: Section[] = [];

  let g = 0;
  raw.sections.forEach((s, si) => {
    const start = g;
    const rowStarts: number[] = [];
    let k = 0;
    s.rows.forEach(([, n], ri) => {
      rowStarts.push(g);
      for (let j = 0; j < n; j++, k++, g++) {
        positions[g * 3] = s.pos[k * 3] / 100;
        positions[g * 3 + 1] = s.pos[k * 3 + 1] / 100;
        positions[g * 3 + 2] = s.pos[k * 3 + 2] / 100;
        yaw[g] = s.yaw[k] / 1000;
        sectionOf[g] = si;
        rowOf[g] = ri;
        numOf[g] = j + 1;
      }
    });
    sections.push({
      index: si,
      id: s.id,
      block: s.block,
      tier: s.tier,
      stand: s.stand,
      category: s.category,
      rows: s.rows,
      rowStarts,
      count: s.count,
      start,
      center: s.center,
    });
  });

  return { name: raw.venue, count, sections, positions, yaw, sectionOf, rowOf, numOf };
}

export interface SeatInfo {
  index: number;
  id: string;
  section: Section;
  row: string;
  number: number;
}

export function seatInfo(v: Venue, i: number): SeatInfo {
  const section = v.sections[v.sectionOf[i]];
  const row = section.rows[v.rowOf[i]][0];
  const number = v.numOf[i];
  return { index: i, id: `${section.id}-${row}-${number}`, section, row, number };
}
