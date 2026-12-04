// Events, seats and bookings from the Express API, with live updates over Socket.IO.
import { api, ApiError, remoteEnabled } from "./api";
import { HELD, SOLD, type Order } from "./booking";
import { getEvent, type EventItem } from "./events";
import { bitAt } from "./seed";
import { getSocket } from "./socket";

export { remoteEnabled };

// ---------------------------------------------------------------- events
/** The stadium screens need two colours; events made by organizers only have one. */
const complete = (e: EventItem): EventItem => ({ ...e, gradient: getEvent(e.id)?.gradient ?? ["#0b1650", e.block] });

export async function loadEvents(): Promise<EventItem[]> {
  const { events } = await api<{ events: EventItem[] }>("GET", "/events");
  return events.map(complete);
}

export async function loadEvent(id: string): Promise<EventItem> {
  const { event } = await api<{ event: EventItem }>("GET", `/events/${encodeURIComponent(id)}`);
  return complete(event);
}

// ---------------------------------------------------------------- seats
export interface SeatChange {
  eventId: string;
  seats: number[];
  status: "held" | "sold" | "free";
  heldUntil: string | null;
  /** true when this change was made by the person using this browser */
  mine: boolean;
}

export interface Snapshot {
  statuses: Uint8Array;
  /** seats held by other buyers, with the time each hold runs out */
  heldUntil: Map<number, number>;
}

export async function loadSeats(eventId: string, count: number): Promise<Snapshot> {
  const r = await api<{ presold: string; seats: { index: number; status: "held" | "sold"; heldUntil: string | null }[] }>("GET", `/events/${encodeURIComponent(eventId)}/seats`);
  const bits = Uint8Array.from(atob(r.presold), (c) => c.charCodeAt(0));
  const statuses = new Uint8Array(count);
  for (let i = 0; i < count; i++) if (bitAt(bits, i)) statuses[i] = SOLD;
  const heldUntil = new Map<number, number>();
  for (const s of r.seats) {
    if (s.index >= count) continue;
    statuses[s.index] = s.status === "sold" ? SOLD : HELD;
    if (s.heldUntil) heldUntil.set(s.index, Date.parse(s.heldUntil));
  }
  return { statuses, heldUntil };
}

/** Follow one event live. `onJoin` runs on every (re)connection: reload the seats there. */
export function subscribe(eventId: string, on: { seats: (c: SeatChange) => void; viewers: (n: number) => void; join: () => void }): () => void {
  const socket = getSocket();
  const join = () => {
    socket.emit("event:join", eventId);
    on.join();
  };
  const seats = (c: SeatChange) => c.eventId === eventId && on.seats(c);
  const viewers = (v: { eventId: string; count: number }) => v.eventId === eventId && on.viewers(v.count);
  socket.on("connect", join).on("seats:changed", seats).on("viewers", viewers);
  if (socket.connected) join();
  return () => {
    socket.off("connect", join).off("seats:changed", seats).off("viewers", viewers);
    if (socket.connected) socket.emit("event:leave");
  };
}

// ---------------------------------------------------------------- holds and bookings
export async function holdSeats(eventId: string, seats: number[]): Promise<{ taken: number[]; heldUntil: number }> {
  try {
    const r = await api<{ heldUntil: string }>("POST", `/events/${encodeURIComponent(eventId)}/hold`, { seats });
    return { taken: [], heldUntil: Date.parse(r.heldUntil) };
  } catch (e) {
    if (e instanceof ApiError && Array.isArray(e.data.taken)) return { taken: e.data.taken as number[], heldUntil: 0 };
    throw e;
  }
}

export const releaseSeats = (eventId: string) => api("DELETE", `/events/${encodeURIComponent(eventId)}/hold`);

export type PaymentStart =
  | { mode: "razorpay"; keyId: string; orderId: string; amount: number; currency: string }
  | { mode: "simulated"; amount: number };

export type PaymentProof = { mode: "razorpay"; orderId: string; paymentId: string; signature: string } | { mode: "simulated" };

/** The server prices the held seats and opens a payment for them. */
export const startPayment = (eventId: string) => api<PaymentStart>("POST", `/events/${encodeURIComponent(eventId)}/checkout`);

/** The server checks the payment, then turns the held seats into a booking. */
export async function confirmOrder(eventId: string, buyer: { name: string; email: string; phone: string }, payment: PaymentProof): Promise<Order> {
  return (await api<{ booking: Order }>("POST", `/events/${encodeURIComponent(eventId)}/bookings`, { buyer, payment })).booking;
}

export const myOrders = async () => (await api<{ bookings: Order[] }>("GET", "/bookings")).bookings;
export const cancelOrder = async (id: string) => (await api<{ booking: Order }>("POST", `/bookings/${encodeURIComponent(id)}/cancel`)).booking;
