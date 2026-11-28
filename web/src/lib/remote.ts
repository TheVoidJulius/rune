// Supabase booking backend. Used when NEXT_PUBLIC_SUPABASE_URL and
// NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are set; otherwise ./booking.ts keeps
// everything local. Schema and functions: supabase/migrations/*_booking.sql.
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { AVAILABLE, HELD, SOLD, type Order } from "./booking";
import { bitAt } from "./seed";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

let client: SupabaseClient | null = null;
function db() {
  if (!client) client = createClient(URL!, KEY!, { auth: { persistSession: false } });
  return client;
}

export const remoteEnabled = Boolean(URL && KEY);

// ---------------------------------------------------------------- holder token
// A random id kept in this browser. It proves which holds and orders are
// yours; the database only ever stores its sha256.
const TOKEN_KEY = "tix.holder.v1";

export function holderToken(): string {
  let t = localStorage.getItem(TOKEN_KEY);
  if (!t) {
    t = crypto.randomUUID();
    localStorage.setItem(TOKEN_KEY, t);
  }
  return t;
}

let hashCache: Promise<string> | null = null;
export function holderHash(): Promise<string> {
  if (!hashCache) {
    const bytes = new TextEncoder().encode(holderToken());
    hashCache = crypto.subtle.digest("SHA-256", bytes).then((d) =>
      Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join(""),
    );
  }
  return hashCache;
}

// ---------------------------------------------------------------- seat states
export interface SeatRow {
  seat_index: number;
  status: number; // 1 sold, 2 held
  held_until: string | null;
  holder_hash: string | null;
}

/** What a seat looks like to this buyer: their own holds and expired holds are free. */
export function statusFor(row: SeatRow, mine: string, now = Date.now()): number {
  if (row.status === SOLD) return SOLD;
  if (row.holder_hash === mine) return AVAILABLE;
  if (row.held_until && Date.parse(row.held_until) <= now) return AVAILABLE;
  return HELD;
}

function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith("\\x") ? hex.slice(2) : hex;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}

export interface Snapshot {
  statuses: Uint8Array;
  /** seats held by other buyers, with the time each hold runs out */
  heldUntil: Map<number, number>;
}

export async function loadSeats(eventId: string, count: number): Promise<Snapshot> {
  const [{ data: ev, error }, mine] = await Promise.all([
    db().from("events").select("presold").eq("id", eventId).single(),
    holderHash(),
  ]);
  if (error) throw new Error(`Couldn't load seats: ${error.message}`);
  const bits = hexToBytes(ev.presold as string);
  const statuses = new Uint8Array(count);
  for (let i = 0; i < count; i++) if (bitAt(bits, i)) statuses[i] = SOLD;

  const heldUntil = new Map<number, number>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error: e } = await db()
      .from("seat_states")
      .select("seat_index, status, held_until, holder_hash")
      .eq("event_id", eventId)
      .order("seat_index")
      .range(from, from + PAGE - 1);
    if (e) throw new Error(`Couldn't load seats: ${e.message}`);
    for (const r of data as SeatRow[]) {
      if (r.seat_index >= count) continue;
      const st = statusFor(r, mine);
      statuses[r.seat_index] = st;
      if (st === HELD) heldUntil.set(r.seat_index, Date.parse(r.held_until!));
    }
    if (data.length < PAGE) break;
  }
  return { statuses, heldUntil };
}

/**
 * Live seat changes and a count of people on the page.
 * onSeat gets the seat index and the row (null when the row was deleted,
 * which means the seat is free again).
 */
type Listener = { onSeat: (index: number, row: SeatRow | null) => void; onViewers: (n: number) => void };
interface Live {
  channel: RealtimeChannel;
  listeners: Set<Listener>;
  viewers: number;
  teardown: ReturnType<typeof setTimeout> | null;
}
const live = new Map<string, Live>();

