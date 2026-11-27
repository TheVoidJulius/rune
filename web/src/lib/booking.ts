// Local stand-in for the booking backend.
// Seat availability is seeded per event and purchases live in localStorage.
// The Supabase version will keep the same function shapes.
import type { Category, Venue } from "./venue";
import { seatInfo } from "./venue";

export const AVAILABLE = 0;
export const SOLD = 1;
export const HELD = 2; // held by another buyer

export const MAX_SEATS = 10;
export const HOLD_MINUTES = 10;
export const FEE_PER_TICKET = 30;
export const GST_ON_FEE = 0.18;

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

const CATEGORY_PULL: Record<Category, number> = { Premium: 1.15, Gold: 1.0, Silver: 0.88, Bronze: 0.75 };

export function initialStatuses(v: Venue, eventId: string, demand: number): Uint8Array {
  const out = new Uint8Array(v.count);
  const seed = strSeed(eventId);
  for (const s of v.sections) {
    const pull = CATEGORY_PULL[s.category];
    const nRows = s.rows.length;
    for (let i = s.start; i < s.start + s.count; i++) {
      const r = v.rowOf[i] / nRows;
      const rowPref = 1 - Math.abs(r - 0.35) * 0.8; // front-middle rows go first
      const p = Math.min(0.97, demand * pull * (0.75 + 0.45 * rowPref));
      // groups of 4 so sold seats cluster like real bookings
      const roll = rand(seed, i >> 2) * 0.8 + rand(seed + 7, i) * 0.2;
      if (roll < p) out[i] = SOLD;
    }
  }
  for (const o of getOrders()) if (o.eventId === eventId) for (const s of o.seats) if (s.index < out.length) out[s.index] = SOLD;
  return out;
}

/** Best run of n adjacent free seats: side-on blocks first, then rows near the front third. */
export function findBestSeats(
  v: Venue,
  statuses: Uint8Array,
  n: number,
  category: Category | null,
  taken: Set<number>,
): number[] | null {
  const sections = v.sections
    .filter((s) => !category || s.category === category)
    .map((s) => ({ s, score: Math.abs(s.center[2]) / Math.hypot(s.center[0], s.center[2]) + (s.tier === "Lower Tier" ? 0.05 : 0) }))
    .sort((a, b) => b.score - a.score);

  for (const { s } of sections) {
    const rowOrder = s.rows.map((_, ri) => ri).sort((a, b) => Math.abs(a - s.rows.length * 0.3) - Math.abs(b - s.rows.length * 0.3));
    for (const ri of rowOrder) {
      const start = s.rowStarts[ri];
      const len = s.rows[ri][1];
      let best: number | null = null;
      let bestDist = Infinity;
      let run = 0;
      for (let j = 0; j < len; j++) {
        const i = start + j;
        run = statuses[i] === AVAILABLE && !taken.has(i) ? run + 1 : 0;
        if (run >= n) {
          const first = j - n + 1;
          const dist = Math.abs(first + n / 2 - len / 2);
          if (dist < bestDist) {
            bestDist = dist;
            best = start + first;
          }
        }
      }
      if (best !== null) return Array.from({ length: n }, (_, k) => best! + k);
    }
  }
  return null;
}

// ---------------------------------------------------------------- orders

export interface OrderSeat {
  index: number;
  id: string;
  label: string;
  category: Category;
  price: number;
}

export interface Order {
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  venue: string;
  seats: OrderSeat[];
  subtotal: number;
  fees: number;
  total: number;
  name: string;
  email: string;
  phone: string;
  paymentRef: string;
  createdAt: string;
}

const ORDERS_KEY = "tix.orders.v1";

export function getOrders(): Order[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(ORDERS_KEY) || "[]") as Order[];
  } catch {
    return [];
  }
}

export function saveOrder(o: Order) {
  localStorage.setItem(ORDERS_KEY, JSON.stringify([o, ...getOrders()]));
}

export function seatLabel(v: Venue, i: number) {
  const s = seatInfo(v, i);
  return `${s.section.stand} · Block ${s.section.block} · Row ${s.row} · Seat ${s.number}`;
}

export function priceBreakdown(prices: number[]) {
  const subtotal = prices.reduce((a, b) => a + b, 0);
  const fees = Math.round(prices.length * FEE_PER_TICKET * (1 + GST_ON_FEE));
  return { subtotal, fees, total: subtotal + fees };
}

export function newId(prefix: string) {
  const a = Math.random().toString(36).slice(2, 8).toUpperCase();
  const b = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${b}${a}`;
}
