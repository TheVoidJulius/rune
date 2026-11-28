// Venues and their seat layouts, exported from Blender (blender/build_stadium.py,
// blender/build_football.py). Layouts are flattened into typed arrays so 50k
// seats stay cheap to draw and pick.

export type Category = "Premium" | "Gold" | "Silver" | "Bronze" | "VIP";
export const CATEGORIES: Category[] = ["VIP", "Premium", "Gold", "Silver", "Bronze"];

export const CATEGORY_COLOR: Record<Category, string> = {
  VIP: "#e8d5a3",
  Premium: "#a78bfa",
  Gold: "#fbbf24",
  Silver: "#38bdf8",
  Bronze: "#34d399",
};

// ---------------------------------------------------------------- venue registry

export type VenueId = "riverside-oval" | "harbour-park";
type V3 = [number, number, number];

export interface VenueConfig {
  id: VenueId;
  name: string;
  city: string;
  kind: "cricket" | "football";
  layout: string;
  model: string;
  trees?: string;
  /** folder with index.json and <block>.jpg seat-view panoramas, per lighting */
  views: { day: string; night: string };
  /** camera position + target for the whole-stadium view */
  overview: [number, number, number, number, number, number];
  /** straight-down opening shot the booking flow dives in from */
  aerial: [number, number, number, number, number, number];
  /** night key lights (floodlight heads), three.js coords */
  floodlights: V3[];
  /** unit vector toward the sun for day events, three.js coords */
  sunDir: V3;
  /** half-size of the sun's shadow camera, metres */
  shadowExtent: number;
}

const ring = (n: number, a: number, b: number, y: number, offsetDeg = 0): V3[] =>
  Array.from({ length: n }, (_, i) => {
    const t = ((offsetDeg + (360 * i) / n) * Math.PI) / 180;
    return [a * Math.cos(t), y, -b * Math.sin(t)];
  });

export const VENUES: Record<VenueId, VenueConfig> = {
  "riverside-oval": {
    id: "riverside-oval",
    name: "Riverside Oval",
    city: "Pune",
    kind: "cricket",
    layout: "/models/stadium-layout.json",
    model: "/models/stadium.glb",
    views: { day: "/views/day", night: "/views" },
    overview: [150, 120, 200, 0, 0, 0],
    aerial: [0, 430, 1, 0, 0, 0],
    // tower heads from build_stadium.py: ell(50, t) at 58 m
    floodlights: [35, 90, 145, 215, 270, 325].map((deg) => {
      const t = (deg * Math.PI) / 180;
      return [124 * Math.cos(t), 58, -116 * Math.sin(t)] as V3;
    }),
    sunDir: [-0.8002, 0.4695, 0.3731], // same late-afternoon sun as the Cycles day renders
    shadowExtent: 170,
  },
  "harbour-park": {
    id: "harbour-park",
    name: "Harbour Park",
    city: "Mumbai",
    kind: "football",
    layout: "/models/football-layout.json",
    model: "/models/football.glb",
    trees: "/models/football-trees.json",
    views: { day: "/views/harbour-park/day", night: "/views/harbour-park/night" },
    overview: [120, 135, 170, 0, 0, 0],
    aerial: [0, 470, 1, 0, 0, 0],
    // lamp line under the roof ring's inner edge (build_football.py: d_in 31, h 37)
    floodlights: ring(8, 90, 72, 36, 22.5),
    sunDir: [-0.8002, 0.4695, 0.3731], // build_football.py: 28° late-afternoon sun
    shadowExtent: 150,
  },
};

// ---------------------------------------------------------------- layouts

interface RawSection {
  id: string;
  block: string;
  tier: string;
  stand: string;
  category: Category;
  kind?: "skybox";
  glass?: V3;
  rows: [string, number][];
  pos: number[];
  yaw: number[];
  count: number;
  center: V3;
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
  kind: "block" | "skybox";
  /** skyboxes: centre of the glass front, three.js coords */
  glass?: V3;
  rows: [string, number][];
  rowStarts: number[]; // global seat index of each row's first seat
  count: number;
  start: number; // global index of first seat
  center: V3;
  /** unit vector the seats face (toward the pitch), averaged over the block */
  facing: [number, number];
}

export interface Venue {
  id: VenueId;
  config: VenueConfig;
  name: string;
  count: number;
  sections: Section[];
  stands: string[];
  positions: Float32Array; // xyz per seat, metres
  yaw: Float32Array; // radians, seat faces +Z rotated by yaw
  sectionOf: Uint16Array;
  rowOf: Uint16Array;
  numOf: Uint16Array;
}

const cache = new Map<VenueId, Promise<Venue>>();

export function loadVenue(id: VenueId): Promise<Venue> {
  let p = cache.get(id);
  if (!p) {
    const config = VENUES[id];
    p = fetch(config.layout)
      .then((r) => {
        if (!r.ok) throw new Error(`Seat layout failed to load (${r.status})`);
        return r.json() as Promise<RawLayout>;
      })
      .then((raw) => buildVenue(raw, config))
      .catch((e) => {
        cache.delete(id);
        throw e;
      });
    cache.set(id, p);
  }
  return p;
}

function buildVenue(raw: RawLayout, config: VenueConfig): Venue {
  const count = raw.sections.reduce((n, s) => n + s.count, 0);
  const positions = new Float32Array(count * 3);
  const yaw = new Float32Array(count);
  const sectionOf = new Uint16Array(count);
  const rowOf = new Uint16Array(count);
  const numOf = new Uint16Array(count);
  const sections: Section[] = [];
  const stands: string[] = [];

  let g = 0;
  raw.sections.forEach((s, si) => {
    const start = g;
    const rowStarts: number[] = [];
    let k = 0;
    let fx = 0;
    let fz = 0;
    s.rows.forEach(([, n], ri) => {
      rowStarts.push(g);
      for (let j = 0; j < n; j++, k++, g++) {
        positions[g * 3] = s.pos[k * 3] / 100;
        positions[g * 3 + 1] = s.pos[k * 3 + 1] / 100;
        positions[g * 3 + 2] = s.pos[k * 3 + 2] / 100;
        yaw[g] = s.yaw[k] / 1000;
        fx += Math.sin(yaw[g]);
        fz += Math.cos(yaw[g]);
        sectionOf[g] = si;
        rowOf[g] = ri;
        numOf[g] = j + 1;
      }
    });
    const fl = Math.hypot(fx, fz) || 1;
    if (!stands.includes(s.stand)) stands.push(s.stand);
    sections.push({
      index: si,
      id: s.id,
      block: s.block,
      tier: s.tier,
      stand: s.stand,
      category: s.category,
      kind: s.kind ?? "block",
      glass: s.glass,
      rows: s.rows,
      rowStarts,
      count: s.count,
      start,
      center: s.center,
      facing: [fx / fl, fz / fl],
    });
  });

  return { id: config.id, config, name: raw.venue, count, sections, stands, positions, yaw, sectionOf, rowOf, numOf };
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

/** Gate letter + number for a seat's block: the nearest compass point and the block. */
export function gateFor(section: Section): string {
  const [x, , z] = section.center;
  const a = (Math.atan2(-z, x) * 180) / Math.PI; // 0 = east, 90 = north
  const compass = ["E", "N", "W", "S"][Math.round(((a + 360) % 360) / 90) % 4];
  return `${compass}${(section.index % 6) + 1}`;
}