// One channel per event, shared by every subscriber. The channel name is the
// same for everyone (that's what makes presence count people), and supabase-js
// reuses a channel by name, so tearing one down while a new subscriber joins
// (React mounts effects twice in dev) would leave the newcomer on a dead
// channel. Teardown therefore waits a moment and is cancelled by a rejoin.
function openChannel(eventId: string): Live {
  const entry: Live = { channel: null!, listeners: new Set(), viewers: 0, teardown: null };
  entry.channel = db()
    .channel(`event:${eventId}`, { config: { presence: { key: holderToken() } } })
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "seat_states", filter: `event_id=eq.${eventId}` },
      (p) => {
        let index: number | undefined;
        let row: SeatRow | null = null;
        if (p.eventType === "DELETE") {
          const old = p.old as Partial<SeatRow> & { event_id?: string };
          if (old.event_id && old.event_id !== eventId) return;
          index = old.seat_index;
        } else {
          row = p.new as SeatRow;
          index = row.seat_index;
        }
        if (index !== undefined) for (const l of entry.listeners) l.onSeat(index, row);
      },
    )
    .on("presence", { event: "sync" }, () => {
      entry.viewers = Object.keys(entry.channel.presenceState()).length;
      for (const l of entry.listeners) l.onViewers(entry.viewers);
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED") entry.channel.track({ at: Date.now() });
    });
  return entry;
}

/**
 * Live seat changes and a count of people on the page.
 * onSeat gets the seat index and the row (null when the row was deleted,
 * which means the seat is free again).
 */
export function subscribe(
  eventId: string,
  onSeat: (index: number, row: SeatRow | null) => void,
  onViewers: (n: number) => void,
): () => void {
  let entry = live.get(eventId);
  if (!entry) {
    entry = openChannel(eventId);
    live.set(eventId, entry);
  }
  if (entry.teardown) {
    clearTimeout(entry.teardown);
    entry.teardown = null;
  }
  const listener = { onSeat, onViewers };
  entry.listeners.add(listener);
  if (entry.viewers) onViewers(entry.viewers);
  const e = entry;
  return () => {
    e.listeners.delete(listener);
    if (e.listeners.size || e.teardown) return;
    e.teardown = setTimeout(() => {
      live.delete(eventId);
      db().removeChannel(e.channel);
    }, 1000);
  };
}

// ---------------------------------------------------------------- holds and orders
export async function holdSeats(eventId: string, seats: number[]): Promise<{ taken: number[]; heldUntil: number }> {
  const { data, error } = await db().rpc("hold_seats", { p_event: eventId, p_token: holderToken(), p_seats: seats });
  if (error) throw new Error(error.message);
  const r = data as { taken: number[]; held_until: string | null };
  return { taken: r.taken, heldUntil: r.held_until ? Date.parse(r.held_until) : 0 };
}

export async function releaseSeats(eventId: string): Promise<void> {
  await db().rpc("release_seats", { p_event: eventId, p_token: holderToken() });
}

export type PaymentStart =
  | { mode: "razorpay"; keyId: string; orderId: string; amount: number; currency: string; title?: string }
  | { mode: "simulated"; amount: number };

export type PaymentProof = { mode: "razorpay"; orderId: string; paymentId: string; signature: string } | { mode: "simulated" };

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json as T;
}

/** Ask the server to price the held seats and open a payment for them. */
export function startPayment(eventId: string): Promise<PaymentStart> {
  return post("/api/checkout/order", { eventId, token: holderToken() });
}

/** The server checks the payment, then turns the held seats into an order. */
export async function confirmOrder(
  eventId: string,
  seats: { index: number; id: string; label: string }[],
  buyer: { name: string; email: string; phone: string },
  payment: PaymentProof,
): Promise<Order> {
  const { order } = await post<{ order: Order }>("/api/checkout/confirm", { eventId, token: holderToken(), seats, buyer, payment });
  return order;
}

export async function myOrders(): Promise<Order[]> {
  const { data, error } = await db().rpc("my_orders", { p_token: holderToken() });
  if (error) throw new Error(error.message);
  return data as Order[];
}
